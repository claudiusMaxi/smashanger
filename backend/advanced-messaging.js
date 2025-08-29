/**
 * Advanced Messaging Features
 * Handles group messaging, file transfer, voice/video calls, and message reactions
 */

const { EventEmitter } = require('events');
const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');
const logger = require('./logger');

class AdvancedMessagingService extends EventEmitter {
  constructor(database, cryptoService, relayServer) {
    super();
    this.database = database;
    this.cryptoService = cryptoService;
    this.relayServer = relayServer;
    
    // Group messaging
    this.groups = new Map(); // groupId -> group metadata
    this.groupMembers = new Map(); // groupId -> Set<userId>
    
    // File transfer
    this.fileTransfers = new Map(); // transferId -> transfer metadata
    this.maxFileSize = 100 * 1024 * 1024; // 100MB
    this.allowedFileTypes = new Set([
      'image/jpeg', 'image/png', 'image/gif', 'image/webp',
      'video/mp4', 'video/webm',
      'audio/mp3', 'audio/wav', 'audio/ogg',
      'application/pdf',
      'text/plain'
    ]);
    
    // Voice/Video calls
    this.activeCalls = new Map(); // callId -> call metadata
    this.callOffers = new Map(); // callId -> offer data
    
    // Message reactions
    this.messageReactions = new Map(); // messageId -> Map<userId, reaction>
    
    // Read receipts
    this.readReceipts = new Map(); // messageId -> Set<userId>
    
    // Typing indicators
    this.typingStatus = new Map(); // conversationId -> Map<userId, timestamp>
    
    this.init();
  }

  init() {
    // Start cleanup intervals
    setInterval(() => this.cleanupExpiredData(), 5 * 60 * 1000); // 5 minutes
    setInterval(() => this.cleanupTypingIndicators(), 10 * 1000); // 10 seconds
    
    logger.info('Advanced messaging service initialized');
  }

  // Group Messaging
  async createGroup(creatorId, name, description, memberIds = []) {
    const groupId = crypto.randomUUID();
    const now = Date.now();

    try {
      // Create group metadata
      const group = {
        id: groupId,
        name,
        description,
        creatorId,
        createdAt: now,
        updatedAt: now,
        memberCount: memberIds.length + 1, // +1 for creator
        settings: {
          allowMemberInvites: true,
          requireAdminApproval: false,
          messageHistory: true
        }
      };

      // Add creator to members
      const allMembers = new Set([creatorId, ...memberIds]);
      
      // Store in database
      await this.database.createConversation(
        groupId,
        'group',
        name,
        creatorId,
        Array.from(allMembers).map(userId => ({ userId, role: userId === creatorId ? 'admin' : 'member' })),
        group.settings
      );

      // Store in memory for quick access
      this.groups.set(groupId, group);
      this.groupMembers.set(groupId, allMembers);

      // Send group creation notifications
      this.notifyGroupMembers(groupId, {
        type: 'group_created',
        groupId,
        creatorId,
        members: Array.from(allMembers)
      });

      logger.info(`Group created: ${groupId} by ${creatorId} with ${allMembers.size} members`);

      return { success: true, groupId, group };
    } catch (error) {
      logger.error(`Failed to create group: ${error.message}`);
      throw error;
    }
  }

  async addGroupMember(groupId, adminId, newMemberId) {
    try {
      const group = this.groups.get(groupId);
      if (!group) {
        throw new Error('Group not found');
      }

      const members = this.groupMembers.get(groupId);
      if (!members || !members.has(adminId)) {
        throw new Error('Not a group member');
      }

      // Check if user is admin (simplified - should check database)
      if (group.creatorId !== adminId) {
        throw new Error('Only admins can add members');
      }

      if (members.has(newMemberId)) {
        throw new Error('User is already a member');
      }

      // Add to database
      const insertParticipant = this.database.db.prepare(`
        INSERT INTO conversation_participants (conversation_id, user_id, role)
        VALUES (?, ?, ?)
      `);
      insertParticipant.run(groupId, newMemberId, 'member');

      // Update memory
      members.add(newMemberId);
      group.memberCount = members.size;
      group.updatedAt = Date.now();

      // Notify group members
      this.notifyGroupMembers(groupId, {
        type: 'member_added',
        groupId,
        addedBy: adminId,
        newMember: newMemberId,
        members: Array.from(members)
      });

      logger.info(`User ${newMemberId} added to group ${groupId} by ${adminId}`);

      return { success: true, memberCount: members.size };
    } catch (error) {
      logger.error(`Failed to add group member: ${error.message}`);
      throw error;
    }
  }

  async removeGroupMember(groupId, adminId, memberId) {
    try {
      const group = this.groups.get(groupId);
      if (!group) {
        throw new Error('Group not found');
      }

      const members = this.groupMembers.get(groupId);
      if (!members || !members.has(adminId)) {
        throw new Error('Not a group member');
      }

      // Check permissions
      if (group.creatorId !== adminId && memberId !== adminId) {
        throw new Error('Only admins can remove members, or members can leave');
      }

      if (!members.has(memberId)) {
        throw new Error('User is not a member');
      }

      // Remove from database
      const removeParticipant = this.database.db.prepare(`
        UPDATE conversation_participants 
        SET left_at = strftime('%s', 'now')
        WHERE conversation_id = ? AND user_id = ?
      `);
      removeParticipant.run(groupId, memberId);

      // Update memory
      members.delete(memberId);
      group.memberCount = members.size;
      group.updatedAt = Date.now();

      // Notify group members
      this.notifyGroupMembers(groupId, {
        type: 'member_removed',
        groupId,
        removedBy: adminId,
        removedMember: memberId,
        members: Array.from(members)
      });

      logger.info(`User ${memberId} removed from group ${groupId} by ${adminId}`);

      return { success: true, memberCount: members.size };
    } catch (error) {
      logger.error(`Failed to remove group member: ${error.message}`);
      throw error;
    }
  }

  async sendGroupMessage(groupId, senderId, content, messageType = 'text') {
    try {
      const members = this.groupMembers.get(groupId);
      if (!members || !members.has(senderId)) {
        throw new Error('Not a group member');
      }

      const messageId = crypto.randomUUID();
      const timestamp = Date.now();

      // Store message in database
      await this.database.storeMessage(
        messageId,
        groupId,
        senderId,
        content, // Should be encrypted
        messageType,
        { groupMessage: true, memberCount: members.size }
      );

      // Send to all group members via relay server
      const recipients = Array.from(members).filter(id => id !== senderId);
      
      for (const recipientId of recipients) {
        this.relayServer.sendMessage({
          type: 'group_message',
          messageId,
          groupId,
          senderId,
          recipientId,
          content,
          messageType,
          timestamp,
          memberCount: members.size
        });
      }

      logger.info(`Group message sent to ${groupId} by ${senderId}, ${recipients.length} recipients`);

      return {
        success: true,
        messageId,
        recipients: recipients.length
      };
    } catch (error) {
      logger.error(`Failed to send group message: ${error.message}`);
      throw error;
    }
  }

  notifyGroupMembers(groupId, notification) {
    const members = this.groupMembers.get(groupId);
    if (!members) return;

    Array.from(members).forEach(userId => {
      this.relayServer.sendNotification(userId, notification);
    });
  }

  // File Transfer
  async initiateFileTransfer(senderId, recipientId, fileName, fileSize, fileType, fileHash) {
    try {
      if (fileSize > this.maxFileSize) {
        throw new Error(`File too large (max ${this.maxFileSize / 1024 / 1024}MB)`);
      }

      if (!this.allowedFileTypes.has(fileType)) {
        throw new Error('File type not allowed');
      }

      const transferId = crypto.randomUUID();
      const transfer = {
        id: transferId,
        senderId,
        recipientId,
        fileName,
        fileSize,
        fileType,
        fileHash,
        status: 'pending',
        createdAt: Date.now(),
        chunks: new Map(),
        totalChunks: Math.ceil(fileSize / 1024000), // 1MB chunks
        receivedChunks: 0
      };

      this.fileTransfers.set(transferId, transfer);

      // Notify recipient
      this.relayServer.sendMessage({
        type: 'file_transfer_request',
        transferId,
        senderId,
        recipientId,
        fileName,
        fileSize,
        fileType,
        fileHash
      });

      logger.info(`File transfer initiated: ${transferId} (${fileName}, ${fileSize} bytes)`);

      return { success: true, transferId };
    } catch (error) {
      logger.error(`Failed to initiate file transfer: ${error.message}`);
      throw error;
    }
  }

  async acceptFileTransfer(transferId, recipientId) {
    try {
      const transfer = this.fileTransfers.get(transferId);
      if (!transfer) {
        throw new Error('Transfer not found');
      }

      if (transfer.recipientId !== recipientId) {
        throw new Error('Not authorized for this transfer');
      }

      transfer.status = 'accepted';
      transfer.acceptedAt = Date.now();

      // Notify sender
      this.relayServer.sendMessage({
        type: 'file_transfer_accepted',
        transferId,
        senderId: transfer.senderId,
        recipientId
      });

      logger.info(`File transfer accepted: ${transferId}`);

      return { success: true };
    } catch (error) {
      logger.error(`Failed to accept file transfer: ${error.message}`);
      throw error;
    }
  }

  async uploadFileChunk(transferId, chunkIndex, chunkData) {
    try {
      const transfer = this.fileTransfers.get(transferId);
      if (!transfer) {
        throw new Error('Transfer not found');
      }

      if (transfer.status !== 'accepted') {
        throw new Error('Transfer not accepted');
      }

      // Store chunk
      transfer.chunks.set(chunkIndex, chunkData);
      transfer.receivedChunks++;

      // Check if transfer is complete
      if (transfer.receivedChunks === transfer.totalChunks) {
        await this.completeFileTransfer(transferId);
      }

      // Notify progress
      this.relayServer.sendMessage({
        type: 'file_transfer_progress',
        transferId,
        senderId: transfer.senderId,
        recipientId: transfer.recipientId,
        progress: (transfer.receivedChunks / transfer.totalChunks) * 100
      });

      return { success: true, progress: transfer.receivedChunks / transfer.totalChunks };
    } catch (error) {
      logger.error(`Failed to upload file chunk: ${error.message}`);
      throw error;
    }
  }

  async completeFileTransfer(transferId) {
    try {
      const transfer = this.fileTransfers.get(transferId);
      if (!transfer) {
        throw new Error('Transfer not found');
      }

      // Reassemble file
      const fileData = Buffer.concat(
        Array.from({ length: transfer.totalChunks }, (_, i) => transfer.chunks.get(i))
      );

      // Verify hash
      const actualHash = crypto.createHash('sha256').update(fileData).digest('hex');
      if (actualHash !== transfer.fileHash) {
        throw new Error('File integrity check failed');
      }

      // Save file (in production, use proper file storage)
      const filePath = path.join('/tmp', `${transferId}_${transfer.fileName}`);
      await fs.writeFile(filePath, fileData);

      transfer.status = 'completed';
      transfer.completedAt = Date.now();
      transfer.filePath = filePath;

      // Create message record
      const messageId = crypto.randomUUID();
      await this.database.storeMessage(
        messageId,
        `${transfer.senderId}_${transfer.recipientId}`,
        transfer.senderId,
        JSON.stringify({
          type: 'file',
          transferId,
          fileName: transfer.fileName,
          fileSize: transfer.fileSize,
          fileType: transfer.fileType,
          filePath
        }),
        'file',
        { transferId }
      );

      // Notify completion
      this.relayServer.sendMessage({
        type: 'file_transfer_completed',
        transferId,
        messageId,
        senderId: transfer.senderId,
        recipientId: transfer.recipientId,
        fileName: transfer.fileName,
        fileSize: transfer.fileSize
      });

      logger.info(`File transfer completed: ${transferId}`);

      return { success: true, messageId };
    } catch (error) {
      logger.error(`Failed to complete file transfer: ${error.message}`);
      throw error;
    }
  }

  // Voice/Video Calls
  async initiateCall(callerId, recipientId, callType = 'audio') {
    try {
      const callId = crypto.randomUUID();
      const call = {
        id: callId,
        callerId,
        recipientId,
        callType, // 'audio' or 'video'
        status: 'ringing',
        createdAt: Date.now(),
        offerSdp: null,
        answerSdp: null,
        iceCandidates: []
      };

      this.activeCalls.set(callId, call);

      // Send call offer
      this.relayServer.sendMessage({
        type: 'incoming_call',
        callId,
        callerId,
        recipientId,
        callType
      });

      logger.info(`Call initiated: ${callId} (${callType}) from ${callerId} to ${recipientId}`);

      return { success: true, callId };
    } catch (error) {
      logger.error(`Failed to initiate call: ${error.message}`);
      throw error;
    }
  }

  async acceptCall(callId, recipientId, answerSdp) {
    try {
      const call = this.activeCalls.get(callId);
      if (!call) {
        throw new Error('Call not found');
      }

      if (call.recipientId !== recipientId) {
        throw new Error('Not authorized for this call');
      }

      call.status = 'active';
      call.acceptedAt = Date.now();
      call.answerSdp = answerSdp;

      // Notify caller
      this.relayServer.sendMessage({
        type: 'call_accepted',
        callId,
        callerId: call.callerId,
        answerSdp
      });

      logger.info(`Call accepted: ${callId}`);

      return { success: true };
    } catch (error) {
      logger.error(`Failed to accept call: ${error.message}`);
      throw error;
    }
  }

  async endCall(callId, userId) {
    try {
      const call = this.activeCalls.get(callId);
      if (!call) {
        throw new Error('Call not found');
      }

      if (call.callerId !== userId && call.recipientId !== userId) {
        throw new Error('Not authorized for this call');
      }

      call.status = 'ended';
      call.endedAt = Date.now();
      call.endedBy = userId;

      const otherUserId = call.callerId === userId ? call.recipientId : call.callerId;

      // Notify other participant
      this.relayServer.sendMessage({
        type: 'call_ended',
        callId,
        endedBy: userId,
        recipientId: otherUserId
      });

      // Clean up after delay
      setTimeout(() => {
        this.activeCalls.delete(callId);
      }, 30000);

      logger.info(`Call ended: ${callId} by ${userId}`);

      return { success: true };
    } catch (error) {
      logger.error(`Failed to end call: ${error.message}`);
      throw error;
    }
  }

  // Message Reactions
  async addReaction(messageId, userId, reaction) {
    try {
      if (!this.messageReactions.has(messageId)) {
        this.messageReactions.set(messageId, new Map());
      }

      const reactions = this.messageReactions.get(messageId);
      reactions.set(userId, {
        reaction,
        timestamp: Date.now()
      });

      // Get message to find conversation participants
      const message = await this.database.getMessage(messageId);
      if (!message) {
        throw new Error('Message not found');
      }

      // Notify conversation participants
      // This is simplified - should get actual conversation participants
      this.relayServer.sendMessage({
        type: 'message_reaction',
        messageId,
        userId,
        reaction,
        conversationId: message.conversation_id
      });

      logger.debug(`Reaction added: ${reaction} by ${userId} to message ${messageId}`);

      return { success: true };
    } catch (error) {
      logger.error(`Failed to add reaction: ${error.message}`);
      throw error;
    }
  }

  async removeReaction(messageId, userId) {
    try {
      const reactions = this.messageReactions.get(messageId);
      if (!reactions || !reactions.has(userId)) {
        throw new Error('Reaction not found');
      }

      reactions.delete(userId);

      // Clean up empty reaction maps
      if (reactions.size === 0) {
        this.messageReactions.delete(messageId);
      }

      // Get message to find conversation participants
      const message = await this.database.getMessage(messageId);
      if (message) {
        // Notify conversation participants
        this.relayServer.sendMessage({
          type: 'reaction_removed',
          messageId,
          userId,
          conversationId: message.conversation_id
        });
      }

      logger.debug(`Reaction removed by ${userId} from message ${messageId}`);

      return { success: true };
    } catch (error) {
      logger.error(`Failed to remove reaction: ${error.message}`);
      throw error;
    }
  }

  // Read Receipts
  async markAsRead(messageId, userId) {
    try {
      if (!this.readReceipts.has(messageId)) {
        this.readReceipts.set(messageId, new Set());
      }

      const readers = this.readReceipts.get(messageId);
      readers.add(userId);

      // Update database
      await this.database.db.prepare(`
        INSERT OR REPLACE INTO message_deliveries (message_id, recipient_id, status, read_at)
        VALUES (?, ?, 'read', strftime('%s', 'now'))
      `).run(messageId, userId);

      // Get message to find sender
      const message = await this.database.getMessage(messageId);
      if (message && message.sender_id !== userId) {
        // Notify sender
        this.relayServer.sendMessage({
          type: 'message_read',
          messageId,
          readBy: userId,
          senderId: message.sender_id
        });
      }

      logger.debug(`Message ${messageId} marked as read by ${userId}`);

      return { success: true };
    } catch (error) {
      logger.error(`Failed to mark message as read: ${error.message}`);
      throw error;
    }
  }

  // Typing Indicators
  setTypingStatus(conversationId, userId, isTyping) {
    try {
      if (!this.typingStatus.has(conversationId)) {
        this.typingStatus.set(conversationId, new Map());
      }

      const conversation = this.typingStatus.get(conversationId);

      if (isTyping) {
        conversation.set(userId, Date.now());
      } else {
        conversation.delete(userId);
      }

      // Broadcast to conversation participants
      this.relayServer.sendMessage({
        type: 'typing_status',
        conversationId,
        userId,
        isTyping,
        timestamp: Date.now()
      });

      return { success: true };
    } catch (error) {
      logger.error(`Failed to set typing status: ${error.message}`);
      throw error;
    }
  }

  // Cleanup
  cleanupExpiredData() {
    const now = Date.now();
    const maxAge = 24 * 60 * 60 * 1000; // 24 hours

    // Clean up completed file transfers
    for (const [transferId, transfer] of this.fileTransfers) {
      if (transfer.status === 'completed' && (now - transfer.completedAt) > maxAge) {
        // Delete file
        if (transfer.filePath) {
          fs.unlink(transfer.filePath).catch(err => 
            logger.error(`Failed to delete file ${transfer.filePath}: ${err.message}`)
          );
        }
        this.fileTransfers.delete(transferId);
      }
    }

    // Clean up old calls
    for (const [callId, call] of this.activeCalls) {
      if (call.status === 'ended' && (now - call.endedAt) > maxAge) {
        this.activeCalls.delete(callId);
      }
    }
  }

  cleanupTypingIndicators() {
    const now = Date.now();
    const timeout = 10 * 1000; // 10 seconds

    for (const [conversationId, users] of this.typingStatus) {
      for (const [userId, timestamp] of users) {
        if (now - timestamp > timeout) {
          users.delete(userId);
          
          // Notify that user stopped typing
          this.relayServer.sendMessage({
            type: 'typing_status',
            conversationId,
            userId,
            isTyping: false,
            timestamp: now
          });
        }
      }

      // Clean up empty conversations
      if (users.size === 0) {
        this.typingStatus.delete(conversationId);
      }
    }
  }

  // API Methods for getting data
  getGroupInfo(groupId) {
    const group = this.groups.get(groupId);
    const members = this.groupMembers.get(groupId);
    
    if (!group) return null;

    return {
      ...group,
      members: Array.from(members || [])
    };
  }

  getFileTransferStatus(transferId) {
    return this.fileTransfers.get(transferId) || null;
  }

  getCallStatus(callId) {
    return this.activeCalls.get(callId) || null;
  }

  getMessageReactions(messageId) {
    const reactions = this.messageReactions.get(messageId);
    if (!reactions) return {};

    const result = {};
    for (const [userId, data] of reactions) {
      result[userId] = data;
    }
    return result;
  }

  getReadReceipts(messageId) {
    const readers = this.readReceipts.get(messageId);
    return readers ? Array.from(readers) : [];
  }

  getTypingStatus(conversationId) {
    const users = this.typingStatus.get(conversationId);
    return users ? Array.from(users.keys()) : [];
  }
}

module.exports = AdvancedMessagingService;
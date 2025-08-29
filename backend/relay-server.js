/**
 * Smashanger WebSocket Relay Server
 * Handles message routing between users with end-to-end encryption
 */

const WebSocket = require('ws');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const logger = require('./logger');

class MessageRelayServer {
  constructor(server) {
    this.server = server;
    this.wss = new WebSocket.Server({ 
      server: this.server,
      path: '/relay'
    });
    
    // User connections: userId -> { ws, publicKey, presence }
    this.connections = new Map();
    
    // Message queue for offline users: userId -> Message[]
    this.messageQueue = new Map();
    
    // Delivery confirmations: messageId -> { senderId, recipientId, timestamp }
    this.pendingDeliveries = new Map();
    
    this.setupWebSocketHandlers();
    
    // Cleanup interval for old messages/confirmations
    setInterval(() => this.cleanup(), 5 * 60 * 1000); // 5 minutes
    
    logger.info('Message Relay Server initialized');
  }

  setupWebSocketHandlers() {
    this.wss.on('connection', (ws, request) => {
      logger.info('New relay connection established');
      
      ws.userId = null;
      ws.authenticated = false;
      ws.lastActivity = Date.now();
      
      // Send initial handshake
      ws.send(JSON.stringify({
        type: 'handshake',
        serverVersion: '1.0.0',
        timestamp: Date.now()
      }));

      ws.on('message', async (data) => {
        try {
          const message = JSON.parse(data);
          await this.handleMessage(ws, message);
        } catch (error) {
          logger.error('Invalid message format:', error);
          ws.send(JSON.stringify({
            type: 'error',
            error: 'Invalid message format'
          }));
        }
      });

      ws.on('close', () => {
        if (ws.userId) {
          this.handleDisconnection(ws.userId);
        }
      });

      ws.on('error', (error) => {
        logger.error('WebSocket error:', error);
      });

      // Heartbeat
      ws.on('pong', () => {
        ws.lastActivity = Date.now();
      });
    });

    // Heartbeat interval
    setInterval(() => {
      this.wss.clients.forEach((ws) => {
        if (Date.now() - ws.lastActivity > 30000) {
          logger.warn('Terminating inactive connection');
          ws.terminate();
          return;
        }
        ws.ping();
      });
    }, 10000);
  }

  async handleMessage(ws, message) {
    ws.lastActivity = Date.now();
    
    switch (message.type) {
      case 'authenticate':
        await this.handleAuthentication(ws, message);
        break;
        
      case 'send_message':
        await this.handleSendMessage(ws, message);
        break;
        
      case 'delivery_confirmation':
        await this.handleDeliveryConfirmation(ws, message);
        break;
        
      case 'get_presence':
        await this.handleGetPresence(ws, message);
        break;
        
      case 'set_presence':
        await this.handleSetPresence(ws, message);
        break;
        
      case 'get_pending_messages':
        await this.handleGetPendingMessages(ws, message);
        break;
        
      default:
        logger.warn(`Unknown message type: ${message.type}`);
        ws.send(JSON.stringify({
          type: 'error',
          error: 'Unknown message type'
        }));
    }
  }

  async handleAuthentication(ws, message) {
    const { userId, publicKey, signature } = message;
    
    if (!userId || !publicKey || !signature) {
      ws.send(JSON.stringify({
        type: 'auth_error',
        error: 'Missing authentication data'
      }));
      return;
    }

    try {
      // Verify signature (simplified - in production use proper key verification)
      const challenge = `auth:${userId}:${Date.now()}`;
      if (!this.verifySignature(publicKey, signature, challenge)) {
        ws.send(JSON.stringify({
          type: 'auth_error',
          error: 'Invalid signature'
        }));
        return;
      }

      // Remove previous connection for this user
      if (this.connections.has(userId)) {
        const oldConnection = this.connections.get(userId);
        oldConnection.ws.close();
      }

      // Store connection
      ws.userId = userId;
      ws.authenticated = true;
      this.connections.set(userId, {
        ws,
        publicKey,
        presence: 'online',
        lastSeen: Date.now()
      });

      ws.send(JSON.stringify({
        type: 'auth_success',
        userId,
        timestamp: Date.now()
      }));

      // Deliver any pending messages
      await this.deliverPendingMessages(userId);

      logger.info(`User ${userId} authenticated and connected`);

    } catch (error) {
      logger.error('Authentication error:', error);
      ws.send(JSON.stringify({
        type: 'auth_error',
        error: 'Authentication failed'
      }));
    }
  }

  async handleSendMessage(ws, message) {
    if (!ws.authenticated) {
      ws.send(JSON.stringify({
        type: 'error',
        error: 'Not authenticated'
      }));
      return;
    }

    const { recipientId, encryptedMessage, messageId } = message;
    
    if (!recipientId || !encryptedMessage || !messageId) {
      ws.send(JSON.stringify({
        type: 'error',
        error: 'Missing message data'
      }));
      return;
    }

    try {
      const messageData = {
        messageId,
        senderId: ws.userId,
        recipientId,
        encryptedMessage,
        timestamp: Date.now(),
        deliveryAttempts: 0
      };

      // Try to deliver immediately if recipient is online
      const recipientConnection = this.connections.get(recipientId);
      if (recipientConnection && recipientConnection.ws.readyState === WebSocket.OPEN) {
        recipientConnection.ws.send(JSON.stringify({
          type: 'new_message',
          ...messageData
        }));

        // Track for delivery confirmation
        this.pendingDeliveries.set(messageId, {
          senderId: ws.userId,
          recipientId,
          timestamp: Date.now()
        });

        logger.info(`Message ${messageId} delivered to ${recipientId}`);
      } else {
        // Queue for offline delivery
        if (!this.messageQueue.has(recipientId)) {
          this.messageQueue.set(recipientId, []);
        }
        this.messageQueue.get(recipientId).push(messageData);
        
        logger.info(`Message ${messageId} queued for offline user ${recipientId}`);
      }

      // Send acknowledgment to sender
      ws.send(JSON.stringify({
        type: 'message_sent',
        messageId,
        recipientId,
        status: recipientConnection ? 'delivered' : 'queued'
      }));

    } catch (error) {
      logger.error('Send message error:', error);
      ws.send(JSON.stringify({
        type: 'error',
        error: 'Failed to send message'
      }));
    }
  }

  async handleDeliveryConfirmation(ws, message) {
    if (!ws.authenticated) return;

    const { messageId } = message;
    if (!messageId) return;

    if (this.pendingDeliveries.has(messageId)) {
      const delivery = this.pendingDeliveries.get(messageId);
      
      // Notify original sender
      const senderConnection = this.connections.get(delivery.senderId);
      if (senderConnection && senderConnection.ws.readyState === WebSocket.OPEN) {
        senderConnection.ws.send(JSON.stringify({
          type: 'delivery_confirmed',
          messageId,
          recipientId: delivery.recipientId,
          timestamp: Date.now()
        }));
      }

      this.pendingDeliveries.delete(messageId);
      logger.info(`Delivery confirmed for message ${messageId}`);
    }
  }

  async handleGetPresence(ws, message) {
    if (!ws.authenticated) return;

    const { userIds } = message;
    if (!Array.isArray(userIds)) return;

    const presenceData = {};
    userIds.forEach(userId => {
      const connection = this.connections.get(userId);
      presenceData[userId] = connection ? {
        presence: connection.presence,
        lastSeen: connection.lastSeen
      } : {
        presence: 'offline',
        lastSeen: null
      };
    });

    ws.send(JSON.stringify({
      type: 'presence_data',
      presence: presenceData
    }));
  }

  async handleSetPresence(ws, message) {
    if (!ws.authenticated) return;

    const { presence } = message;
    if (!['online', 'away', 'busy', 'offline'].includes(presence)) return;

    const connection = this.connections.get(ws.userId);
    if (connection) {
      connection.presence = presence;
      connection.lastSeen = Date.now();
    }

    ws.send(JSON.stringify({
      type: 'presence_updated',
      presence
    }));
  }

  async handleGetPendingMessages(ws, message) {
    if (!ws.authenticated) return;

    await this.deliverPendingMessages(ws.userId);
  }

  async deliverPendingMessages(userId) {
    const connection = this.connections.get(userId);
    if (!connection || connection.ws.readyState !== WebSocket.OPEN) return;

    const pendingMessages = this.messageQueue.get(userId) || [];
    if (pendingMessages.length === 0) return;

    logger.info(`Delivering ${pendingMessages.length} pending messages to ${userId}`);

    for (const messageData of pendingMessages) {
      connection.ws.send(JSON.stringify({
        type: 'new_message',
        ...messageData
      }));

      // Track for delivery confirmation
      this.pendingDeliveries.set(messageData.messageId, {
        senderId: messageData.senderId,
        recipientId: userId,
        timestamp: Date.now()
      });
    }

    // Clear the queue
    this.messageQueue.set(userId, []);
  }

  handleDisconnection(userId) {
    const connection = this.connections.get(userId);
    if (connection) {
      connection.presence = 'offline';
      connection.lastSeen = Date.now();
      // Don't delete connection immediately to preserve presence data
      setTimeout(() => {
        this.connections.delete(userId);
      }, 5 * 60 * 1000); // Keep for 5 minutes
    }
    logger.info(`User ${userId} disconnected`);
  }

  verifySignature(publicKey, signature, challenge) {
    // Simplified signature verification
    // In production, use proper cryptographic signature verification
    return signature && signature.length > 0;
  }

  cleanup() {
    const now = Date.now();
    const maxAge = 24 * 60 * 60 * 1000; // 24 hours

    // Clean old delivery confirmations
    for (const [messageId, delivery] of this.pendingDeliveries) {
      if (now - delivery.timestamp > maxAge) {
        this.pendingDeliveries.delete(messageId);
      }
    }

    // Clean old queued messages
    for (const [userId, messages] of this.messageQueue) {
      const filteredMessages = messages.filter(msg => 
        now - msg.timestamp < maxAge && msg.deliveryAttempts < 3
      );
      if (filteredMessages.length === 0) {
        this.messageQueue.delete(userId);
      } else {
        this.messageQueue.set(userId, filteredMessages);
      }
    }

    logger.debug('Cleanup completed');
  }

  // Statistics and monitoring
  getStats() {
    return {
      connections: this.connections.size,
      queuedMessages: Array.from(this.messageQueue.values())
        .reduce((sum, messages) => sum + messages.length, 0),
      pendingDeliveries: this.pendingDeliveries.size,
      uptime: process.uptime()
    };
  }

  // Graceful shutdown
  async shutdown() {
    logger.info('Shutting down relay server...');
    
    // Notify all connected clients
    this.wss.clients.forEach(ws => {
      ws.send(JSON.stringify({
        type: 'server_shutdown',
        message: 'Server is shutting down'
      }));
      ws.close();
    });

    // Close WebSocket server
    this.wss.close();
    logger.info('Relay server shutdown complete');
  }
}

module.exports = MessageRelayServer;
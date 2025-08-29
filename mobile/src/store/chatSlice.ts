/**
 * Chat Redux Slice
 * Manages chat state, messages, and real-time communication
 */

import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { apiService, Message, SendMessageRequest, DecryptMessageRequest } from '../services/api';
import { bleManager } from '../services/bluetooth';

export interface ChatState {
  // Messages organized by conversation ID
  messages: { [conversationId: string]: Message[] };
  
  // Temporary messages (cleared after reading in strict mode)
  temporaryMessages: { [messageId: string]: string };
  
  // Conversations metadata
  conversations: { [conversationId: string]: {
    id: string;
    participantIds: string[];
    lastMessageId?: string;
    lastMessageTime?: number;
    unreadCount: number;
  }};
  
  // Typing indicators
  isTyping: boolean;
  typingUsers: { [conversationId: string]: string[] };
  
  // Security settings
  securityMode: 'strict' | 'temporary' | 'development';
  
  // UI state
  isLoading: boolean;
  error: string | null;
  
  // WebSocket connection
  wsConnected: boolean;
  lastActivity: number;
}

const initialState: ChatState = {
  messages: {},
  temporaryMessages: {},
  conversations: {},
  isTyping: false,
  typingUsers: {},
  securityMode: 'strict',
  isLoading: false,
  error: null,
  wsConnected: false,
  lastActivity: Date.now(),
};

// Async thunks
export const sendMessage = createAsyncThunk(
  'chat/sendMessage',
  async (params: {
    recipientId: string;
    message: string;
    recipientPublicKey: string;
    conversationId: string;
  }) => {
    const { recipientId, message, recipientPublicKey, conversationId } = params;
    
    // Try hardware encryption first if available
    let encrypted;
    let messageId = `msg_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    
    if (bleManager.isConnected()) {
      try {
        encrypted = await bleManager.encryptMessage(message, recipientPublicKey);
      } catch (error) {
        console.log('Hardware encryption failed, falling back to backend');
      }
    }
    
    // If hardware encryption failed or not available, use backend
    if (!encrypted) {
      const encryptResponse = await apiService.encryptMessage(message, recipientPublicKey);
      if (!encryptResponse.success) {
        throw new Error(encryptResponse.error || 'Encryption failed');
      }
      encrypted = encryptResponse.encrypted;
    }
    
    // Send via WebSocket if connected, otherwise via API
    if (apiService.wsConnected) {
      apiService.sendWebSocketMessage({
        type: 'send_message',
        recipientId,
        encryptedMessage: encrypted,
        messageId,
      });
    } else {
      const response = await apiService.sendMessage({
        recipient: recipientId,
        message: message,
        recipientPublicKey,
      });
      
      if (!response.success) {
        throw new Error(response.error || 'Failed to send message');
      }
      messageId = response.message_id || messageId;
    }
    
    // Create message object
    const newMessage: Message = {
      id: messageId,
      senderId: 'current_user', // TODO: Get from auth state
      recipientId,
      content: JSON.stringify(encrypted), // Store encrypted content
      encrypted: true,
      timestamp: Date.now(),
      delivered: false,
      read: false,
      messageType: 'text',
    };
    
    // Store in database
    await apiService.storeMessage(
      conversationId,
      messageId,
      newMessage.senderId,
      newMessage.content,
      'text',
      { originalMessage: message }
    );
    
    return {
      message: newMessage,
      conversationId,
      originalMessage: message,
    };
  }
);

export const loadMessages = createAsyncThunk(
  'chat/loadMessages',
  async (conversationId: string) => {
    const response = await apiService.getMessageHistory(conversationId, 50, 0);
    return {
      conversationId,
      messages: response.messages,
    };
  }
);

export const decryptMessage = createAsyncThunk(
  'chat/decryptMessage',
  async (params: {
    messageId: string;
    encryptedData: any;
    securityMode: 'strict' | 'temporary' | 'development';
  }) => {
    const { messageId, encryptedData, securityMode } = params;
    
    // Try hardware decryption first if available
    if (bleManager.isConnected()) {
      try {
        if (securityMode === 'strict') {
          // In strict mode, hardware keeps the plaintext
          await bleManager.decryptMessage(encryptedData);
          return {
            messageId,
            success: true,
            displayed_on_hardware: true,
            plaintext: null, // Don't return plaintext in strict mode
          };
        } else {
          // In other modes, return plaintext for temporary display
          const plaintext = await bleManager.decryptMessage(encryptedData);
          return {
            messageId,
            success: true,
            displayed_on_hardware: false,
            plaintext,
          };
        }
      } catch (error) {
        console.log('Hardware decryption failed, falling back to backend');
      }
    }
    
    // Fallback to backend decryption
    const response = await apiService.decryptMessage({
      message_id: messageId,
      encryptedData,
    });
    
    return {
      messageId: response.message_id,
      success: response.success,
      displayed_on_hardware: response.displayed_on_hardware,
      plaintext: response.plaintext,
      error: response.error,
    };
  }
);

const chatSlice = createSlice({
  name: 'chat',
  initialState,
  reducers: {
    // Message management
    addMessage: (state, action: PayloadAction<{ conversationId: string; message: Message }>) => {
      const { conversationId, message } = action.payload;
      if (!state.messages[conversationId]) {
        state.messages[conversationId] = [];
      }
      state.messages[conversationId].push(message);
      
      // Update conversation metadata
      if (!state.conversations[conversationId]) {
        state.conversations[conversationId] = {
          id: conversationId,
          participantIds: [message.senderId, message.recipientId],
          unreadCount: 0,
        };
      }
      
      state.conversations[conversationId].lastMessageId = message.id;
      state.conversations[conversationId].lastMessageTime = message.timestamp;
      
      // Increment unread count if not from current user
      if (message.senderId !== 'current_user') {
        state.conversations[conversationId].unreadCount++;
      }
    },
    
    updateMessageStatus: (state, action: PayloadAction<{
      messageId: string;
      conversationId: string;
      updates: Partial<Pick<Message, 'delivered' | 'read'>>;
    }>) => {
      const { messageId, conversationId, updates } = action.payload;
      const messages = state.messages[conversationId];
      if (messages) {
        const messageIndex = messages.findIndex(m => m.id === messageId);
        if (messageIndex !== -1) {
          Object.assign(messages[messageIndex], updates);
        }
      }
    },
    
    markMessageAsRead: (state, action: PayloadAction<string>) => {
      const messageId = action.payload;
      
      // Find and update message across all conversations
      Object.keys(state.messages).forEach(conversationId => {
        const messages = state.messages[conversationId];
        const messageIndex = messages.findIndex(m => m.id === messageId);
        if (messageIndex !== -1) {
          messages[messageIndex].read = true;
        }
      });
    },
    
    markConversationAsRead: (state, action: PayloadAction<string>) => {
      const conversationId = action.payload;
      
      // Mark all messages in conversation as read
      if (state.messages[conversationId]) {
        state.messages[conversationId].forEach(message => {
          message.read = true;
        });
      }
      
      // Reset unread count
      if (state.conversations[conversationId]) {
        state.conversations[conversationId].unreadCount = 0;
      }
    },
    
    // Temporary message storage (for security modes)
    storeTemporaryMessage: (state, action: PayloadAction<{ messageId: string; plaintext: string }>) => {
      const { messageId, plaintext } = action.payload;
      state.temporaryMessages[messageId] = plaintext;
    },
    
    clearTemporaryMessage: (state, action: PayloadAction<string>) => {
      const messageId = action.payload;
      delete state.temporaryMessages[messageId];
    },
    
    clearAllTemporaryMessages: (state) => {
      state.temporaryMessages = {};
    },
    
    // Typing indicators
    setTypingStatus: (state, action: PayloadAction<{ conversationId: string; isTyping: boolean }>) => {
      const { conversationId, isTyping } = action.payload;
      state.isTyping = isTyping;
      
      // Send typing status via WebSocket
      if (apiService.wsConnected) {
        apiService.sendWebSocketMessage({
          type: 'typing_status',
          conversationId,
          isTyping,
        });
      }
    },
    
    updateTypingUsers: (state, action: PayloadAction<{ conversationId: string; users: string[] }>) => {
      const { conversationId, users } = action.payload;
      state.typingUsers[conversationId] = users;
    },
    
    // Security settings
    setSecurityMode: (state, action: PayloadAction<'strict' | 'temporary' | 'development'>) => {
      state.securityMode = action.payload;
      
      // Clear temporary messages when switching to strict mode
      if (action.payload === 'strict') {
        state.temporaryMessages = {};
      }
    },
    
    // WebSocket status
    setWebSocketConnected: (state, action: PayloadAction<boolean>) => {
      state.wsConnected = action.payload;
    },
    
    updateLastActivity: (state) => {
      state.lastActivity = Date.now();
    },
    
    // Error handling
    setError: (state, action: PayloadAction<string | null>) => {
      state.error = action.payload;
    },
    
    clearError: (state) => {
      state.error = null;
    },
    
    // Conversation management
    createConversation: (state, action: PayloadAction<{
      conversationId: string;
      participantIds: string[];
    }>) => {
      const { conversationId, participantIds } = action.payload;
      if (!state.conversations[conversationId]) {
        state.conversations[conversationId] = {
          id: conversationId,
          participantIds,
          unreadCount: 0,
        };
      }
    },
    
    deleteConversation: (state, action: PayloadAction<string>) => {
      const conversationId = action.payload;
      delete state.messages[conversationId];
      delete state.conversations[conversationId];
      delete state.typingUsers[conversationId];
    },
  },
  
  extraReducers: (builder) => {
    builder
      // Send message
      .addCase(sendMessage.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(sendMessage.fulfilled, (state, action) => {
        state.isLoading = false;
        const { message, conversationId, originalMessage } = action.payload;
        
        // Add message to state
        if (!state.messages[conversationId]) {
          state.messages[conversationId] = [];
        }
        state.messages[conversationId].push(message);
        
        // Store original message for display
        if (state.securityMode === 'development') {
          state.temporaryMessages[message.id] = originalMessage;
        }
        
        // Update conversation
        if (!state.conversations[conversationId]) {
          state.conversations[conversationId] = {
            id: conversationId,
            participantIds: [message.senderId, message.recipientId],
            unreadCount: 0,
          };
        }
        state.conversations[conversationId].lastMessageId = message.id;
        state.conversations[conversationId].lastMessageTime = message.timestamp;
      })
      .addCase(sendMessage.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.error.message || 'Failed to send message';
      })
      
      // Load messages
      .addCase(loadMessages.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(loadMessages.fulfilled, (state, action) => {
        state.isLoading = false;
        const { conversationId, messages } = action.payload;
        state.messages[conversationId] = messages;
      })
      .addCase(loadMessages.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.error.message || 'Failed to load messages';
      })
      
      // Decrypt message
      .addCase(decryptMessage.fulfilled, (state, action) => {
        const { messageId, plaintext, displayed_on_hardware } = action.payload;
        
        if (plaintext && !displayed_on_hardware) {
          // Store plaintext temporarily
          state.temporaryMessages[messageId] = plaintext;
          
          // Auto-clear in temporary mode
          if (state.securityMode === 'temporary') {
            setTimeout(() => {
              delete state.temporaryMessages[messageId];
            }, 10000);
          }
        }
      });
  },
});

export const {
  addMessage,
  updateMessageStatus,
  markMessageAsRead,
  markConversationAsRead,
  storeTemporaryMessage,
  clearTemporaryMessage,
  clearAllTemporaryMessages,
  setTypingStatus,
  updateTypingUsers,
  setSecurityMode,
  setWebSocketConnected,
  updateLastActivity,
  setError,
  clearError,
  createConversation,
  deleteConversation,
} = chatSlice.actions;

export default chatSlice.reducer;
/**
 * API Service for Smashanger Mobile
 * Handles communication with the backend server
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';

export interface Message {
  id: string;
  senderId: string;
  recipientId: string;
  content: string;
  encrypted: boolean;
  timestamp: number;
  delivered: boolean;
  read: boolean;
  messageType: 'text' | 'file' | 'system';
}

export interface Contact {
  id: string;
  userId: string;
  displayName: string;
  publicKey: string;
  lastSeen?: number;
  presence: 'online' | 'offline' | 'away' | 'busy';
  notes?: string;
}

export interface EncryptedMessage {
  version: string;
  algorithm: string;
  ciphertext: string;
  nonce: string;
  ephemeral_pubkey: string;
  tag: string;
  timestamp: number;
}

export interface SendMessageRequest {
  recipient: string;
  message: string;
  recipientPublicKey: string;
}

export interface SendMessageResponse {
  success: boolean;
  message_id?: string;
  encrypted?: EncryptedMessage;
  error?: string;
}

export interface DecryptMessageRequest {
  message_id: string;
  encryptedData: EncryptedMessage;
}

export interface DecryptMessageResponse {
  success: boolean;
  message_id: string;
  plaintext?: string;
  displayed_on_hardware: boolean;
  error?: string;
}

export interface UserCreateRequest {
  userId: string;
  publicKey: string;
  displayName?: string;
  avatarHash?: string;
  settings?: Record<string, any>;
}

export interface ContactAddRequest {
  contactUserId: string;
  displayName: string;
  publicKey: string;
  notes?: string;
}

class ApiService {
  private baseUrl: string;
  private wsUrl: string;
  private ws: WebSocket | null = null;
  private wsReconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  private reconnectDelay = 1000;
  private messageQueue: any[] = [];
  private isOnline = true;

  constructor() {
    this.baseUrl = __DEV__ 
      ? 'http://localhost:8081/api' 
      : 'https://api.smashanger.dev/api';
    
    this.wsUrl = __DEV__
      ? 'ws://localhost:8081/relay'
      : 'wss://api.smashanger.dev/relay';
    
    this.setupNetworkMonitoring();
  }

  private async setupNetworkMonitoring() {
    NetInfo.addEventListener(state => {
      this.isOnline = state.isConnected ?? false;
      
      if (this.isOnline) {
        this.processOfflineQueue();
        this.connectWebSocket();
      } else {
        this.disconnectWebSocket();
      }
    });
  }

  // HTTP API Methods
  private async makeRequest(
    endpoint: string, 
    options: RequestInit = {}
  ): Promise<Response> {
    const url = `${this.baseUrl}${endpoint}`;
    
    const defaultOptions: RequestInit = {
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      ...options,
    };

    // Add auth token if available
    const token = await AsyncStorage.getItem('auth_token');
    if (token) {
      defaultOptions.headers = {
        ...defaultOptions.headers,
        'Authorization': `Bearer ${token}`,
      };
    }

    if (!this.isOnline) {
      throw new Error('No network connection');
    }

    const response = await fetch(url, defaultOptions);
    
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || `HTTP ${response.status}`);
    }

    return response;
  }

  private async processOfflineQueue() {
    if (this.messageQueue.length === 0) return;

    console.log(`Processing ${this.messageQueue.length} queued messages`);
    const queue = [...this.messageQueue];
    this.messageQueue = [];

    for (const item of queue) {
      try {
        await this.makeRequest(item.endpoint, item.options);
        console.log('Queued message sent successfully');
      } catch (error) {
        console.error('Failed to send queued message:', error);
        // Re-queue failed messages
        this.messageQueue.push(item);
      }
    }
  }

  // User Management
  async createUser(request: UserCreateRequest): Promise<any> {
    const response = await this.makeRequest('/users', {
      method: 'POST',
      body: JSON.stringify(request),
    });
    return response.json();
  }

  async getUser(userId: string): Promise<any> {
    const response = await this.makeRequest(`/users/${userId}`);
    return response.json();
  }

  // Contact Management
  async getContacts(userId: string): Promise<{ contacts: Contact[] }> {
    const response = await this.makeRequest(`/users/${userId}/contacts`);
    return response.json();
  }

  async addContact(userId: string, request: ContactAddRequest): Promise<any> {
    const response = await this.makeRequest(`/users/${userId}/contacts`, {
      method: 'POST',
      body: JSON.stringify(request),
    });
    return response.json();
  }

  async removeContact(userId: string, contactUserId: string): Promise<any> {
    const response = await this.makeRequest(
      `/users/${userId}/contacts/${contactUserId}`, 
      { method: 'DELETE' }
    );
    return response.json();
  }

  // Messaging
  async sendMessage(request: SendMessageRequest): Promise<SendMessageResponse> {
    try {
      const response = await this.makeRequest('/messaging/send', {
        method: 'POST',
        body: JSON.stringify(request),
      });
      return response.json();
    } catch (error) {
      if (!this.isOnline) {
        // Queue message for later
        this.messageQueue.push({
          endpoint: '/messaging/send',
          options: {
            method: 'POST',
            body: JSON.stringify(request),
          },
        });
        
        return {
          success: false,
          error: 'Message queued (offline)',
        };
      }
      throw error;
    }
  }

  async decryptMessage(request: DecryptMessageRequest): Promise<DecryptMessageResponse> {
    const response = await this.makeRequest('/messaging/decrypt', {
      method: 'POST',
      body: JSON.stringify(request),
    });
    return response.json();
  }

  async getMessageHistory(
    conversationId: string, 
    limit = 50, 
    offset = 0
  ): Promise<{ messages: Message[] }> {
    const response = await this.makeRequest(
      `/conversations/${conversationId}/messages?limit=${limit}&offset=${offset}`
    );
    return response.json();
  }

  async storeMessage(
    conversationId: string,
    messageId: string,
    senderId: string,
    content: string,
    messageType = 'text',
    metadata = {}
  ): Promise<any> {
    const response = await this.makeRequest(`/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify({
        messageId,
        senderId,
        content,
        messageType,
        metadata,
      }),
    });
    return response.json();
  }

  // Crypto Operations
  async generateKeypair(): Promise<any> {
    const response = await this.makeRequest('/crypto/generate-keypair', {
      method: 'POST',
    });
    return response.json();
  }

  async encryptMessage(message: string, recipientPublicKey: string): Promise<any> {
    const response = await this.makeRequest('/crypto/encrypt', {
      method: 'POST',
      body: JSON.stringify({
        message,
        recipientPublicKey,
      }),
    });
    return response.json();
  }

  async setSecurityMode(mode: 'strict' | 'temporary' | 'development'): Promise<any> {
    const response = await this.makeRequest('/crypto/security-mode', {
      method: 'POST',
      body: JSON.stringify({ mode }),
    });
    return response.json();
  }

  // Hardware Status
  async getHardwareStatus(): Promise<any> {
    const response = await this.makeRequest('/hardware/status');
    return response.json();
  }

  async sendHardwareCommand(command: string, params?: any): Promise<any> {
    const response = await this.makeRequest('/hardware/command', {
      method: 'POST',
      body: JSON.stringify({
        command,
        params,
      }),
    });
    return response.json();
  }

  // WebSocket Management
  connectWebSocket(userId?: string) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return;
    }

    if (!this.isOnline) {
      console.log('Cannot connect WebSocket: offline');
      return;
    }

    try {
      this.ws = new WebSocket(this.wsUrl);

      this.ws.onopen = () => {
        console.log('WebSocket connected');
        this.wsReconnectAttempts = 0;

        // Authenticate if userId provided
        if (userId) {
          this.authenticateWebSocket(userId);
        }
      };

      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          this.handleWebSocketMessage(data);
        } catch (error) {
          console.error('Failed to parse WebSocket message:', error);
        }
      };

      this.ws.onclose = () => {
        console.log('WebSocket disconnected');
        this.ws = null;
        this.scheduleReconnection();
      };

      this.ws.onerror = (error) => {
        console.error('WebSocket error:', error);
      };
    } catch (error) {
      console.error('Failed to create WebSocket:', error);
      this.scheduleReconnection();
    }
  }

  disconnectWebSocket() {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  private async authenticateWebSocket(userId: string) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    // Get stored public key and generate signature
    const publicKey = await AsyncStorage.getItem(`${userId}_publicKey`);
    const signature = 'dummy-signature'; // TODO: Generate proper signature

    this.ws.send(JSON.stringify({
      type: 'authenticate',
      userId,
      publicKey,
      signature,
    }));
  }

  private scheduleReconnection() {
    if (this.wsReconnectAttempts >= this.maxReconnectAttempts) {
      console.log('Max reconnection attempts reached');
      return;
    }

    const delay = this.reconnectDelay * Math.pow(2, this.wsReconnectAttempts);
    this.wsReconnectAttempts++;

    console.log(`Reconnecting WebSocket in ${delay}ms (attempt ${this.wsReconnectAttempts})`);
    
    setTimeout(() => {
      if (this.isOnline) {
        this.connectWebSocket();
      }
    }, delay);
  }

  private handleWebSocketMessage(message: any) {
    console.log('Received WebSocket message:', message.type);

    switch (message.type) {
      case 'handshake':
        console.log('Received handshake from server');
        break;

      case 'auth_success':
        console.log('WebSocket authentication successful');
        break;

      case 'auth_error':
        console.error('WebSocket authentication failed:', message.error);
        break;

      case 'new_message':
        this.handleIncomingMessage(message);
        break;

      case 'delivery_confirmed':
        this.handleDeliveryConfirmation(message);
        break;

      case 'presence_data':
        this.handlePresenceUpdate(message);
        break;

      case 'server_shutdown':
        console.log('Server is shutting down');
        this.disconnectWebSocket();
        break;

      default:
        console.log('Unknown WebSocket message type:', message.type);
    }
  }

  private handleIncomingMessage(message: any) {
    // TODO: Emit event or dispatch to Redux store
    console.log('New message received:', message);
    
    // Send delivery confirmation
    this.sendWebSocketMessage({
      type: 'delivery_confirmation',
      messageId: message.messageId,
    });
  }

  private handleDeliveryConfirmation(message: any) {
    // TODO: Update message status in store
    console.log('Message delivered:', message.messageId);
  }

  private handlePresenceUpdate(message: any) {
    // TODO: Update contact presence in store
    console.log('Presence update:', message.presence);
  }

  sendWebSocketMessage(message: any) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    } else {
      console.log('WebSocket not connected, cannot send message');
    }
  }

  // Presence Management
  setPresence(presence: 'online' | 'away' | 'busy' | 'offline') {
    this.sendWebSocketMessage({
      type: 'set_presence',
      presence,
    });
  }

  getPresence(userIds: string[]) {
    this.sendWebSocketMessage({
      type: 'get_presence',
      userIds,
    });
  }

  // Utility Methods
  async getServerStats(): Promise<any> {
    const response = await this.makeRequest('/stats');
    return response.json();
  }

  async checkHealth(): Promise<boolean> {
    try {
      const response = await this.makeRequest('/health');
      const health = await response.json();
      return health.status === 'healthy';
    } catch {
      return false;
    }
  }
}

export const apiService = new ApiService();
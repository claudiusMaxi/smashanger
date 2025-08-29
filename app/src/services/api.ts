/**
 * Smashanger API Service
 * TypeScript service for backend communication
 */

export interface HardwareStatus {
  connected: boolean;
  port?: string;
  deviceInfo?: {
    device_id: string;
    firmware_version: string;
    hardware_version: string;
    serial_number: string;
    secure_element_status: string;
  };
  lastHeartbeat?: number;
  reconnectAttempts?: number;
}

export interface CryptoResponse {
  success: boolean;
  error?: string;
  data?: any;
}

export interface MessageResponse {
  success: boolean;
  message_id?: string;
  encrypted?: any;
  plaintext?: string;
  displayed_on_hardware?: boolean;
  error?: string;
}

export class SmashApiService {
  private baseUrl: string;
  private wsUrl: string;
  private ws: WebSocket | null = null;
  private eventHandlers: Map<string, ((data: any) => void)[]> = new Map();

  constructor(baseUrl: string = 'http://localhost:8081') {
    this.baseUrl = baseUrl;
    this.wsUrl = baseUrl.replace('http', 'ws') + '/ws';
  }

  // REST API Methods
  async get(endpoint: string): Promise<any> {
    try {
      const response = await fetch(`${this.baseUrl}/api${endpoint}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include'
      });
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      
      return await response.json();
    } catch (error) {
      console.error(`API GET ${endpoint} error:`, error);
      throw error;
    }
  }

  async post(endpoint: string, data: any): Promise<any> {
    try {
      const response = await fetch(`${this.baseUrl}/api${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify(data)
      });
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      
      return await response.json();
    } catch (error) {
      console.error(`API POST ${endpoint} error:`, error);
      throw error;
    }
  }

  // Hardware Methods
  async getHardwareStatus(): Promise<HardwareStatus> {
    return await this.get('/hardware/status');
  }

  async scanHardware(): Promise<HardwareStatus> {
    return await this.get('/hardware/scan');
  }

  async sendHardwareCommand(command: string, params?: any): Promise<CryptoResponse> {
    return await this.post('/hardware/command', { command, params });
  }

  // Crypto Methods
  async generateKeypair(): Promise<CryptoResponse> {
    return await this.post('/crypto/generate-keypair', {});
  }

  async encryptMessage(message: string, recipientPublicKey: string): Promise<CryptoResponse> {
    return await this.post('/crypto/encrypt', {
      message,
      recipientPublicKey
    });
  }

  async decryptMessage(encryptedData: any): Promise<CryptoResponse> {
    return await this.post('/crypto/decrypt', {
      encryptedData
    });
  }

  async setSecurityMode(mode: 'strict' | 'temporary' | 'development'): Promise<CryptoResponse> {
    return await this.post('/crypto/security-mode', { mode });
  }

  // Messaging Methods
  async sendMessage(recipient: string, message: string, recipientPublicKey: string): Promise<MessageResponse> {
    return await this.post('/messaging/send', {
      recipient,
      message,
      recipientPublicKey
    });
  }

  async decryptIncomingMessage(messageId: string, encryptedData: any): Promise<MessageResponse> {
    return await this.post('/messaging/decrypt', {
      message_id: messageId,
      encryptedData
    });
  }

  // Statistics
  async getStats(): Promise<any> {
    return await this.get('/stats');
  }

  // Health Check
  async getHealth(): Promise<any> {
    return await this.get('/health');
  }

  // WebSocket Methods
  connectWebSocket(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(this.wsUrl);
        
        this.ws.onopen = () => {
          console.log('WebSocket connected');
          this.subscribeToChannel('hardware');
          this.subscribeToChannel('crypto');
          this.subscribeToChannel('messages');
          resolve();
        };
        
        this.ws.onmessage = (event) => {
          try {
            const message = JSON.parse(event.data);
            this.handleWebSocketMessage(message);
          } catch (error) {
            console.error('WebSocket message parse error:', error);
          }
        };
        
        this.ws.onclose = (event) => {
          console.log('WebSocket closed:', event.code, event.reason);
          this.ws = null;
          
          // Attempt reconnection after delay
          setTimeout(() => {
            this.connectWebSocket();
          }, 5000);
        };
        
        this.ws.onerror = (error) => {
          console.error('WebSocket error:', error);
          reject(error);
        };
      } catch (error) {
        reject(error);
      }
    });
  }

  private handleWebSocketMessage(message: any) {
    const { type, data } = message;
    
    // Emit to registered handlers
    const handlers = this.eventHandlers.get(type) || [];
    handlers.forEach(handler => {
      try {
        handler(data);
      } catch (error) {
        console.error(`WebSocket handler error for ${type}:`, error);
      }
    });
  }

  private subscribeToChannel(channel: string) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendWebSocketMessage({
        type: 'subscribe',
        data: { channel }
      });
    }
  }

  private sendWebSocketMessage(message: any) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        id: this.generateMessageId(),
        ...message
      }));
    }
  }

  // Event Handlers
  on(event: string, handler: (data: any) => void) {
    if (!this.eventHandlers.has(event)) {
      this.eventHandlers.set(event, []);
    }
    this.eventHandlers.get(event)!.push(handler);
  }

  off(event: string, handler: (data: any) => void) {
    const handlers = this.eventHandlers.get(event);
    if (handlers) {
      const index = handlers.indexOf(handler);
      if (index > -1) {
        handlers.splice(index, 1);
      }
    }
  }

  // WebSocket Command Methods
  async sendWebSocketCommand(type: string, command: string, params?: any): Promise<any> {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        reject(new Error('WebSocket not connected'));
        return;
      }

      const messageId = this.generateMessageId();
      
      // Set up response handler
      const responseHandler = (data: any) => {
        if (data.id === messageId) {
          this.off(`${type}_response`, responseHandler);
          this.off('error', errorHandler);
          
          if (data.error) {
            reject(new Error(data.error));
          } else {
            resolve(data.data);
          }
        }
      };

      const errorHandler = (data: any) => {
        if (data.id === messageId) {
          this.off(`${type}_response`, responseHandler);
          this.off('error', errorHandler);
          reject(new Error(data.error));
        }
      };

      this.on(`${type}_response`, responseHandler);
      this.on('error', errorHandler);

      // Send command
      this.sendWebSocketMessage({
        id: messageId,
        type: `${type}_command`,
        data: { command, params }
      });

      // Timeout after 10 seconds
      setTimeout(() => {
        this.off(`${type}_response`, responseHandler);
        this.off('error', errorHandler);
        reject(new Error('Command timeout'));
      }, 10000);
    });
  }

  async sendHardwareCommandWS(command: string, params?: any): Promise<any> {
    return this.sendWebSocketCommand('hardware', command, params);
  }

  async sendCryptoCommandWS(command: string, params?: any): Promise<any> {
    return this.sendWebSocketCommand('crypto', command, params);
  }

  // Utility Methods
  private generateMessageId(): string {
    return `msg_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
  }

  // Connection Status
  isWebSocketConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  // Cleanup
  disconnect() {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.eventHandlers.clear();
  }
}

// Create singleton instance
export const apiService = new SmashApiService();

// Auto-connect on load
apiService.connectWebSocket().catch(error => {
  console.error('Initial WebSocket connection failed:', error);
});
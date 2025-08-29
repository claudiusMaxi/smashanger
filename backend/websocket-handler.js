/**
 * Smashanger WebSocket Handler
 * Real-time communication for hardware status and messaging events
 */

const WebSocket = require('ws');
const { v4: uuidv4 } = require('uuid');
const config = require('./config');
const logger = require('./logger');

class WebSocketHandler {
  constructor(server, hardwareService, cryptoService) {
    this.server = server;
    this.hardware = hardwareService;
    this.crypto = cryptoService;
    
    this.wss = null;
    this.clients = new Map();
    this.heartbeatInterval = null;
    
    this.init();
  }

  init() {
    logger.websocket('Initializing WebSocket server');
    
    // Create WebSocket server
    this.wss = new WebSocket.Server({
      server: this.server,
      path: '/ws',
      verifyClient: this.verifyClient.bind(this)
    });
    
    this.setupEventHandlers();
    this.setupHeartbeat();
    this.setupServiceListeners();
  }

  verifyClient(info) {
    // Basic verification - can be extended with authentication
    const origin = info.origin;
    const allowedOrigins = config.server.cors.origin;
    
    if (Array.isArray(allowedOrigins)) {
      return allowedOrigins.includes(origin);
    }
    
    return origin === allowedOrigins;
  }

  setupEventHandlers() {
    this.wss.on('connection', (ws, request) => {
      const clientId = uuidv4();
      const clientInfo = {
        id: clientId,
        ws: ws,
        connected: true,
        lastPing: Date.now(),
        subscriptions: new Set(),
        ip: request.socket.remoteAddress
      };
      
      this.clients.set(clientId, clientInfo);
      
      logger.websocket(`Client connected`, { 
        clientId, 
        ip: clientInfo.ip,
        totalClients: this.clients.size 
      });
      
      // Setup client event handlers
      this.setupClientHandlers(clientId, ws);
      
      // Send initial status
      this.sendToClient(clientId, {
        type: 'connection',
        data: {
          clientId: clientId,
          status: 'connected'
        }
      });
      
      // Send current hardware status
      this.sendHardwareStatus(clientId);
    });

    this.wss.on('error', (error) => {
      logger.error(`WebSocket server error: ${error.message}`);
    });
  }

  setupClientHandlers(clientId, ws) {
    ws.on('message', (data) => {
      this.handleClientMessage(clientId, data);
    });

    ws.on('pong', () => {
      const client = this.clients.get(clientId);
      if (client) {
        client.lastPing = Date.now();
      }
    });

    ws.on('close', (code, reason) => {
      logger.websocket(`Client disconnected`, { 
        clientId, 
        code, 
        reason: reason.toString() 
      });
      
      this.clients.delete(clientId);
    });

    ws.on('error', (error) => {
      logger.error(`WebSocket client error: ${error.message}`, { clientId });
      this.clients.delete(clientId);
    });
  }

  setupHeartbeat() {
    this.heartbeatInterval = setInterval(() => {
      const now = Date.now();
      
      for (const [clientId, client] of this.clients) {
        if (now - client.lastPing > config.websocket.heartbeat * 2) {
          // Client didn't respond to ping, disconnect
          logger.websocket(`Client heartbeat timeout`, { clientId });
          client.ws.terminate();
          this.clients.delete(clientId);
        } else {
          // Send ping
          client.ws.ping();
        }
      }
    }, config.websocket.heartbeat);
  }

  setupServiceListeners() {
    // Hardware service events
    this.hardware.on('connected', () => {
      this.broadcastToAll({
        type: 'hardware_status',
        data: {
          connected: true,
          timestamp: Date.now()
        }
      });
    });

    this.hardware.on('disconnected', () => {
      this.broadcastToAll({
        type: 'hardware_status',
        data: {
          connected: false,
          timestamp: Date.now()
        }
      });
    });

    this.hardware.on('device_info', (deviceInfo) => {
      this.broadcastToAll({
        type: 'device_info',
        data: deviceInfo
      });
    });

    this.hardware.on('notification', (notification) => {
      this.broadcastToAll({
        type: 'hardware_notification',
        data: notification
      });
    });

    // Crypto service events
    this.crypto.on('ready', () => {
      this.broadcastToAll({
        type: 'crypto_status',
        data: {
          ready: true,
          securityMode: this.crypto.getSecurityMode(),
          timestamp: Date.now()
        }
      });
    });

    this.crypto.on('security_mode_changed', (data) => {
      this.broadcastToAll({
        type: 'security_mode_changed',
        data: data
      });
    });

    this.crypto.on('message_decrypted', (data) => {
      this.broadcastToSubscribers('messages', {
        type: 'message_decrypted',
        data: data
      });
    });

    this.crypto.on('message_encrypted', (data) => {
      this.broadcastToSubscribers('messages', {
        type: 'message_encrypted', 
        data: data
      });
    });

    this.crypto.on('temporary_data_cleared', (messageId) => {
      this.broadcastToAll({
        type: 'temporary_data_cleared',
        data: { messageId }
      });
    });
  }

  handleClientMessage(clientId, data) {
    try {
      const message = JSON.parse(data.toString());
      const client = this.clients.get(clientId);
      
      if (!client) {
        logger.warn(`Message from unknown client: ${clientId}`);
        return;
      }

      logger.websocket(`Message from client`, { 
        clientId, 
        type: message.type,
        id: message.id 
      });

      switch (message.type) {
        case 'subscribe':
          this.handleSubscription(clientId, message);
          break;
          
        case 'unsubscribe':
          this.handleUnsubscription(clientId, message);
          break;
          
        case 'get_status':
          this.handleGetStatus(clientId, message);
          break;
          
        case 'hardware_command':
          this.handleHardwareCommand(clientId, message);
          break;
          
        case 'crypto_command':
          this.handleCryptoCommand(clientId, message);
          break;
          
        default:
          this.sendError(clientId, message.id, `Unknown message type: ${message.type}`);
      }
    } catch (error) {
      logger.error(`Failed to handle client message: ${error.message}`, { clientId });
      this.sendError(clientId, null, 'Invalid message format');
    }
  }

  handleSubscription(clientId, message) {
    const client = this.clients.get(clientId);
    const { channel } = message.data;
    
    if (client && channel) {
      client.subscriptions.add(channel);
      this.sendToClient(clientId, {
        type: 'subscribed',
        id: message.id,
        data: { channel }
      });
      
      logger.websocket(`Client subscribed to channel`, { clientId, channel });
    }
  }

  handleUnsubscription(clientId, message) {
    const client = this.clients.get(clientId);
    const { channel } = message.data;
    
    if (client && channel) {
      client.subscriptions.delete(channel);
      this.sendToClient(clientId, {
        type: 'unsubscribed',
        id: message.id,
        data: { channel }
      });
      
      logger.websocket(`Client unsubscribed from channel`, { clientId, channel });
    }
  }

  async handleGetStatus(clientId, message) {
    try {
      const status = {
        hardware: this.hardware.getDeviceStatus(),
        crypto: this.crypto.getStatus(),
        timestamp: Date.now()
      };
      
      this.sendToClient(clientId, {
        type: 'status',
        id: message.id,
        data: status
      });
    } catch (error) {
      this.sendError(clientId, message.id, `Failed to get status: ${error.message}`);
    }
  }

  async handleHardwareCommand(clientId, message) {
    try {
      const { command, params } = message.data;
      let response;
      
      switch (command) {
        case 'get_info':
          response = await this.hardware.sendCommand('GET_INFO');
          break;
        case 'get_status':
          response = await this.hardware.sendCommand('GET_STATUS');
          break;
        default:
          response = await this.hardware.sendCommand(command, params);
      }
      
      this.sendToClient(clientId, {
        type: 'hardware_response',
        id: message.id,
        data: response
      });
    } catch (error) {
      this.sendError(clientId, message.id, `Hardware command failed: ${error.message}`);
    }
  }

  async handleCryptoCommand(clientId, message) {
    try {
      const { command, params } = message.data;
      let response;
      
      switch (command) {
        case 'generate_keypair':
          response = await this.crypto.generateKeypair();
          break;
        case 'get_public_key':
          response = await this.crypto.getPublicKey(params.keyId);
          break;
        case 'encrypt_message':
          response = await this.crypto.encryptMessage(params.message, params.recipientPublicKey);
          break;
        case 'decrypt_message':
          response = await this.crypto.decryptMessage(params.encryptedData);
          break;
        case 'set_security_mode':
          response = await this.crypto.setSecurityMode(params.mode);
          break;
        case 'get_secure_random':
          response = await this.crypto.getSecureRandom(params.bytes);
          break;
        default:
          throw new Error(`Unknown crypto command: ${command}`);
      }
      
      this.sendToClient(clientId, {
        type: 'crypto_response',
        id: message.id,
        data: response
      });
    } catch (error) {
      this.sendError(clientId, message.id, `Crypto command failed: ${error.message}`);
    }
  }

  sendToClient(clientId, message) {
    const client = this.clients.get(clientId);
    
    if (client && client.ws.readyState === WebSocket.OPEN) {
      try {
        client.ws.send(JSON.stringify(message));
      } catch (error) {
        logger.error(`Failed to send message to client: ${error.message}`, { clientId });
      }
    }
  }

  sendError(clientId, messageId, error) {
    this.sendToClient(clientId, {
      type: 'error',
      id: messageId,
      error: error
    });
  }

  sendHardwareStatus(clientId) {
    const status = this.hardware.getDeviceStatus();
    this.sendToClient(clientId, {
      type: 'hardware_status',
      data: status
    });
  }

  broadcastToAll(message) {
    for (const [clientId] of this.clients) {
      this.sendToClient(clientId, message);
    }
  }

  broadcastToSubscribers(channel, message) {
    for (const [clientId, client] of this.clients) {
      if (client.subscriptions.has(channel)) {
        this.sendToClient(clientId, message);
      }
    }
  }

  // Statistics
  getStats() {
    const clientStats = Array.from(this.clients.values()).map(client => ({
      id: client.id,
      connected: client.connected,
      lastPing: client.lastPing,
      subscriptions: Array.from(client.subscriptions),
      ip: client.ip
    }));
    
    return {
      totalClients: this.clients.size,
      clients: clientStats
    };
  }

  // Cleanup
  shutdown() {
    logger.websocket('Shutting down WebSocket server');
    
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
    }
    
    // Close all client connections
    for (const [clientId, client] of this.clients) {
      try {
        client.ws.close(1001, 'Server shutting down');
      } catch (error) {
        logger.error(`Error closing client connection: ${error.message}`, { clientId });
      }
    }
    
    this.clients.clear();
    
    if (this.wss) {
      this.wss.close();
    }
  }
}

module.exports = WebSocketHandler;
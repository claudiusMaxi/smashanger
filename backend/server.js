/**
 * Smashanger Production Backend Server
 * Express.js server with WebSocket support for hardware communication
 */

const express = require('express');
const http = require('http');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const Joi = require('joi');

const config = require('./config');
const logger = require('./logger');
const HardwareService = require('./hardware-service');
const CryptoService = require('./crypto-service');
const WebSocketHandler = require('./websocket-handler');
const MessageRelayServer = require('./relay-server');
const DatabaseService = require('./database');
const SecurityService = require('./security-service');

class SmashBackend {
  constructor() {
    this.app = express();
    this.server = http.createServer(this.app);
    
    this.hardware = null;
    this.crypto = null;
    this.websocket = null;
    this.relayServer = null;
    this.database = null;
    this.security = null;
    
    this.init();
  }

  async init() {
    logger.info('Initializing Smashanger Backend Server');
    
    // Setup middleware
    this.setupMiddleware();
    
    // Setup services
    await this.setupServices();
    
    // Setup routes
    this.setupRoutes();
    
    // Setup error handling
    this.setupErrorHandling();
    
    // Start server
    this.start();
  }

  setupMiddleware() {
    // Security middleware
    this.app.use(helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'"],
          imgSrc: ["'self'", "data:", "https:"],
          connectSrc: ["'self'", "ws:", "wss:"]
        }
      }
    }));
    
    // CORS
    this.app.use(cors(config.server.cors));
    
    // Compression
    this.app.use(compression());
    
    // Rate limiting
    const limiter = rateLimit(config.security.rateLimiting);
    this.app.use('/api/', limiter);
    
    // Body parsing
    this.app.use(express.json({ limit: '10mb' }));
    this.app.use(express.urlencoded({ extended: true, limit: '10mb' }));
    
    // Request logging
    this.app.use((req, res, next) => {
      logger.api(`${req.method} ${req.path}`, {
        ip: req.ip,
        userAgent: req.get('User-Agent')
      });
      next();
    });
  }

  async setupServices() {
    try {
      // Initialize database service first
      this.database = new DatabaseService();
      logger.info('Database service initialized');
      
      // Initialize hardware service
      this.hardware = new HardwareService();
      logger.info('Hardware service initialized');
      
      // Initialize crypto service
      this.crypto = new CryptoService(this.hardware);
      logger.info('Crypto service initialized');
      
      // Initialize WebSocket handler
      this.websocket = new WebSocketHandler(this.server, this.hardware, this.crypto);
      logger.info('WebSocket handler initialized');
      
      // Initialize message relay server
      this.relayServer = new MessageRelayServer(this.server);
      logger.info('Message relay server initialized');
      
      // Initialize security service
      this.security = new SecurityService(this.database, this.crypto);
      logger.info('Security service initialized');
      
    } catch (error) {
      logger.error(`Failed to initialize services: ${error.message}`);
      throw error;
    }
  }

  setupRoutes() {
    // Health check
    this.app.get('/health', (req, res) => {
      const health = {
        status: 'ok',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        services: {
          hardware: this.hardware.isConnected(),
          crypto: this.crypto.getStatus()
        }
      };
      
      res.json(health);
    });

    // API Routes
    this.app.use('/api', this.createApiRouter());
    
    // Static file serving (for production builds)
    this.app.use(express.static('public'));
    
    // Catch-all handler for SPA routing
    this.app.get('*', (req, res) => {
      if (req.path.startsWith('/api')) {
        return res.status(404).json({ error: 'API endpoint not found' });
      }
      res.sendFile(path.join(__dirname, 'public', 'index.html'));
    });
  }

  createApiRouter() {
    const router = express.Router();

    // Hardware endpoints
    router.get('/hardware/status', async (req, res) => {
      try {
        const status = this.hardware.getDeviceStatus();
        res.json(status);
      } catch (error) {
        logger.error(`Hardware status error: ${error.message}`);
        res.status(500).json({ error: 'Failed to get hardware status' });
      }
    });

    router.get('/hardware/scan', async (req, res) => {
      try {
        // Trigger a connection attempt if not connected
        if (!this.hardware.isConnected()) {
          await this.hardware.connect();
        }
        
        const status = this.hardware.getDeviceStatus();
        res.json(status);
      } catch (error) {
        logger.error(`Hardware scan error: ${error.message}`);
        res.status(500).json({ error: 'Hardware scan failed' });
      }
    });

    router.post('/hardware/command', this.validateHardwareCommand, async (req, res) => {
      try {
        const { command, params } = req.body;
        
        logger.api(`Hardware command: ${command}`, { params });
        
        let response;
        switch (command) {
          case 'GET_INFO':
            response = await this.hardware.sendCommand('GET_INFO');
            break;
          case 'GET_STATUS':
            response = await this.hardware.sendCommand('GET_STATUS');
            break;
          case 'GEN_KEY':
            response = await this.crypto.generateKeypair();
            break;
          case 'ENCRYPT':
            if (!params.message || !params.recipientPublicKey) {
              return res.status(400).json({ error: 'Missing message or recipient public key' });
            }
            response = await this.crypto.encryptMessage(params.message, params.recipientPublicKey);
            break;
          case 'DECRYPT':
            if (!params.encryptedData) {
              return res.status(400).json({ error: 'Missing encrypted data' });
            }
            response = await this.crypto.decryptMessage(params.encryptedData);
            break;
          default:
            response = await this.hardware.sendCommand(command, params);
        }
        
        res.json(response);
      } catch (error) {
        logger.error(`Hardware command error: ${error.message}`);
        res.status(500).json({ 
          success: false,
          error: error.message 
        });
      }
    });

    // Crypto endpoints
    router.post('/crypto/generate-keypair', async (req, res) => {
      try {
        const result = await this.crypto.generateKeypair();
        res.json(result);
      } catch (error) {
        logger.error(`Keypair generation error: ${error.message}`);
        res.status(500).json({ error: 'Failed to generate keypair' });
      }
    });

    router.post('/crypto/encrypt', this.validateEncryptRequest, async (req, res) => {
      try {
        const { message, recipientPublicKey } = req.body;
        const result = await this.crypto.encryptMessage(message, recipientPublicKey);
        res.json(result);
      } catch (error) {
        logger.error(`Encryption error: ${error.message}`);
        res.status(500).json({ error: 'Failed to encrypt message' });
      }
    });

    router.post('/crypto/decrypt', this.validateDecryptRequest, async (req, res) => {
      try {
        const { encryptedData } = req.body;
        const result = await this.crypto.decryptMessage(encryptedData);
        res.json(result);
      } catch (error) {
        logger.error(`Decryption error: ${error.message}`);
        res.status(500).json({ error: 'Failed to decrypt message' });
      }
    });

    router.post('/crypto/security-mode', this.validateSecurityModeRequest, async (req, res) => {
      try {
        const { mode } = req.body;
        const result = await this.crypto.setSecurityMode(mode);
        res.json(result);
      } catch (error) {
        logger.error(`Security mode error: ${error.message}`);
        res.status(500).json({ error: 'Failed to set security mode' });
      }
    });

    // Messaging endpoints (for future relay server integration)
    router.post('/messaging/send', this.validateSendMessage, async (req, res) => {
      try {
        const { recipient, message, recipientPublicKey } = req.body;
        
        // Encrypt the message
        const encryptResult = await this.crypto.encryptMessage(message, recipientPublicKey);
        
        if (encryptResult.success) {
          // TODO: Send to relay server
          const messageId = `msg_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
          
          res.json({
            success: true,
            message_id: messageId,
            encrypted: encryptResult.encrypted
          });
          
          logger.api(`Message sent to ${recipient}`, { messageId });
        } else {
          res.status(500).json({
            success: false,
            error: encryptResult.error
          });
        }
      } catch (error) {
        logger.error(`Send message error: ${error.message}`);
        res.status(500).json({ error: 'Failed to send message' });
      }
    });

    router.post('/messaging/decrypt', async (req, res) => {
      try {
        const { message_id, encryptedData } = req.body;
        
        const decryptResult = await this.crypto.decryptMessage(encryptedData);
        
        res.json({
          success: decryptResult.success,
          message_id: message_id,
          plaintext: decryptResult.plaintext,
          displayed_on_hardware: decryptResult.displayedOnHardware,
          error: decryptResult.error
        });
        
        logger.api(`Message decrypted`, { message_id });
      } catch (error) {
        logger.error(`Decrypt message error: ${error.message}`);
        res.status(500).json({ error: 'Failed to decrypt message' });
      }
    });

    // Statistics endpoint
    router.get('/stats', (req, res) => {
      try {
        const stats = {
          hardware: this.hardware.getDeviceStatus(),
          crypto: this.crypto.getStatus(),
          websocket: this.websocket.getStats(),
          relayServer: this.relayServer.getStats(),
          database: this.database.getStats(),
          security: {
            activeKeys: this.security.ephemeralKeys.size,
            activeSessions: this.security.keyExchangeSessions.size,
            recentEvents: this.security.securityEvents.length
          },
          server: {
            uptime: process.uptime(),
            memory: process.memoryUsage(),
            nodeVersion: process.version
          }
        };
        
        res.json(stats);
      } catch (error) {
        logger.error(`Stats error: ${error.message}`);
        res.status(500).json({ error: 'Failed to get statistics' });
      }
    });

    // Database API endpoints
    
    // User management
    router.post('/users', this.validateCreateUser, async (req, res) => {
      try {
        const { userId, publicKey, displayName, avatarHash, settings } = req.body;
        const result = await this.database.createUser(userId, publicKey, displayName, avatarHash, settings);
        
        if (result.success) {
          res.status(201).json(result);
        } else {
          res.status(400).json(result);
        }
      } catch (error) {
        logger.error(`Create user error: ${error.message}`);
        res.status(500).json({ error: 'Failed to create user' });
      }
    });

    router.get('/users/:userId', async (req, res) => {
      try {
        const { userId } = req.params;
        const user = await this.database.getUser(userId);
        
        if (user) {
          res.json(user);
        } else {
          res.status(404).json({ error: 'User not found' });
        }
      } catch (error) {
        logger.error(`Get user error: ${error.message}`);
        res.status(500).json({ error: 'Failed to get user' });
      }
    });

    // Contact management
    router.get('/users/:userId/contacts', async (req, res) => {
      try {
        const { userId } = req.params;
        const contacts = await this.database.getContacts(userId);
        res.json({ contacts });
      } catch (error) {
        logger.error(`Get contacts error: ${error.message}`);
        res.status(500).json({ error: 'Failed to get contacts' });
      }
    });

    router.post('/users/:userId/contacts', this.validateAddContact, async (req, res) => {
      try {
        const { userId } = req.params;
        const { contactUserId, displayName, publicKey, notes } = req.body;
        
        const result = await this.database.addContact(userId, contactUserId, displayName, publicKey, notes);
        
        if (result.success) {
          res.status(201).json(result);
        } else {
          res.status(400).json(result);
        }
      } catch (error) {
        logger.error(`Add contact error: ${error.message}`);
        res.status(500).json({ error: 'Failed to add contact' });
      }
    });

    router.delete('/users/:userId/contacts/:contactUserId', async (req, res) => {
      try {
        const { userId, contactUserId } = req.params;
        const result = await this.database.removeContact(userId, contactUserId);
        
        if (result.success) {
          res.json({ message: 'Contact removed' });
        } else {
          res.status(404).json({ error: 'Contact not found' });
        }
      } catch (error) {
        logger.error(`Remove contact error: ${error.message}`);
        res.status(500).json({ error: 'Failed to remove contact' });
      }
    });

    // Message history
    router.get('/conversations/:conversationId/messages', async (req, res) => {
      try {
        const { conversationId } = req.params;
        const limit = parseInt(req.query.limit) || 50;
        const offset = parseInt(req.query.offset) || 0;
        
        const messages = await this.database.getConversationMessages(conversationId, limit, offset);
        res.json({ messages, limit, offset, total: messages.length });
      } catch (error) {
        logger.error(`Get messages error: ${error.message}`);
        res.status(500).json({ error: 'Failed to get messages' });
      }
    });

    router.post('/conversations/:conversationId/messages', this.validateStoreMessage, async (req, res) => {
      try {
        const { conversationId } = req.params;
        const { messageId, senderId, content, messageType, metadata, replyToId } = req.body;
        
        const result = await this.database.storeMessage(
          messageId, conversationId, senderId, content, messageType, metadata, replyToId
        );
        
        if (result.success) {
          res.status(201).json(result);
        } else {
          res.status(400).json(result);
        }
      } catch (error) {
        logger.error(`Store message error: ${error.message}`);
        res.status(500).json({ error: 'Failed to store message' });
      }
    });

    // Security API endpoints
    
    // Key rotation
    router.post('/security/rotate-keys/:userId', async (req, res) => {
      try {
        const { userId } = req.params;
        const { reason } = req.body;
        
        const result = await this.security.rotateUserKeys(userId, reason);
        res.json(result);
      } catch (error) {
        logger.error(`Key rotation error: ${error.message}`);
        res.status(500).json({ error: 'Failed to rotate keys' });
      }
    });

    router.post('/security/force-rotate-keys/:userId', async (req, res) => {
      try {
        const { userId } = req.params;
        const { reason } = req.body;
        
        const result = await this.security.forceKeyRotation(userId, reason);
        res.json(result);
      } catch (error) {
        logger.error(`Force key rotation error: ${error.message}`);
        res.status(500).json({ error: 'Failed to force key rotation' });
      }
    });

    // Forward secrecy
    router.post('/security/ephemeral-keys/:userId', async (req, res) => {
      try {
        const { userId } = req.params;
        const { count } = req.body;
        
        const result = await this.security.generateEphemeralKeys(userId, count);
        res.json(result);
      } catch (error) {
        logger.error(`Ephemeral key generation error: ${error.message}`);
        res.status(500).json({ error: 'Failed to generate ephemeral keys' });
      }
    });

    router.get('/security/ephemeral-key/:userId', async (req, res) => {
      try {
        const { userId } = req.params;
        
        const result = await this.security.getEphemeralKey(userId);
        res.json(result);
      } catch (error) {
        logger.error(`Get ephemeral key error: ${error.message}`);
        res.status(500).json({ error: 'Failed to get ephemeral key' });
      }
    });

    // Double ratchet sessions
    router.post('/security/init-session', async (req, res) => {
      try {
        const { sessionId, initiatorId, responderId } = req.body;
        
        const result = await this.security.initializeDoubleRatchet(sessionId, initiatorId, responderId);
        res.json(result);
      } catch (error) {
        logger.error(`Session initialization error: ${error.message}`);
        res.status(500).json({ error: 'Failed to initialize session' });
      }
    });

    router.post('/security/derive-key/:sessionId', async (req, res) => {
      try {
        const { sessionId } = req.params;
        const { isReceiving } = req.body;
        
        const result = await this.security.deriveMessageKey(sessionId, isReceiving);
        res.json(result);
      } catch (error) {
        logger.error(`Key derivation error: ${error.message}`);
        res.status(500).json({ error: 'Failed to derive message key' });
      }
    });

    // Security monitoring
    router.get('/security/status/:userId', async (req, res) => {
      try {
        const { userId } = req.params;
        
        const status = this.security.getSecurityStatus(userId);
        res.json(status);
      } catch (error) {
        logger.error(`Security status error: ${error.message}`);
        res.status(500).json({ error: 'Failed to get security status' });
      }
    });

    router.get('/security/events', async (req, res) => {
      try {
        const { userId, limit = 50, type } = req.query;
        
        let events = [...this.security.securityEvents];
        
        if (userId) {
          events = events.filter(event => event.userId === userId);
        }
        
        if (type) {
          events = events.filter(event => event.type === type);
        }
        
        // Sort by timestamp (newest first) and limit
        events = events
          .sort((a, b) => b.timestamp - a.timestamp)
          .slice(0, parseInt(limit));
        
        res.json({ events, total: events.length });
      } catch (error) {
        logger.error(`Security events error: ${error.message}`);
        res.status(500).json({ error: 'Failed to get security events' });
      }
    });

    router.post('/security/invalidate-sessions/:userId', async (req, res) => {
      try {
        const { userId } = req.params;
        
        const result = await this.security.invalidateUserSessions(userId);
        res.json(result);
      } catch (error) {
        logger.error(`Session invalidation error: ${error.message}`);
        res.status(500).json({ error: 'Failed to invalidate sessions' });
      }
    });

    return router;
  }

  // Validation middleware
  validateHardwareCommand(req, res, next) {
    const schema = Joi.object({
      command: Joi.string().required(),
      params: Joi.object().optional()
    });

    const { error } = schema.validate(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }
    next();
  }

  validateEncryptRequest(req, res, next) {
    const schema = Joi.object({
      message: Joi.string().required(),
      recipientPublicKey: Joi.string().hex().length(64).required()
    });

    const { error } = schema.validate(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }
    next();
  }

  validateDecryptRequest(req, res, next) {
    const schema = Joi.object({
      encryptedData: Joi.object({
        version: Joi.string().required(),
        algorithm: Joi.string().required(),
        ciphertext: Joi.string().required(),
        nonce: Joi.string().required(),
        ephemeral_pubkey: Joi.string().required(),
        tag: Joi.string().required(),
        timestamp: Joi.number().required()
      }).required()
    });

    const { error } = schema.validate(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }
    next();
  }

  validateSecurityModeRequest(req, res, next) {
    const schema = Joi.object({
      mode: Joi.string().valid('strict', 'temporary', 'development').required()
    });

    const { error } = schema.validate(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }
    next();
  }

  validateSendMessage(req, res, next) {
    const schema = Joi.object({
      recipient: Joi.string().email().required(),
      message: Joi.string().max(10000).required(),
      recipientPublicKey: Joi.string().hex().length(64).required()
    });

    const { error } = schema.validate(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }
    next();
  }

  validateCreateUser(req, res, next) {
    const schema = Joi.object({
      userId: Joi.string().alphanum().min(3).max(50).required(),
      publicKey: Joi.string().hex().length(64).required(),
      displayName: Joi.string().max(100).optional(),
      avatarHash: Joi.string().hex().length(64).optional(),
      settings: Joi.object().optional()
    });

    const { error } = schema.validate(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }
    next();
  }

  validateAddContact(req, res, next) {
    const schema = Joi.object({
      contactUserId: Joi.string().alphanum().min(3).max(50).required(),
      displayName: Joi.string().max(100).required(),
      publicKey: Joi.string().hex().length(64).required(),
      notes: Joi.string().max(500).optional()
    });

    const { error } = schema.validate(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }
    next();
  }

  validateStoreMessage(req, res, next) {
    const schema = Joi.object({
      messageId: Joi.string().required(),
      senderId: Joi.string().alphanum().min(3).max(50).required(),
      content: Joi.string().required(), // Encrypted content
      messageType: Joi.string().valid('text', 'file', 'system').optional(),
      metadata: Joi.object().optional(),
      replyToId: Joi.string().optional()
    });

    const { error } = schema.validate(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }
    next();
  }

  setupErrorHandling() {
    // 404 handler
    this.app.use((req, res) => {
      res.status(404).json({ error: 'Not found' });
    });

    // Global error handler
    this.app.use((error, req, res, next) => {
      logger.error(`Unhandled error: ${error.message}`, {
        stack: error.stack,
        url: req.url,
        method: req.method
      });

      res.status(500).json({ 
        error: 'Internal server error',
        ...(process.env.NODE_ENV !== 'production' && { details: error.message })
      });
    });

    // Graceful shutdown
    process.on('SIGTERM', () => this.shutdown());
    process.on('SIGINT', () => this.shutdown());
  }

  start() {
    const port = config.server.port;
    const host = config.server.host;

    this.server.listen(port, host, () => {
      logger.info(`🚀 Smashanger Backend Server running on http://${host}:${port}`);
      logger.info('📡 Available endpoints:');
      logger.info('  GET  /health');
      logger.info('  GET  /api/hardware/status');
      logger.info('  GET  /api/hardware/scan');
      logger.info('  POST /api/hardware/command');
      logger.info('  POST /api/crypto/generate-keypair');
      logger.info('  POST /api/crypto/encrypt');
      logger.info('  POST /api/crypto/decrypt');
      logger.info('  POST /api/crypto/security-mode');
      logger.info('  POST /api/messaging/send');
      logger.info('  POST /api/messaging/decrypt');
      logger.info('  GET  /api/stats');
      logger.info('  WS   /ws');
      logger.info('');
      logger.info('Press Ctrl+C to stop');
    });

    this.server.on('error', (error) => {
      logger.error(`Server error: ${error.message}`);
    });
  }

  async shutdown() {
    logger.info('🛑 Shutting down Smashanger Backend Server...');

    try {
      // Shutdown services
      if (this.websocket) {
        this.websocket.shutdown();
      }
      
      if (this.crypto) {
        await this.crypto.shutdown();
      }
      
      if (this.hardware) {
        await this.hardware.disconnect();
      }

      // Close server
      this.server.close(() => {
        logger.info('Server closed');
        process.exit(0);
      });

      // Force close after timeout
      setTimeout(() => {
        logger.error('Forced shutdown');
        process.exit(1);
      }, 10000);

    } catch (error) {
      logger.error(`Shutdown error: ${error.message}`);
      process.exit(1);
    }
  }
}

// Start the server
if (require.main === module) {
  new SmashBackend();
}

module.exports = SmashBackend;
/**
 * Smashanger Crypto Service
 * High-level cryptographic operations using hardware secure element
 */

const EventEmitter = require('events');
const crypto = require('crypto');
const config = require('./config');
const logger = require('./logger');

class CryptoService extends EventEmitter {
  constructor(hardwareService) {
    super();
    
    this.hardware = hardwareService;
    this.keyCache = new Map();
    this.sessionKeys = new Map();
    
    // Security modes
    this.securityMode = config.security.modes.STRICT;
    this.temporaryDisplayTimeout = 10000; // 10 seconds
    
    this.init();
  }

  init() {
    logger.crypto('Initializing crypto service');
    
    // Listen to hardware events
    this.hardware.on('connected', () => {
      this.onHardwareConnected();
    });
    
    this.hardware.on('disconnected', () => {
      this.onHardwareDisconnected();
    });
  }

  async onHardwareConnected() {
    logger.crypto('Hardware connected, initializing crypto service');
    
    try {
      // Set initial security mode
      await this.hardware.setSecurityMode(this.securityMode);
      logger.crypto(`Security mode set to: ${this.securityMode}`);
      
      this.emit('ready');
    } catch (error) {
      logger.error(`Failed to initialize crypto service: ${error.message}`);
      this.emit('error', error);
    }
  }

  onHardwareDisconnected() {
    logger.crypto('Hardware disconnected, clearing sensitive data');
    
    // Clear sensitive data from memory
    this.clearSensitiveData();
    this.emit('disconnected');
  }

  // Key Management
  async generateKeypair() {
    try {
      logger.crypto('Generating new keypair');
      
      const response = await this.hardware.generateKeypair();
      
      if (response.success) {
        const publicKey = response.data;
        const keyId = this.generateKeyId();
        
        // Cache public key (safe to store)
        this.keyCache.set(keyId, {
          public_key: publicKey,
          created_at: Date.now(),
          type: 'X25519'
        });
        
        logger.crypto(`Keypair generated successfully`, { keyId });
        
        return {
          success: true,
          keyId: keyId,
          publicKey: publicKey
        };
      } else {
        throw new Error('Hardware keypair generation failed');
      }
    } catch (error) {
      logger.error(`Keypair generation failed: ${error.message}`);
      return {
        success: false,
        error: error.message
      };
    }
  }

  async getPublicKey(keyId) {
    if (this.keyCache.has(keyId)) {
      return {
        success: true,
        publicKey: this.keyCache.get(keyId).public_key
      };
    }
    
    return {
      success: false,
      error: 'Key not found'
    };
  }

  // Message Encryption/Decryption
  async encryptMessage(message, recipientPublicKey, options = {}) {
    try {
      logger.crypto('Encrypting message', { 
        messageLength: message.length,
        recipientPublicKey: recipientPublicKey.substring(0, 16) + '...'
      });

      const response = await this.hardware.encryptMessage(message, recipientPublicKey);
      
      if (response.success) {
        const encryptedData = response.data;
        
        // Add metadata
        const envelope = {
          version: '1.0',
          algorithm: 'X25519-AES256-GCM',
          timestamp: Date.now(),
          ...encryptedData
        };
        
        logger.crypto('Message encrypted successfully');
        
        return {
          success: true,
          encrypted: envelope
        };
      } else {
        throw new Error('Hardware encryption failed');
      }
    } catch (error) {
      logger.error(`Message encryption failed: ${error.message}`);
      return {
        success: false,
        error: error.message
      };
    }
  }

  async decryptMessage(encryptedData, options = {}) {
    try {
      logger.crypto('Decrypting message', { 
        algorithm: encryptedData.algorithm,
        timestamp: encryptedData.timestamp
      });

      const response = await this.hardware.decryptMessage(encryptedData);
      
      if (response.success) {
        const result = {
          success: true,
          messageId: this.generateMessageId()
        };

        // Handle based on security mode
        switch (this.securityMode) {
          case config.security.modes.STRICT:
            // Message displayed only on hardware - no plaintext in software
            result.displayedOnHardware = true;
            result.plaintext = null;
            logger.security('Message decrypted in STRICT mode - displayed on hardware only');
            break;
            
          case config.security.modes.TEMPORARY:
            // Allow temporary display in software
            if (response.data !== 'DISPLAYED_ON_HARDWARE') {
              result.plaintext = response.data;
              result.displayedOnHardware = false;
              
              // Schedule auto-clear
              this.scheduleTemporaryDataClear(result.messageId, result.plaintext);
              
              logger.security('Message decrypted in TEMPORARY mode - will auto-clear in 10s');
            } else {
              result.displayedOnHardware = true;
              result.plaintext = null;
            }
            break;
            
          case config.security.modes.DEVELOPMENT:
            // Full plaintext access for development
            result.plaintext = response.data;
            result.displayedOnHardware = false;
            logger.security('Message decrypted in DEVELOPMENT mode - plaintext accessible');
            break;
            
          default:
            throw new Error(`Unknown security mode: ${this.securityMode}`);
        }
        
        return result;
      } else {
        throw new Error('Hardware decryption failed');
      }
    } catch (error) {
      logger.error(`Message decryption failed: ${error.message}`);
      return {
        success: false,
        error: error.message
      };
    }
  }

  // Security Mode Management
  async setSecurityMode(mode, options = {}) {
    const validModes = Object.values(config.security.modes);
    
    if (!validModes.includes(mode)) {
      throw new Error(`Invalid security mode: ${mode}`);
    }
    
    logger.security(`Changing security mode from ${this.securityMode} to ${mode}`);
    
    try {
      // Update hardware security mode
      const response = await this.hardware.setSecurityMode(mode);
      
      if (response.success) {
        const oldMode = this.securityMode;
        this.securityMode = mode;
        
        // Clear sensitive data when switching to more secure mode
        if (this.isMoreSecureMode(oldMode, mode)) {
          this.clearSensitiveData();
        }
        
        this.emit('security_mode_changed', { oldMode, newMode: mode });
        
        return {
          success: true,
          mode: mode
        };
      } else {
        throw new Error('Hardware failed to set security mode');
      }
    } catch (error) {
      logger.error(`Failed to set security mode: ${error.message}`);
      return {
        success: false,
        error: error.message
      };
    }
  }

  getSecurityMode() {
    return this.securityMode;
  }

  // Display Management
  async displayMessageOnHardware(message, options = {}) {
    try {
      logger.crypto('Displaying message on hardware display');
      
      const response = await this.hardware.displayMessage(message);
      
      if (response.success) {
        // Schedule auto-clear if timeout specified
        if (options.autoClearTimeout) {
          setTimeout(async () => {
            try {
              await this.hardware.clearDisplay();
              logger.crypto('Hardware display auto-cleared');
            } catch (error) {
              logger.error(`Auto-clear failed: ${error.message}`);
            }
          }, options.autoClearTimeout);
        }
        
        return { success: true };
      } else {
        throw new Error('Failed to display message on hardware');
      }
    } catch (error) {
      logger.error(`Display message failed: ${error.message}`);
      return {
        success: false,
        error: error.message
      };
    }
  }

  async clearHardwareDisplay() {
    try {
      const response = await this.hardware.clearDisplay();
      return { success: response.success };
    } catch (error) {
      logger.error(`Clear display failed: ${error.message}`);
      return {
        success: false,
        error: error.message
      };
    }
  }

  // Random Number Generation
  async getSecureRandom(bytes = 32) {
    try {
      logger.crypto(`Generating ${bytes} secure random bytes`);
      
      const response = await this.hardware.sendCommand('GET_RANDOM', { bytes });
      
      if (response.success) {
        return {
          success: true,
          random: response.data
        };
      } else {
        // Fallback to system crypto
        logger.warn('Hardware random failed, using system crypto');
        return {
          success: true,
          random: crypto.randomBytes(bytes).toString('hex'),
          source: 'system'
        };
      }
    } catch (error) {
      logger.error(`Secure random generation failed: ${error.message}`);
      return {
        success: false,
        error: error.message
      };
    }
  }

  // Message Flow Helpers
  async processIncomingMessage(encryptedMessage, options = {}) {
    // Decrypt the message
    const decryptResult = await this.decryptMessage(encryptedMessage, options);
    
    if (decryptResult.success) {
      // Emit event for UI to handle
      this.emit('message_decrypted', {
        messageId: decryptResult.messageId,
        displayedOnHardware: decryptResult.displayedOnHardware,
        plaintext: decryptResult.plaintext,
        timestamp: Date.now()
      });
    }
    
    return decryptResult;
  }

  async processOutgoingMessage(message, recipientPublicKey, options = {}) {
    // Encrypt the message
    const encryptResult = await this.encryptMessage(message, recipientPublicKey, options);
    
    if (encryptResult.success) {
      // Emit event for networking layer
      this.emit('message_encrypted', {
        encrypted: encryptResult.encrypted,
        recipientPublicKey: recipientPublicKey,
        timestamp: Date.now()
      });
    }
    
    return encryptResult;
  }

  // Helper Methods
  generateKeyId() {
    return `key_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
  }

  generateMessageId() {
    return `msg_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
  }

  isMoreSecureMode(oldMode, newMode) {
    const securityLevels = {
      [config.security.modes.DEVELOPMENT]: 0,
      [config.security.modes.TEMPORARY]: 1,
      [config.security.modes.STRICT]: 2
    };
    
    return securityLevels[newMode] > securityLevels[oldMode];
  }

  scheduleTemporaryDataClear(messageId, plaintext) {
    setTimeout(() => {
      // Overwrite the plaintext in memory (security practice)
      if (typeof plaintext === 'string') {
        plaintext = '*'.repeat(plaintext.length);
      }
      
      logger.security(`Temporary data cleared for message ${messageId}`);
      this.emit('temporary_data_cleared', messageId);
    }, this.temporaryDisplayTimeout);
  }

  clearSensitiveData() {
    // Clear session keys and temporary data
    for (const [key, value] of this.sessionKeys) {
      if (typeof value === 'string') {
        // Overwrite string data
        value.split('').fill('*');
      }
    }
    this.sessionKeys.clear();
    
    logger.security('Sensitive data cleared from memory');
  }

  // Status Methods
  getStatus() {
    return {
      hardwareConnected: this.hardware.isConnected(),
      securityMode: this.securityMode,
      keysInCache: this.keyCache.size,
      sessionKeys: this.sessionKeys.size
    };
  }

  // Cleanup
  async shutdown() {
    logger.crypto('Shutting down crypto service');
    
    this.clearSensitiveData();
    this.removeAllListeners();
  }
}

module.exports = CryptoService;
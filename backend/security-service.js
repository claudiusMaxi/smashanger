/**
 * Security Service
 * Handles advanced security features including key rotation, forward secrecy,
 * and security event monitoring
 */

const crypto = require('crypto');
const { EventEmitter } = require('events');
const logger = require('./logger');

class SecurityService extends EventEmitter {
  constructor(database, cryptoService) {
    super();
    this.database = database;
    this.cryptoService = cryptoService;
    
    // Key rotation settings
    this.keyRotationInterval = 24 * 60 * 60 * 1000; // 24 hours
    this.maxKeyAge = 7 * 24 * 60 * 60 * 1000; // 7 days
    
    // Forward secrecy
    this.ephemeralKeys = new Map(); // userId -> ephemeral key pairs
    this.keyExchangeSessions = new Map(); // sessionId -> session data
    
    // Security monitoring
    this.securityEvents = [];
    this.maxEventHistory = 1000;
    this.suspiciousActivityThreshold = 10;
    
    // Rate limiting
    this.rateLimits = new Map(); // userId -> { count, resetTime }
    this.rateLimit = {
      keyRotation: { max: 5, window: 60 * 1000 }, // 5 per minute
      keyExchange: { max: 20, window: 60 * 1000 }, // 20 per minute
      decryption: { max: 100, window: 60 * 1000 }, // 100 per minute
    };
    
    this.init();
  }

  init() {
    // Start key rotation scheduler
    this.startKeyRotationScheduler();
    
    // Start security monitoring
    this.startSecurityMonitoring();
    
    // Clean up old ephemeral keys
    setInterval(() => this.cleanupEphemeralKeys(), 5 * 60 * 1000); // 5 minutes
    
    logger.info('Security service initialized');
  }

  // Key Rotation
  startKeyRotationScheduler() {
    setInterval(async () => {
      try {
        await this.performScheduledKeyRotation();
      } catch (error) {
        logger.error(`Scheduled key rotation failed: ${error.message}`);
        this.logSecurityEvent('key_rotation_failed', null, { error: error.message });
      }
    }, this.keyRotationInterval);
  }

  async performScheduledKeyRotation() {
    logger.info('Performing scheduled key rotation');
    
    try {
      // Get all users with old keys
      const users = await this.database.db.prepare(`
        SELECT DISTINCT user_id
        FROM key_storage
        WHERE key_type = 'identity' 
        AND is_active = 1
        AND created_at < ?
      `).all(Date.now() - this.maxKeyAge);

      let rotatedCount = 0;
      for (const user of users) {
        try {
          await this.rotateUserKeys(user.user_id, 'scheduled');
          rotatedCount++;
        } catch (error) {
          logger.error(`Failed to rotate keys for user ${user.user_id}: ${error.message}`);
        }
      }

      logger.info(`Scheduled key rotation completed: ${rotatedCount} users`);
      this.logSecurityEvent('scheduled_key_rotation', null, { rotatedCount });
      
      return { success: true, rotatedCount };
    } catch (error) {
      logger.error(`Scheduled key rotation error: ${error.message}`);
      throw error;
    }
  }

  async rotateUserKeys(userId, reason = 'manual') {
    if (!this.checkRateLimit(userId, 'keyRotation')) {
      throw new Error('Rate limit exceeded for key rotation');
    }

    logger.info(`Rotating keys for user ${userId} (reason: ${reason})`);

    try {
      // Generate new identity key pair
      const newKeypair = await this.cryptoService.generateKeypair();
      if (!newKeypair.success) {
        throw new Error(newKeypair.error);
      }

      // Deactivate old identity keys
      await this.database.db.prepare(`
        UPDATE key_storage 
        SET is_active = 0, 
            updated_at = strftime('%s', 'now')
        WHERE user_id = ? AND key_type = 'identity' AND is_active = 1
      `).run(userId);

      // Store new identity key
      await this.database.storeKey(
        userId,
        'identity',
        newKeypair.publicKey,
        newKeypair.privateKey, // Encrypted
        null // Identity keys don't expire
      );

      // Generate new ephemeral keys for forward secrecy
      await this.generateEphemeralKeys(userId, 5); // Generate 5 ephemeral keys

      this.logSecurityEvent('key_rotation', userId, { 
        reason,
        newPublicKey: newKeypair.publicKey 
      });

      this.emit('keyRotated', { userId, reason, publicKey: newKeypair.publicKey });

      return {
        success: true,
        publicKey: newKeypair.publicKey,
        ephemeralKeysGenerated: 5
      };
    } catch (error) {
      logger.error(`Key rotation failed for user ${userId}: ${error.message}`);
      this.logSecurityEvent('key_rotation_failed', userId, { 
        reason, 
        error: error.message 
      });
      throw error;
    }
  }

  async forceKeyRotation(userId, reason = 'security_breach') {
    logger.warn(`Forcing key rotation for user ${userId} (reason: ${reason})`);
    
    // Mark all user sessions as compromised
    await this.invalidateUserSessions(userId);
    
    // Rotate keys immediately
    const result = await this.rotateUserKeys(userId, reason);
    
    // Notify user about forced rotation
    this.emit('forcedKeyRotation', { userId, reason });
    
    return result;
  }

  // Forward Secrecy with Ephemeral Keys
  async generateEphemeralKeys(userId, count = 10) {
    logger.debug(`Generating ${count} ephemeral keys for user ${userId}`);

    try {
      const keys = [];
      for (let i = 0; i < count; i++) {
        const keypair = await this.cryptoService.generateKeypair();
        if (!keypair.success) {
          throw new Error(keypair.error);
        }

        const expiresAt = Date.now() + (7 * 24 * 60 * 60 * 1000); // 7 days
        
        await this.database.storeKey(
          userId,
          'ephemeral',
          keypair.publicKey,
          keypair.privateKey,
          expiresAt
        );

        keys.push({
          publicKey: keypair.publicKey,
          expiresAt
        });
      }

      this.logSecurityEvent('ephemeral_keys_generated', userId, { count });
      
      return { success: true, keys };
    } catch (error) {
      logger.error(`Failed to generate ephemeral keys for user ${userId}: ${error.message}`);
      throw error;
    }
  }

  async getEphemeralKey(userId) {
    try {
      // Get an unused ephemeral key
      const key = await this.database.db.prepare(`
        SELECT * FROM key_storage
        WHERE user_id = ? AND key_type = 'ephemeral' 
        AND is_active = 1 AND expires_at > strftime('%s', 'now')
        LIMIT 1
      `).get(userId);

      if (!key) {
        // Generate new ephemeral keys if none available
        await this.generateEphemeralKeys(userId, 5);
        return this.getEphemeralKey(userId); // Recursive call
      }

      // Mark key as used (deactivate it)
      await this.database.db.prepare(`
        UPDATE key_storage SET is_active = 0 WHERE id = ?
      `).run(key.id);

      this.logSecurityEvent('ephemeral_key_used', userId, { 
        keyId: key.id,
        publicKey: key.public_key 
      });

      return {
        success: true,
        publicKey: key.public_key,
        privateKey: key.private_key
      };
    } catch (error) {
      logger.error(`Failed to get ephemeral key for user ${userId}: ${error.message}`);
      throw error;
    }
  }

  // Double Ratchet Algorithm for Forward Secrecy
  async initializeDoubleRatchet(sessionId, initiatorId, responderId) {
    if (!this.checkRateLimit(initiatorId, 'keyExchange')) {
      throw new Error('Rate limit exceeded for key exchange');
    }

    logger.debug(`Initializing Double Ratchet session ${sessionId}`);

    try {
      // Generate initial key pairs
      const rootKey = crypto.randomBytes(32);
      const chainKey = crypto.randomBytes(32);
      
      // Get ephemeral keys for both parties
      const initiatorEphemeral = await this.getEphemeralKey(initiatorId);
      const responderEphemeral = await this.getEphemeralKey(responderId);

      const session = {
        sessionId,
        initiatorId,
        responderId,
        rootKey: rootKey.toString('hex'),
        sendingChainKey: chainKey.toString('hex'),
        receivingChainKey: null,
        sendingChainN: 0,
        receivingChainN: 0,
        previousChainLength: 0,
        skippedKeys: new Map(),
        initiatorEphemeral: initiatorEphemeral.publicKey,
        responderEphemeral: responderEphemeral.publicKey,
        createdAt: Date.now(),
        lastUsed: Date.now()
      };

      this.keyExchangeSessions.set(sessionId, session);

      this.logSecurityEvent('double_ratchet_init', initiatorId, { 
        sessionId, 
        responderId 
      });

      return {
        success: true,
        sessionId,
        initiatorEphemeral: initiatorEphemeral.publicKey,
        responderEphemeral: responderEphemeral.publicKey
      };
    } catch (error) {
      logger.error(`Failed to initialize Double Ratchet: ${error.message}`);
      throw error;
    }
  }

  async deriveMessageKey(sessionId, isReceiving = false) {
    const session = this.keyExchangeSessions.get(sessionId);
    if (!session) {
      throw new Error('Session not found');
    }

    const chainKey = isReceiving ? session.receivingChainKey : session.sendingChainKey;
    if (!chainKey) {
      throw new Error('Chain key not available');
    }

    // HMAC-SHA256(chain_key, 0x01) -> message key
    const messageKey = crypto.createHmac('sha256', Buffer.from(chainKey, 'hex'))
      .update(Buffer.from([0x01]))
      .digest();

    // HMAC-SHA256(chain_key, 0x02) -> next chain key
    const nextChainKey = crypto.createHmac('sha256', Buffer.from(chainKey, 'hex'))
      .update(Buffer.from([0x02]))
      .digest();

    // Update session
    if (isReceiving) {
      session.receivingChainKey = nextChainKey.toString('hex');
      session.receivingChainN++;
    } else {
      session.sendingChainKey = nextChainKey.toString('hex');
      session.sendingChainN++;
    }

    session.lastUsed = Date.now();
    this.keyExchangeSessions.set(sessionId, session);

    return {
      messageKey: messageKey.toString('hex'),
      messageNumber: isReceiving ? session.receivingChainN - 1 : session.sendingChainN - 1
    };
  }

  // Security Monitoring
  startSecurityMonitoring() {
    // Monitor for suspicious patterns
    setInterval(() => {
      this.analyzeSecurityEvents();
    }, 5 * 60 * 1000); // Every 5 minutes

    // Clean up old events
    setInterval(() => {
      this.cleanupSecurityEvents();
    }, 60 * 60 * 1000); // Every hour
  }

  logSecurityEvent(type, userId, data = {}) {
    const event = {
      id: crypto.randomUUID(),
      type,
      userId,
      timestamp: Date.now(),
      data,
      ipAddress: data.ipAddress || 'unknown',
      userAgent: data.userAgent || 'unknown'
    };

    this.securityEvents.push(event);
    
    // Limit event history
    if (this.securityEvents.length > this.maxEventHistory) {
      this.securityEvents.splice(0, this.securityEvents.length - this.maxEventHistory);
    }

    // Emit event for real-time monitoring
    this.emit('securityEvent', event);

    logger.debug(`Security event logged: ${type} for user ${userId}`);

    // Check for suspicious activity
    this.checkSuspiciousActivity(userId, type);
  }

  checkSuspiciousActivity(userId, eventType) {
    if (!userId) return;

    const recentEvents = this.securityEvents.filter(event => 
      event.userId === userId && 
      event.timestamp > (Date.now() - 5 * 60 * 1000) // Last 5 minutes
    );

    const failedEvents = recentEvents.filter(event => 
      event.type.includes('failed') || event.type.includes('error')
    );

    if (failedEvents.length >= this.suspiciousActivityThreshold) {
      logger.warn(`Suspicious activity detected for user ${userId}: ${failedEvents.length} failed events`);
      
      this.logSecurityEvent('suspicious_activity_detected', userId, {
        failedEventCount: failedEvents.length,
        recentEventCount: recentEvents.length,
        events: failedEvents.slice(-5) // Last 5 failed events
      });

      this.emit('suspiciousActivity', {
        userId,
        failedEventCount: failedEvents.length,
        recommendation: 'consider_account_lockout'
      });
    }
  }

  analyzeSecurityEvents() {
    const recentEvents = this.securityEvents.filter(event => 
      event.timestamp > (Date.now() - 60 * 60 * 1000) // Last hour
    );

    const analysis = {
      totalEvents: recentEvents.length,
      eventsByType: {},
      eventsByUser: {},
      failedEvents: 0,
      suspiciousUsers: []
    };

    recentEvents.forEach(event => {
      // Count by type
      analysis.eventsByType[event.type] = (analysis.eventsByType[event.type] || 0) + 1;
      
      // Count by user
      if (event.userId) {
        analysis.eventsByUser[event.userId] = (analysis.eventsByUser[event.userId] || 0) + 1;
      }
      
      // Count failed events
      if (event.type.includes('failed') || event.type.includes('error')) {
        analysis.failedEvents++;
      }
    });

    // Identify users with high activity
    Object.keys(analysis.eventsByUser).forEach(userId => {
      if (analysis.eventsByUser[userId] > 50) { // More than 50 events per hour
        analysis.suspiciousUsers.push({
          userId,
          eventCount: analysis.eventsByUser[userId]
        });
      }
    });

    logger.debug('Security analysis completed', analysis);
    this.emit('securityAnalysis', analysis);
  }

  // Rate Limiting
  checkRateLimit(userId, operation) {
    const key = `${userId}:${operation}`;
    const now = Date.now();
    const limit = this.rateLimit[operation];

    if (!limit) return true; // No limit defined

    const userLimit = this.rateLimits.get(key);
    
    if (!userLimit || now > userLimit.resetTime) {
      // Reset or initialize
      this.rateLimits.set(key, {
        count: 1,
        resetTime: now + limit.window
      });
      return true;
    }

    if (userLimit.count >= limit.max) {
      this.logSecurityEvent('rate_limit_exceeded', userId, { operation });
      return false;
    }

    userLimit.count++;
    return true;
  }

  // Session Management
  async invalidateUserSessions(userId) {
    logger.info(`Invalidating all sessions for user ${userId}`);

    // Remove from active sessions
    const sessionsToRemove = [];
    this.keyExchangeSessions.forEach((session, sessionId) => {
      if (session.initiatorId === userId || session.responderId === userId) {
        sessionsToRemove.push(sessionId);
      }
    });

    sessionsToRemove.forEach(sessionId => {
      this.keyExchangeSessions.delete(sessionId);
    });

    // Clear ephemeral keys
    this.ephemeralKeys.delete(userId);

    this.logSecurityEvent('sessions_invalidated', userId, { 
      sessionCount: sessionsToRemove.length 
    });

    return { success: true, invalidatedSessions: sessionsToRemove.length };
  }

  // Cleanup
  cleanupEphemeralKeys() {
    const now = Date.now();
    let cleanedCount = 0;

    this.ephemeralKeys.forEach((keys, userId) => {
      const validKeys = keys.filter(key => key.expiresAt > now);
      if (validKeys.length !== keys.length) {
        this.ephemeralKeys.set(userId, validKeys);
        cleanedCount += keys.length - validKeys.length;
      }
    });

    // Also cleanup sessions
    let cleanedSessions = 0;
    const sessionTimeout = 24 * 60 * 60 * 1000; // 24 hours
    this.keyExchangeSessions.forEach((session, sessionId) => {
      if (now - session.lastUsed > sessionTimeout) {
        this.keyExchangeSessions.delete(sessionId);
        cleanedSessions++;
      }
    });

    if (cleanedCount > 0 || cleanedSessions > 0) {
      logger.debug(`Cleaned up ${cleanedCount} expired ephemeral keys and ${cleanedSessions} old sessions`);
    }
  }

  cleanupSecurityEvents() {
    const cutoff = Date.now() - (24 * 60 * 60 * 1000); // 24 hours
    const originalLength = this.securityEvents.length;
    
    this.securityEvents = this.securityEvents.filter(event => event.timestamp > cutoff);
    
    const cleanedCount = originalLength - this.securityEvents.length;
    if (cleanedCount > 0) {
      logger.debug(`Cleaned up ${cleanedCount} old security events`);
    }
  }

  // API Methods
  getSecurityStatus(userId) {
    const userEvents = this.securityEvents.filter(event => 
      event.userId === userId && 
      event.timestamp > (Date.now() - 24 * 60 * 60 * 1000)
    );

    const failedEvents = userEvents.filter(event => 
      event.type.includes('failed') || event.type.includes('error')
    );

    return {
      lastKeyRotation: this.getLastKeyRotation(userId),
      activeEphemeralKeys: this.ephemeralKeys.get(userId)?.length || 0,
      activeSessions: this.getActiveSessionCount(userId),
      recentEvents: userEvents.length,
      failedEvents: failedEvents.length,
      securityScore: this.calculateSecurityScore(userId)
    };
  }

  async getLastKeyRotation(userId) {
    try {
      const result = await this.database.db.prepare(`
        SELECT created_at FROM key_storage
        WHERE user_id = ? AND key_type = 'identity' AND is_active = 1
        ORDER BY created_at DESC LIMIT 1
      `).get(userId);
      
      return result ? result.created_at : null;
    } catch (error) {
      logger.error(`Failed to get last key rotation for user ${userId}: ${error.message}`);
      return null;
    }
  }

  getActiveSessionCount(userId) {
    let count = 0;
    this.keyExchangeSessions.forEach(session => {
      if (session.initiatorId === userId || session.responderId === userId) {
        count++;
      }
    });
    return count;
  }

  calculateSecurityScore(userId) {
    let score = 100; // Start with perfect score

    const lastRotation = this.getLastKeyRotation(userId);
    if (lastRotation) {
      const daysSinceRotation = (Date.now() - lastRotation) / (24 * 60 * 60 * 1000);
      if (daysSinceRotation > 7) score -= 20; // Old keys
      if (daysSinceRotation > 30) score -= 30; // Very old keys
    } else {
      score -= 50; // No key rotation info
    }

    const recentFailures = this.securityEvents.filter(event => 
      event.userId === userId && 
      event.timestamp > (Date.now() - 24 * 60 * 60 * 1000) &&
      (event.type.includes('failed') || event.type.includes('error'))
    ).length;

    score -= Math.min(recentFailures * 5, 30); // Deduct for failures

    const ephemeralKeyCount = this.ephemeralKeys.get(userId)?.length || 0;
    if (ephemeralKeyCount < 3) score -= 10; // Insufficient forward secrecy

    return Math.max(score, 0);
  }

  // Shutdown
  async shutdown() {
    logger.info('Shutting down security service...');
    
    // Clear all timers and intervals would be handled by the process exit
    // Clear sensitive data from memory
    this.ephemeralKeys.clear();
    this.keyExchangeSessions.clear();
    this.rateLimits.clear();
    this.securityEvents.length = 0;
    
    this.removeAllListeners();
    
    logger.info('Security service shutdown complete');
  }
}

module.exports = SecurityService;
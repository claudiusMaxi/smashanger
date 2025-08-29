/**
 * Smashanger Database Service
 * SQLCipher encrypted database for secure message and contact storage
 */

const Database = require('better-sqlite3');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const logger = require('./logger');

class DatabaseService {
  constructor(options = {}) {
    this.dbPath = options.dbPath || path.join(__dirname, 'data', 'smashanger.db');
    this.password = options.password || process.env.DATABASE_PASSWORD || this.generatePassword();
    this.db = null;
    this.isInitialized = false;
    
    // Ensure data directory exists
    const dataDir = path.dirname(this.dbPath);
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    
    this.init();
  }

  generatePassword() {
    // Generate a secure random password for the database
    return crypto.randomBytes(32).toString('hex');
  }

  init() {
    try {
      // Initialize SQLCipher database
      this.db = new Database(this.dbPath);
      
      // Set SQLCipher password
      this.db.exec(`PRAGMA key = '${this.password}'`);
      
      // Enable foreign keys and other security settings
      this.db.exec('PRAGMA foreign_keys = ON');
      this.db.exec('PRAGMA journal_mode = WAL');
      this.db.exec('PRAGMA synchronous = FULL');
      this.db.exec('PRAGMA temp_store = MEMORY');
      this.db.exec('PRAGMA mmap_size = 134217728'); // 128MB
      
      // Create tables
      this.createTables();
      
      // Prepare statements
      this.prepareStatements();
      
      this.isInitialized = true;
      logger.info(`Database initialized at ${this.dbPath}`);
      
    } catch (error) {
      logger.error(`Database initialization failed: ${error.message}`);
      throw error;
    }
  }

  createTables() {
    // Users table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        public_key TEXT NOT NULL UNIQUE,
        display_name TEXT,
        avatar_hash TEXT,
        created_at INTEGER DEFAULT (strftime('%s', 'now')),
        last_seen INTEGER DEFAULT (strftime('%s', 'now')),
        presence TEXT DEFAULT 'offline',
        settings TEXT DEFAULT '{}'
      )
    `);

    // Contacts table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS contacts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        contact_user_id TEXT NOT NULL,
        display_name TEXT,
        public_key TEXT NOT NULL,
        added_at INTEGER DEFAULT (strftime('%s', 'now')),
        is_blocked BOOLEAN DEFAULT 0,
        notes TEXT,
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
        FOREIGN KEY (contact_user_id) REFERENCES users (id) ON DELETE CASCADE,
        UNIQUE(user_id, contact_user_id)
      )
    `);

    // Conversations table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL DEFAULT 'direct', -- 'direct' or 'group'
        name TEXT,
        created_by TEXT NOT NULL,
        created_at INTEGER DEFAULT (strftime('%s', 'now')),
        updated_at INTEGER DEFAULT (strftime('%s', 'now')),
        is_archived BOOLEAN DEFAULT 0,
        settings TEXT DEFAULT '{}',
        FOREIGN KEY (created_by) REFERENCES users (id)
      )
    `);

    // Conversation participants table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS conversation_participants (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        conversation_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        joined_at INTEGER DEFAULT (strftime('%s', 'now')),
        left_at INTEGER,
        role TEXT DEFAULT 'member', -- 'admin', 'member'
        FOREIGN KEY (conversation_id) REFERENCES conversations (id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
        UNIQUE(conversation_id, user_id)
      )
    `);

    // Messages table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        sender_id TEXT NOT NULL,
        message_type TEXT NOT NULL DEFAULT 'text', -- 'text', 'file', 'system'
        content TEXT NOT NULL, -- Encrypted content
        metadata TEXT DEFAULT '{}', -- JSON metadata
        created_at INTEGER DEFAULT (strftime('%s', 'now')),
        edited_at INTEGER,
        deleted_at INTEGER,
        reply_to_id TEXT,
        delivery_status TEXT DEFAULT 'pending', -- 'pending', 'delivered', 'read', 'failed'
        FOREIGN KEY (conversation_id) REFERENCES conversations (id) ON DELETE CASCADE,
        FOREIGN KEY (sender_id) REFERENCES users (id),
        FOREIGN KEY (reply_to_id) REFERENCES messages (id)
      )
    `);

    // Message delivery table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS message_deliveries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        message_id TEXT NOT NULL,
        recipient_id TEXT NOT NULL,
        delivered_at INTEGER,
        read_at INTEGER,
        status TEXT DEFAULT 'pending', -- 'pending', 'delivered', 'read', 'failed'
        FOREIGN KEY (message_id) REFERENCES messages (id) ON DELETE CASCADE,
        FOREIGN KEY (recipient_id) REFERENCES users (id) ON DELETE CASCADE,
        UNIQUE(message_id, recipient_id)
      )
    `);

    // Key storage table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS key_storage (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        key_type TEXT NOT NULL, -- 'identity', 'ephemeral', 'session'
        public_key TEXT NOT NULL,
        private_key TEXT, -- Encrypted private key (only for own keys)
        created_at INTEGER DEFAULT (strftime('%s', 'now')),
        expires_at INTEGER,
        is_active BOOLEAN DEFAULT 1,
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      )
    `);

    // Device sessions table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS device_sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        device_info TEXT NOT NULL, -- JSON device information
        public_key TEXT NOT NULL,
        last_activity INTEGER DEFAULT (strftime('%s', 'now')),
        created_at INTEGER DEFAULT (strftime('%s', 'now')),
        is_active BOOLEAN DEFAULT 1,
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      )
    `);

    // Create indexes for performance
    this.createIndexes();
  }

  createIndexes() {
    const indexes = [
      'CREATE INDEX IF NOT EXISTS idx_users_public_key ON users (public_key)',
      'CREATE INDEX IF NOT EXISTS idx_contacts_user_id ON contacts (user_id)',
      'CREATE INDEX IF NOT EXISTS idx_contacts_contact_user_id ON contacts (contact_user_id)',
      'CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages (conversation_id)',
      'CREATE INDEX IF NOT EXISTS idx_messages_sender_id ON messages (sender_id)',
      'CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages (created_at)',
      'CREATE INDEX IF NOT EXISTS idx_message_deliveries_message_id ON message_deliveries (message_id)',
      'CREATE INDEX IF NOT EXISTS idx_message_deliveries_recipient_id ON message_deliveries (recipient_id)',
      'CREATE INDEX IF NOT EXISTS idx_conversation_participants_conversation_id ON conversation_participants (conversation_id)',
      'CREATE INDEX IF NOT EXISTS idx_conversation_participants_user_id ON conversation_participants (user_id)',
      'CREATE INDEX IF NOT EXISTS idx_key_storage_user_id ON key_storage (user_id)',
      'CREATE INDEX IF NOT EXISTS idx_device_sessions_user_id ON device_sessions (user_id)'
    ];

    indexes.forEach(indexQuery => {
      this.db.exec(indexQuery);
    });
  }

  prepareStatements() {
    // User statements
    this.statements = {
      // User operations
      insertUser: this.db.prepare(`
        INSERT INTO users (id, public_key, display_name, avatar_hash, settings)
        VALUES (?, ?, ?, ?, ?)
      `),
      
      getUserById: this.db.prepare(`
        SELECT * FROM users WHERE id = ?
      `),
      
      getUserByPublicKey: this.db.prepare(`
        SELECT * FROM users WHERE public_key = ?
      `),
      
      updateUserPresence: this.db.prepare(`
        UPDATE users SET presence = ?, last_seen = strftime('%s', 'now') WHERE id = ?
      `),
      
      // Contact operations
      insertContact: this.db.prepare(`
        INSERT INTO contacts (user_id, contact_user_id, display_name, public_key, notes)
        VALUES (?, ?, ?, ?, ?)
      `),
      
      getContacts: this.db.prepare(`
        SELECT c.*, u.display_name as user_display_name, u.presence, u.last_seen
        FROM contacts c
        JOIN users u ON c.contact_user_id = u.id
        WHERE c.user_id = ? AND c.is_blocked = 0
        ORDER BY u.display_name
      `),
      
      deleteContact: this.db.prepare(`
        DELETE FROM contacts WHERE user_id = ? AND contact_user_id = ?
      `),
      
      // Conversation operations
      insertConversation: this.db.prepare(`
        INSERT INTO conversations (id, type, name, created_by, settings)
        VALUES (?, ?, ?, ?, ?)
      `),
      
      getConversation: this.db.prepare(`
        SELECT * FROM conversations WHERE id = ?
      `),
      
      getUserConversations: this.db.prepare(`
        SELECT DISTINCT c.*, 
               COUNT(m.id) as message_count,
               MAX(m.created_at) as last_message_at
        FROM conversations c
        JOIN conversation_participants cp ON c.id = cp.conversation_id
        LEFT JOIN messages m ON c.id = m.conversation_id AND m.deleted_at IS NULL
        WHERE cp.user_id = ? AND cp.left_at IS NULL AND c.is_archived = 0
        GROUP BY c.id
        ORDER BY last_message_at DESC NULLS LAST
      `),
      
      // Message operations
      insertMessage: this.db.prepare(`
        INSERT INTO messages (id, conversation_id, sender_id, message_type, content, metadata, reply_to_id)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `),
      
      getMessage: this.db.prepare(`
        SELECT m.*, u.display_name as sender_name
        FROM messages m
        JOIN users u ON m.sender_id = u.id
        WHERE m.id = ?
      `),
      
      getConversationMessages: this.db.prepare(`
        SELECT m.*, u.display_name as sender_name
        FROM messages m
        JOIN users u ON m.sender_id = u.id
        WHERE m.conversation_id = ? AND m.deleted_at IS NULL
        ORDER BY m.created_at ASC
        LIMIT ? OFFSET ?
      `),
      
      updateMessageDeliveryStatus: this.db.prepare(`
        UPDATE messages SET delivery_status = ? WHERE id = ?
      `),
      
      // Message delivery operations
      insertMessageDelivery: this.db.prepare(`
        INSERT INTO message_deliveries (message_id, recipient_id, status)
        VALUES (?, ?, ?)
      `),
      
      updateMessageDelivery: this.db.prepare(`
        UPDATE message_deliveries 
        SET status = ?, delivered_at = CASE WHEN ? = 'delivered' THEN strftime('%s', 'now') ELSE delivered_at END,
            read_at = CASE WHEN ? = 'read' THEN strftime('%s', 'now') ELSE read_at END
        WHERE message_id = ? AND recipient_id = ?
      `),
      
      // Key storage operations
      insertKey: this.db.prepare(`
        INSERT INTO key_storage (user_id, key_type, public_key, private_key, expires_at)
        VALUES (?, ?, ?, ?, ?)
      `),
      
      getUserKeys: this.db.prepare(`
        SELECT * FROM key_storage 
        WHERE user_id = ? AND is_active = 1 
        ORDER BY created_at DESC
      `),
      
      deactivateKey: this.db.prepare(`
        UPDATE key_storage SET is_active = 0 WHERE id = ?
      `)
    };
  }

  // User operations
  async createUser(userId, publicKey, displayName = null, avatarHash = null, settings = {}) {
    try {
      this.statements.insertUser.run(
        userId, 
        publicKey, 
        displayName, 
        avatarHash, 
        JSON.stringify(settings)
      );
      
      logger.info(`User created: ${userId}`);
      return { success: true, userId };
    } catch (error) {
      logger.error(`Failed to create user: ${error.message}`);
      return { success: false, error: error.message };
    }
  }

  async getUser(userId) {
    try {
      const user = this.statements.getUserById.get(userId);
      if (user && user.settings) {
        user.settings = JSON.parse(user.settings);
      }
      return user;
    } catch (error) {
      logger.error(`Failed to get user: ${error.message}`);
      return null;
    }
  }

  async getUserByPublicKey(publicKey) {
    try {
      const user = this.statements.getUserByPublicKey.get(publicKey);
      if (user && user.settings) {
        user.settings = JSON.parse(user.settings);
      }
      return user;
    } catch (error) {
      logger.error(`Failed to get user by public key: ${error.message}`);
      return null;
    }
  }

  async updateUserPresence(userId, presence) {
    try {
      this.statements.updateUserPresence.run(presence, userId);
      return { success: true };
    } catch (error) {
      logger.error(`Failed to update user presence: ${error.message}`);
      return { success: false, error: error.message };
    }
  }

  // Contact operations
  async addContact(userId, contactUserId, displayName, publicKey, notes = '') {
    try {
      this.statements.insertContact.run(userId, contactUserId, displayName, publicKey, notes);
      logger.info(`Contact added: ${contactUserId} for user ${userId}`);
      return { success: true };
    } catch (error) {
      if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
        return { success: false, error: 'Contact already exists' };
      }
      logger.error(`Failed to add contact: ${error.message}`);
      return { success: false, error: error.message };
    }
  }

  async getContacts(userId) {
    try {
      const contacts = this.statements.getContacts.all(userId);
      return contacts;
    } catch (error) {
      logger.error(`Failed to get contacts: ${error.message}`);
      return [];
    }
  }

  async removeContact(userId, contactUserId) {
    try {
      const result = this.statements.deleteContact.run(userId, contactUserId);
      return { success: result.changes > 0 };
    } catch (error) {
      logger.error(`Failed to remove contact: ${error.message}`);
      return { success: false, error: error.message };
    }
  }

  // Message operations
  async storeMessage(messageId, conversationId, senderId, content, messageType = 'text', metadata = {}, replyToId = null) {
    try {
      this.statements.insertMessage.run(
        messageId,
        conversationId,
        senderId,
        messageType,
        content, // Should be encrypted
        JSON.stringify(metadata),
        replyToId
      );
      
      logger.info(`Message stored: ${messageId}`);
      return { success: true, messageId };
    } catch (error) {
      logger.error(`Failed to store message: ${error.message}`);
      return { success: false, error: error.message };
    }
  }

  async getMessage(messageId) {
    try {
      const message = this.statements.getMessage.get(messageId);
      if (message && message.metadata) {
        message.metadata = JSON.parse(message.metadata);
      }
      return message;
    } catch (error) {
      logger.error(`Failed to get message: ${error.message}`);
      return null;
    }
  }

  async getConversationMessages(conversationId, limit = 50, offset = 0) {
    try {
      const messages = this.statements.getConversationMessages.all(conversationId, limit, offset);
      return messages.map(message => {
        if (message.metadata) {
          message.metadata = JSON.parse(message.metadata);
        }
        return message;
      });
    } catch (error) {
      logger.error(`Failed to get conversation messages: ${error.message}`);
      return [];
    }
  }

  async createConversation(conversationId, type, name, createdBy, participants, settings = {}) {
    const transaction = this.db.transaction(() => {
      // Create conversation
      this.statements.insertConversation.run(
        conversationId,
        type,
        name,
        createdBy,
        JSON.stringify(settings)
      );

      // Add participants
      const insertParticipant = this.db.prepare(`
        INSERT INTO conversation_participants (conversation_id, user_id, role)
        VALUES (?, ?, ?)
      `);

      participants.forEach(participant => {
        insertParticipant.run(
          conversationId,
          participant.userId,
          participant.role || 'member'
        );
      });
    });

    try {
      transaction();
      logger.info(`Conversation created: ${conversationId}`);
      return { success: true, conversationId };
    } catch (error) {
      logger.error(`Failed to create conversation: ${error.message}`);
      return { success: false, error: error.message };
    }
  }

  // Key management
  async storeKey(userId, keyType, publicKey, privateKey = null, expiresAt = null) {
    try {
      this.statements.insertKey.run(userId, keyType, publicKey, privateKey, expiresAt);
      return { success: true };
    } catch (error) {
      logger.error(`Failed to store key: ${error.message}`);
      return { success: false, error: error.message };
    }
  }

  async getUserKeys(userId) {
    try {
      return this.statements.getUserKeys.all(userId);
    } catch (error) {
      logger.error(`Failed to get user keys: ${error.message}`);
      return [];
    }
  }

  // Statistics and maintenance
  getStats() {
    try {
      const stats = {
        users: this.db.prepare('SELECT COUNT(*) as count FROM users').get().count,
        contacts: this.db.prepare('SELECT COUNT(*) as count FROM contacts WHERE is_blocked = 0').get().count,
        conversations: this.db.prepare('SELECT COUNT(*) as count FROM conversations WHERE is_archived = 0').get().count,
        messages: this.db.prepare('SELECT COUNT(*) as count FROM messages WHERE deleted_at IS NULL').get().count,
        dbSize: fs.statSync(this.dbPath).size,
        isEncrypted: true
      };
      return stats;
    } catch (error) {
      logger.error(`Failed to get database stats: ${error.message}`);
      return null;
    }
  }

  async cleanup() {
    try {
      // Clean up old ephemeral keys
      const expiredKeys = this.db.prepare(`
        UPDATE key_storage SET is_active = 0 
        WHERE expires_at < strftime('%s', 'now') AND is_active = 1
      `).run();

      // Clean up old delivery records (older than 30 days)
      const oldDeliveries = this.db.prepare(`
        DELETE FROM message_deliveries 
        WHERE delivered_at < strftime('%s', 'now', '-30 days')
      `).run();

      logger.debug(`Cleanup: ${expiredKeys.changes} expired keys, ${oldDeliveries.changes} old deliveries`);
    } catch (error) {
      logger.error(`Database cleanup failed: ${error.message}`);
    }
  }

  // Backup and restore
  async backup(backupPath) {
    try {
      this.db.backup(backupPath);
      logger.info(`Database backed up to ${backupPath}`);
      return { success: true };
    } catch (error) {
      logger.error(`Database backup failed: ${error.message}`);
      return { success: false, error: error.message };
    }
  }

  // Close database
  close() {
    if (this.db) {
      this.db.close();
      this.isInitialized = false;
      logger.info('Database connection closed');
    }
  }

  // Health check
  healthCheck() {
    try {
      const result = this.db.prepare('SELECT 1 as test').get();
      return { healthy: result.test === 1 };
    } catch (error) {
      logger.error(`Database health check failed: ${error.message}`);
      return { healthy: false, error: error.message };
    }
  }
}

module.exports = DatabaseService;
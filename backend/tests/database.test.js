/**
 * Database Service Unit Tests
 */

const DatabaseService = require('../database');
const path = require('path');
const fs = require('fs');

describe('DatabaseService', () => {
  let db;
  const testDbPath = path.join(__dirname, 'test.db');

  beforeEach(() => {
    // Clean up test database
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
    
    db = new DatabaseService({
      dbPath: testDbPath,
      password: 'test-password-123'
    });
  });

  afterEach(() => {
    if (db) {
      db.close();
    }
    
    // Clean up test database
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
  });

  describe('User Management', () => {
    test('should create a new user', async () => {
      const result = await db.createUser(
        'testuser123',
        'a'.repeat(64),
        'Test User',
        'b'.repeat(64),
        { theme: 'dark' }
      );

      expect(result.success).toBe(true);
      expect(result.userId).toBe('testuser123');
    });

    test('should retrieve an existing user', async () => {
      await db.createUser(
        'testuser123',
        'a'.repeat(64),
        'Test User',
        'b'.repeat(64),
        { theme: 'dark' }
      );

      const user = await db.getUser('testuser123');
      expect(user).toBeDefined();
      expect(user.id).toBe('testuser123');
      expect(user.display_name).toBe('Test User');
      expect(user.settings.theme).toBe('dark');
    });

    test('should return null for non-existent user', async () => {
      const user = await db.getUser('nonexistent');
      expect(user).toBeNull();
    });

    test('should update user presence', async () => {
      await db.createUser('testuser123', 'a'.repeat(64), 'Test User');
      const result = await db.updateUserPresence('testuser123', 'away');
      
      expect(result.success).toBe(true);
      
      const user = await db.getUser('testuser123');
      expect(user.presence).toBe('away');
    });
  });

  describe('Contact Management', () => {
    beforeEach(async () => {
      // Create test users
      await db.createUser('user1', 'a'.repeat(64), 'User One');
      await db.createUser('user2', 'b'.repeat(64), 'User Two');
    });

    test('should add a contact', async () => {
      const result = await db.addContact(
        'user1',
        'user2',
        'My Friend',
        'b'.repeat(64),
        'Met at conference'
      );

      expect(result.success).toBe(true);
    });

    test('should retrieve contacts', async () => {
      await db.addContact('user1', 'user2', 'My Friend', 'b'.repeat(64));
      
      const contacts = await db.getContacts('user1');
      expect(contacts).toHaveLength(1);
      expect(contacts[0].display_name).toBe('My Friend');
      expect(contacts[0].contact_user_id).toBe('user2');
    });

    test('should not allow duplicate contacts', async () => {
      await db.addContact('user1', 'user2', 'My Friend', 'b'.repeat(64));
      const result = await db.addContact('user1', 'user2', 'Another Name', 'b'.repeat(64));
      
      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact already exists');
    });

    test('should remove a contact', async () => {
      await db.addContact('user1', 'user2', 'My Friend', 'b'.repeat(64));
      const result = await db.removeContact('user1', 'user2');
      
      expect(result.success).toBe(true);
      
      const contacts = await db.getContacts('user1');
      expect(contacts).toHaveLength(0);
    });
  });

  describe('Message Storage', () => {
    beforeEach(async () => {
      await db.createUser('user1', 'a'.repeat(64), 'User One');
      await db.createUser('user2', 'b'.repeat(64), 'User Two');
      
      await db.createConversation(
        'conv123',
        'direct',
        null,
        'user1',
        [{ userId: 'user1' }, { userId: 'user2' }]
      );
    });

    test('should store a message', async () => {
      const result = await db.storeMessage(
        'msg123',
        'conv123',
        'user1',
        'encrypted-content-here',
        'text',
        { timestamp: Date.now() }
      );

      expect(result.success).toBe(true);
      expect(result.messageId).toBe('msg123');
    });

    test('should retrieve conversation messages', async () => {
      await db.storeMessage('msg1', 'conv123', 'user1', 'content1');
      await db.storeMessage('msg2', 'conv123', 'user2', 'content2');
      
      const messages = await db.getConversationMessages('conv123', 50, 0);
      expect(messages).toHaveLength(2);
      expect(messages[0].id).toBe('msg1');
      expect(messages[1].id).toBe('msg2');
    });

    test('should retrieve specific message', async () => {
      await db.storeMessage('msg123', 'conv123', 'user1', 'test-content');
      
      const message = await db.getMessage('msg123');
      expect(message).toBeDefined();
      expect(message.id).toBe('msg123');
      expect(message.sender_name).toBe('User One');
    });

    test('should handle pagination', async () => {
      // Store multiple messages
      for (let i = 0; i < 10; i++) {
        await db.storeMessage(`msg${i}`, 'conv123', 'user1', `content${i}`);
      }
      
      const page1 = await db.getConversationMessages('conv123', 5, 0);
      const page2 = await db.getConversationMessages('conv123', 5, 5);
      
      expect(page1).toHaveLength(5);
      expect(page2).toHaveLength(5);
      expect(page1[0].id).toBe('msg0');
      expect(page2[0].id).toBe('msg5');
    });
  });

  describe('Key Management', () => {
    beforeEach(async () => {
      await db.createUser('user1', 'a'.repeat(64), 'User One');
    });

    test('should store a key', async () => {
      const result = await db.storeKey(
        'user1',
        'identity',
        'public-key-data',
        'encrypted-private-key-data',
        Date.now() + 86400000 // 24 hours
      );

      expect(result.success).toBe(true);
    });

    test('should retrieve user keys', async () => {
      await db.storeKey('user1', 'identity', 'pub1', 'priv1');
      await db.storeKey('user1', 'ephemeral', 'pub2', 'priv2');
      
      const keys = await db.getUserKeys('user1');
      expect(keys).toHaveLength(2);
      expect(keys.some(k => k.key_type === 'identity')).toBe(true);
      expect(keys.some(k => k.key_type === 'ephemeral')).toBe(true);
    });
  });

  describe('Database Health and Stats', () => {
    test('should perform health check', () => {
      const health = db.healthCheck();
      expect(health.healthy).toBe(true);
    });

    test('should return statistics', async () => {
      await db.createUser('user1', 'a'.repeat(64), 'User One');
      await db.createUser('user2', 'b'.repeat(64), 'User Two');
      
      const stats = db.getStats();
      expect(stats).toBeDefined();
      expect(stats.users).toBe(2);
      expect(stats.isEncrypted).toBe(true);
      expect(typeof stats.dbSize).toBe('number');
    });

    test('should handle cleanup', async () => {
      // This is more of a smoke test since cleanup runs in background
      await expect(db.cleanup()).resolves.not.toThrow();
    });
  });

  describe('Error Handling', () => {
    test('should handle invalid user creation', async () => {
      // Try to create user with duplicate ID
      await db.createUser('user1', 'a'.repeat(64), 'User One');
      const result = await db.createUser('user1', 'b'.repeat(64), 'User Two');
      
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    test('should handle database errors gracefully', () => {
      // Close the database to trigger errors
      db.close();
      
      expect(() => db.getStats()).not.toThrow();
    });
  });

  describe('Conversation Management', () => {
    beforeEach(async () => {
      await db.createUser('user1', 'a'.repeat(64), 'User One');
      await db.createUser('user2', 'b'.repeat(64), 'User Two');
      await db.createUser('user3', 'c'.repeat(64), 'User Three');
    });

    test('should create a conversation', async () => {
      const result = await db.createConversation(
        'conv123',
        'direct',
        'Test Conversation',
        'user1',
        [
          { userId: 'user1', role: 'admin' },
          { userId: 'user2', role: 'member' }
        ],
        { notifications: true }
      );

      expect(result.success).toBe(true);
      expect(result.conversationId).toBe('conv123');
    });

    test('should retrieve conversation', async () => {
      await db.createConversation(
        'conv123',
        'direct',
        'Test Conversation',
        'user1',
        [{ userId: 'user1' }, { userId: 'user2' }]
      );

      const conversation = await db.getConversation('conv123');
      expect(conversation).toBeDefined();
      expect(conversation.id).toBe('conv123');
      expect(conversation.type).toBe('direct');
    });
  });
});
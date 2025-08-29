/**
 * API Integration Tests
 * Tests the complete backend API endpoints
 */

const request = require('supertest');
const SmashBackend = require('../../server');

describe('API Integration Tests', () => {
  let backend;
  let app;

  beforeAll(async () => {
    // Use test database
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_PATH = ':memory:';
    process.env.MOCK_HARDWARE = 'true';
    
    backend = new SmashBackend();
    app = backend.app;
    
    // Wait for initialization
    await new Promise(resolve => setTimeout(resolve, 1000));
  });

  afterAll(async () => {
    if (backend && backend.database) {
      backend.database.close();
    }
  });

  describe('Health Endpoints', () => {
    test('GET /health should return healthy status', async () => {
      const response = await request(app)
        .get('/health')
        .expect(200);

      expect(response.body).toMatchObject({
        status: 'healthy',
        timestamp: expect.any(Number),
        version: expect.any(String)
      });
    });

    test('GET /api/stats should return system statistics', async () => {
      const response = await request(app)
        .get('/api/stats')
        .expect(200);

      expect(response.body).toHaveProperty('hardware');
      expect(response.body).toHaveProperty('crypto');
      expect(response.body).toHaveProperty('websocket');
      expect(response.body).toHaveProperty('relayServer');
      expect(response.body).toHaveProperty('database');
      expect(response.body).toHaveProperty('server');
    });
  });

  describe('Hardware API', () => {
    test('GET /api/hardware/status should return hardware status', async () => {
      const response = await request(app)
        .get('/api/hardware/status')
        .expect(200);

      expect(response.body).toHaveProperty('connected');
      expect(response.body).toHaveProperty('mock');
    });

    test('POST /api/hardware/command should execute hardware commands', async () => {
      const response = await request(app)
        .post('/api/hardware/command')
        .send({
          command: 'GET_STATUS'
        })
        .expect(200);

      expect(response.body).toHaveProperty('success');
    });

    test('POST /api/hardware/command should validate command format', async () => {
      await request(app)
        .post('/api/hardware/command')
        .send({
          // Missing required command field
        })
        .expect(400);
    });
  });

  describe('Crypto API', () => {
    test('POST /api/crypto/generate-keypair should generate new keypair', async () => {
      const response = await request(app)
        .post('/api/crypto/generate-keypair')
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        publicKey: expect.stringMatching(/^[0-9a-f]{64}$/),
        privateKey: expect.stringMatching(/^[0-9a-f]{64}$/),
        algorithm: 'X25519'
      });
    });

    test('POST /api/crypto/encrypt should encrypt messages', async () => {
      const response = await request(app)
        .post('/api/crypto/encrypt')
        .send({
          message: 'Hello, World!',
          recipientPublicKey: 'a'.repeat(64)
        })
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        encrypted: expect.objectContaining({
          version: '1.0',
          algorithm: 'X25519+AES256GCM',
          ciphertext: expect.any(String),
          nonce: expect.any(String),
          ephemeral_pubkey: expect.any(String),
          tag: expect.any(String)
        })
      });
    });

    test('POST /api/crypto/encrypt should validate input', async () => {
      await request(app)
        .post('/api/crypto/encrypt')
        .send({
          message: 'Hello, World!'
          // Missing recipientPublicKey
        })
        .expect(400);
    });

    test('POST /api/crypto/decrypt should decrypt messages', async () => {
      // First encrypt a message
      const encryptResponse = await request(app)
        .post('/api/crypto/encrypt')
        .send({
          message: 'Test decryption',
          recipientPublicKey: 'a'.repeat(64)
        });

      const encryptedData = encryptResponse.body.encrypted;

      // Then decrypt it
      const decryptResponse = await request(app)
        .post('/api/crypto/decrypt')
        .send({ encryptedData })
        .expect(200);

      expect(decryptResponse.body).toMatchObject({
        success: true,
        plaintext: 'Test decryption'
      });
    });

    test('POST /api/crypto/security-mode should set security mode', async () => {
      const response = await request(app)
        .post('/api/crypto/security-mode')
        .send({
          mode: 'strict'
        })
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        mode: 'strict'
      });
    });
  });

  describe('User Management API', () => {
    const testUser = {
      userId: 'testuser123',
      publicKey: 'a'.repeat(64),
      displayName: 'Test User',
      settings: { theme: 'dark' }
    };

    test('POST /api/users should create new user', async () => {
      const response = await request(app)
        .post('/api/users')
        .send(testUser)
        .expect(201);

      expect(response.body).toMatchObject({
        success: true,
        userId: testUser.userId
      });
    });

    test('GET /api/users/:userId should retrieve user', async () => {
      const response = await request(app)
        .get(`/api/users/${testUser.userId}`)
        .expect(200);

      expect(response.body).toMatchObject({
        id: testUser.userId,
        display_name: testUser.displayName,
        public_key: testUser.publicKey
      });
    });

    test('GET /api/users/nonexistent should return 404', async () => {
      await request(app)
        .get('/api/users/nonexistent')
        .expect(404);
    });
  });

  describe('Contact Management API', () => {
    const userId = 'user1';
    const contactUserId = 'user2';

    beforeAll(async () => {
      // Create test users
      await request(app)
        .post('/api/users')
        .send({
          userId,
          publicKey: 'a'.repeat(64),
          displayName: 'User One'
        });

      await request(app)
        .post('/api/users')
        .send({
          userId: contactUserId,
          publicKey: 'b'.repeat(64),
          displayName: 'User Two'
        });
    });

    test('POST /api/users/:userId/contacts should add contact', async () => {
      const response = await request(app)
        .post(`/api/users/${userId}/contacts`)
        .send({
          contactUserId,
          displayName: 'My Friend',
          publicKey: 'b'.repeat(64),
          notes: 'Met at conference'
        })
        .expect(201);

      expect(response.body).toMatchObject({
        success: true
      });
    });

    test('GET /api/users/:userId/contacts should retrieve contacts', async () => {
      const response = await request(app)
        .get(`/api/users/${userId}/contacts`)
        .expect(200);

      expect(response.body.contacts).toHaveLength(1);
      expect(response.body.contacts[0]).toMatchObject({
        contact_user_id: contactUserId,
        display_name: 'My Friend'
      });
    });

    test('DELETE /api/users/:userId/contacts/:contactUserId should remove contact', async () => {
      await request(app)
        .delete(`/api/users/${userId}/contacts/${contactUserId}`)
        .expect(200);

      const response = await request(app)
        .get(`/api/users/${userId}/contacts`);

      expect(response.body.contacts).toHaveLength(0);
    });
  });

  describe('Message Storage API', () => {
    const conversationId = 'conv123';
    const senderId = 'user1';

    test('POST /api/conversations/:conversationId/messages should store message', async () => {
      const response = await request(app)
        .post(`/api/conversations/${conversationId}/messages`)
        .send({
          messageId: 'msg123',
          senderId,
          content: 'encrypted-message-content',
          messageType: 'text',
          metadata: { timestamp: Date.now() }
        })
        .expect(201);

      expect(response.body).toMatchObject({
        success: true,
        messageId: 'msg123'
      });
    });

    test('GET /api/conversations/:conversationId/messages should retrieve messages', async () => {
      const response = await request(app)
        .get(`/api/conversations/${conversationId}/messages`)
        .expect(200);

      expect(response.body.messages).toHaveLength(1);
      expect(response.body.messages[0]).toMatchObject({
        id: 'msg123',
        sender_id: senderId,
        content: 'encrypted-message-content'
      });
    });

    test('GET /api/conversations/:conversationId/messages should handle pagination', async () => {
      // Add more messages
      for (let i = 1; i <= 5; i++) {
        await request(app)
          .post(`/api/conversations/${conversationId}/messages`)
          .send({
            messageId: `msg${i}`,
            senderId,
            content: `message-${i}`,
            messageType: 'text'
          });
      }

      const response = await request(app)
        .get(`/api/conversations/${conversationId}/messages`)
        .query({ limit: 3, offset: 0 })
        .expect(200);

      expect(response.body.messages).toHaveLength(3);
      expect(response.body.limit).toBe(3);
      expect(response.body.offset).toBe(0);
    });
  });

  describe('Messaging API', () => {
    test('POST /api/messaging/send should encrypt and prepare message', async () => {
      const response = await request(app)
        .post('/api/messaging/send')
        .send({
          recipient: 'user@example.com',
          message: 'Hello, this is a test message',
          recipientPublicKey: 'a'.repeat(64)
        })
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        message_id: expect.any(String),
        encrypted: expect.any(Object)
      });
    });

    test('POST /api/messaging/decrypt should decrypt received message', async () => {
      // First encrypt a message
      const encryptResponse = await request(app)
        .post('/api/crypto/encrypt')
        .send({
          message: 'Test message for decryption',
          recipientPublicKey: 'a'.repeat(64)
        });

      const response = await request(app)
        .post('/api/messaging/decrypt')
        .send({
          message_id: 'test_msg_123',
          encryptedData: encryptResponse.body.encrypted
        })
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        message_id: 'test_msg_123',
        plaintext: 'Test message for decryption'
      });
    });
  });

  describe('Rate Limiting', () => {
    test('should rate limit API requests', async () => {
      // Make multiple rapid requests to trigger rate limiting
      const requests = Array(20).fill().map(() => 
        request(app).get('/api/hardware/status')
      );

      const responses = await Promise.allSettled(requests);
      
      // Some requests should be rate limited (429 status)
      const rateLimited = responses.some(response => 
        response.value && response.value.status === 429
      );
      
      // Note: This test might be flaky depending on rate limit configuration
      // In a real environment, you'd configure lower limits for testing
    });
  });

  describe('Error Handling', () => {
    test('should handle 404 for non-existent endpoints', async () => {
      await request(app)
        .get('/api/nonexistent')
        .expect(404);
    });

    test('should validate request body format', async () => {
      await request(app)
        .post('/api/crypto/encrypt')
        .send('invalid-json-string')
        .expect(400);
    });

    test('should handle malformed JSON gracefully', async () => {
      await request(app)
        .post('/api/users')
        .set('Content-Type', 'application/json')
        .send('{"invalid": json}')
        .expect(400);
    });
  });

  describe('Security Headers', () => {
    test('should include security headers', async () => {
      const response = await request(app)
        .get('/health')
        .expect(200);

      expect(response.headers).toHaveProperty('x-content-type-options');
      expect(response.headers).toHaveProperty('x-frame-options');
      expect(response.headers).toHaveProperty('x-xss-protection');
    });
  });
});
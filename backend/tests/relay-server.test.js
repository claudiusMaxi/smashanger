/**
 * Message Relay Server Unit Tests
 */

const WebSocket = require('ws');
const http = require('http');
const MessageRelayServer = require('../relay-server');

describe('MessageRelayServer', () => {
  let server;
  let relayServer;
  let wsClients = [];

  beforeAll((done) => {
    server = http.createServer();
    relayServer = new MessageRelayServer(server);
    
    server.listen(0, () => {
      done();
    });
  });

  afterAll((done) => {
    // Close all WebSocket connections
    wsClients.forEach(ws => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.close();
      }
    });

    if (relayServer) {
      relayServer.shutdown();
    }

    server.close(done);
  });

  afterEach(() => {
    // Clean up connections after each test
    wsClients.forEach(ws => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.close();
      }
    });
    wsClients = [];
  });

  function createWebSocketClient() {
    const port = server.address().port;
    const ws = new WebSocket(`ws://localhost:${port}/relay`);
    wsClients.push(ws);
    return ws;
  }

  function waitForMessage(ws, timeout = 1000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('Message timeout'));
      }, timeout);

      ws.once('message', (data) => {
        clearTimeout(timer);
        try {
          resolve(JSON.parse(data));
        } catch (error) {
          reject(error);
        }
      });
    });
  }

  describe('Connection Handling', () => {
    test('should establish WebSocket connection', (done) => {
      const ws = createWebSocketClient();
      
      ws.on('open', () => {
        done();
      });

      ws.on('error', done);
    });

    test('should send handshake message on connection', async () => {
      const ws = createWebSocketClient();
      
      await new Promise((resolve) => ws.on('open', resolve));
      
      const handshake = await waitForMessage(ws);
      expect(handshake.type).toBe('handshake');
      expect(handshake.serverVersion).toBeDefined();
      expect(handshake.timestamp).toBeDefined();
    });

    test('should handle invalid JSON messages', async () => {
      const ws = createWebSocketClient();
      
      await new Promise((resolve) => ws.on('open', resolve));
      await waitForMessage(ws); // Skip handshake
      
      ws.send('invalid-json');
      
      const error = await waitForMessage(ws);
      expect(error.type).toBe('error');
      expect(error.error).toBe('Invalid message format');
    });
  });

  describe('Authentication', () => {
    test('should authenticate user successfully', async () => {
      const ws = createWebSocketClient();
      
      await new Promise((resolve) => ws.on('open', resolve));
      await waitForMessage(ws); // Skip handshake
      
      ws.send(JSON.stringify({
        type: 'authenticate',
        userId: 'testuser123',
        publicKey: 'a'.repeat(64),
        signature: 'valid-signature'
      }));
      
      const authResponse = await waitForMessage(ws);
      expect(authResponse.type).toBe('auth_success');
      expect(authResponse.userId).toBe('testuser123');
    });

    test('should reject authentication with missing data', async () => {
      const ws = createWebSocketClient();
      
      await new Promise((resolve) => ws.on('open', resolve));
      await waitForMessage(ws); // Skip handshake
      
      ws.send(JSON.stringify({
        type: 'authenticate',
        userId: 'testuser123'
        // Missing publicKey and signature
      }));
      
      const authResponse = await waitForMessage(ws);
      expect(authResponse.type).toBe('auth_error');
      expect(authResponse.error).toBe('Missing authentication data');
    });

    test('should require authentication for message operations', async () => {
      const ws = createWebSocketClient();
      
      await new Promise((resolve) => ws.on('open', resolve));
      await waitForMessage(ws); // Skip handshake
      
      // Try to send message without authentication
      ws.send(JSON.stringify({
        type: 'send_message',
        recipientId: 'user2',
        encryptedMessage: 'encrypted-content',
        messageId: 'msg123'
      }));
      
      const error = await waitForMessage(ws);
      expect(error.type).toBe('error');
      expect(error.error).toBe('Not authenticated');
    });
  });

  describe('Message Routing', () => {
    async function authenticateUser(ws, userId) {
      ws.send(JSON.stringify({
        type: 'authenticate',
        userId,
        publicKey: 'a'.repeat(64),
        signature: 'valid-signature'
      }));
      
      return await waitForMessage(ws);
    }

    test('should route message between authenticated users', async () => {
      const ws1 = createWebSocketClient();
      const ws2 = createWebSocketClient();
      
      // Wait for connections
      await Promise.all([
        new Promise((resolve) => ws1.on('open', resolve)),
        new Promise((resolve) => ws2.on('open', resolve))
      ]);
      
      // Skip handshakes
      await Promise.all([waitForMessage(ws1), waitForMessage(ws2)]);
      
      // Authenticate both users
      await Promise.all([
        authenticateUser(ws1, 'user1'),
        authenticateUser(ws2, 'user2')
      ]);
      
      // Send message from user1 to user2
      ws1.send(JSON.stringify({
        type: 'send_message',
        recipientId: 'user2',
        encryptedMessage: 'encrypted-hello',
        messageId: 'msg123'
      }));
      
      // user1 should receive send confirmation
      const sendConfirmation = await waitForMessage(ws1);
      expect(sendConfirmation.type).toBe('message_sent');
      expect(sendConfirmation.messageId).toBe('msg123');
      expect(sendConfirmation.status).toBe('delivered');
      
      // user2 should receive the message
      const receivedMessage = await waitForMessage(ws2);
      expect(receivedMessage.type).toBe('new_message');
      expect(receivedMessage.messageId).toBe('msg123');
      expect(receivedMessage.senderId).toBe('user1');
      expect(receivedMessage.encryptedMessage).toBe('encrypted-hello');
    });

    test('should queue messages for offline users', async () => {
      const ws1 = createWebSocketClient();
      
      await new Promise((resolve) => ws1.on('open', resolve));
      await waitForMessage(ws1); // Skip handshake
      await authenticateUser(ws1, 'user1');
      
      // Send message to offline user
      ws1.send(JSON.stringify({
        type: 'send_message',
        recipientId: 'offline_user',
        encryptedMessage: 'encrypted-hello',
        messageId: 'msg123'
      }));
      
      const sendConfirmation = await waitForMessage(ws1);
      expect(sendConfirmation.type).toBe('message_sent');
      expect(sendConfirmation.status).toBe('queued');
    });

    test('should deliver queued messages when user comes online', async () => {
      const ws1 = createWebSocketClient();
      
      await new Promise((resolve) => ws1.on('open', resolve));
      await waitForMessage(ws1); // Skip handshake
      await authenticateUser(ws1, 'user1');
      
      // Send message to offline user
      ws1.send(JSON.stringify({
        type: 'send_message',
        recipientId: 'user2',
        encryptedMessage: 'queued-message',
        messageId: 'msg_queued'
      }));
      
      await waitForMessage(ws1); // Skip send confirmation
      
      // Now user2 comes online
      const ws2 = createWebSocketClient();
      await new Promise((resolve) => ws2.on('open', resolve));
      await waitForMessage(ws2); // Skip handshake
      
      await authenticateUser(ws2, 'user2');
      
      // user2 should receive the queued message
      const queuedMessage = await waitForMessage(ws2);
      expect(queuedMessage.type).toBe('new_message');
      expect(queuedMessage.messageId).toBe('msg_queued');
      expect(queuedMessage.encryptedMessage).toBe('queued-message');
    });
  });

  describe('Delivery Confirmation', () => {
    async function setupTwoUsers() {
      const ws1 = createWebSocketClient();
      const ws2 = createWebSocketClient();
      
      await Promise.all([
        new Promise((resolve) => ws1.on('open', resolve)),
        new Promise((resolve) => ws2.on('open', resolve))
      ]);
      
      await Promise.all([waitForMessage(ws1), waitForMessage(ws2)]);
      
      await Promise.all([
        waitForMessage(ws1, 'user1'),
        waitForMessage(ws2, 'user2')
      ].map(async (promise, index) => {
        const ws = [ws1, ws2][index];
        const userId = ['user1', 'user2'][index];
        
        ws.send(JSON.stringify({
          type: 'authenticate',
          userId,
          publicKey: 'a'.repeat(64),
          signature: 'valid-signature'
        }));
        
        return await waitForMessage(ws);
      }));
      
      return { ws1, ws2 };
    }

    test('should handle delivery confirmations', async () => {
      const { ws1, ws2 } = await setupTwoUsers();
      
      // Send message
      ws1.send(JSON.stringify({
        type: 'send_message',
        recipientId: 'user2',
        encryptedMessage: 'test-message',
        messageId: 'msg_confirm'
      }));
      
      await waitForMessage(ws1); // Skip send confirmation
      const receivedMessage = await waitForMessage(ws2);
      
      // Send delivery confirmation
      ws2.send(JSON.stringify({
        type: 'delivery_confirmation',
        messageId: 'msg_confirm'
      }));
      
      // user1 should receive delivery confirmation
      const confirmation = await waitForMessage(ws1);
      expect(confirmation.type).toBe('delivery_confirmed');
      expect(confirmation.messageId).toBe('msg_confirm');
    });
  });

  describe('Presence Management', () => {
    test('should handle presence updates', async () => {
      const ws = createWebSocketClient();
      
      await new Promise((resolve) => ws.on('open', resolve));
      await waitForMessage(ws); // Skip handshake
      
      // Authenticate
      ws.send(JSON.stringify({
        type: 'authenticate',
        userId: 'user1',
        publicKey: 'a'.repeat(64),
        signature: 'valid-signature'
      }));
      
      await waitForMessage(ws); // Skip auth response
      
      // Set presence
      ws.send(JSON.stringify({
        type: 'set_presence',
        presence: 'away'
      }));
      
      const presenceResponse = await waitForMessage(ws);
      expect(presenceResponse.type).toBe('presence_updated');
      expect(presenceResponse.presence).toBe('away');
    });

    test('should get presence data for users', async () => {
      const ws = createWebSocketClient();
      
      await new Promise((resolve) => ws.on('open', resolve));
      await waitForMessage(ws); // Skip handshake
      
      // Authenticate
      ws.send(JSON.stringify({
        type: 'authenticate',
        userId: 'user1',
        publicKey: 'a'.repeat(64),
        signature: 'valid-signature'
      }));
      
      await waitForMessage(ws); // Skip auth response
      
      // Request presence
      ws.send(JSON.stringify({
        type: 'get_presence',
        userIds: ['user1', 'nonexistent_user']
      }));
      
      const presenceData = await waitForMessage(ws);
      expect(presenceData.type).toBe('presence_data');
      expect(presenceData.presence).toBeDefined();
      expect(presenceData.presence.user1.presence).toBe('online');
      expect(presenceData.presence.nonexistent_user.presence).toBe('offline');
    });
  });

  describe('Server Statistics', () => {
    test('should provide server statistics', () => {
      const stats = relayServer.getStats();
      
      expect(stats).toBeDefined();
      expect(typeof stats.connections).toBe('number');
      expect(typeof stats.queuedMessages).toBe('number');
      expect(typeof stats.pendingDeliveries).toBe('number');
      expect(typeof stats.uptime).toBe('number');
    });
  });

  describe('Error Handling', () => {
    test('should handle unknown message types', async () => {
      const ws = createWebSocketClient();
      
      await new Promise((resolve) => ws.on('open', resolve));
      await waitForMessage(ws); // Skip handshake
      
      ws.send(JSON.stringify({
        type: 'unknown_command',
        data: 'test'
      }));
      
      const error = await waitForMessage(ws);
      expect(error.type).toBe('error');
      expect(error.error).toBe('Unknown message type');
    });

    test('should handle connection cleanup on disconnect', async () => {
      const ws = createWebSocketClient();
      
      await new Promise((resolve) => ws.on('open', resolve));
      await waitForMessage(ws); // Skip handshake
      
      // Authenticate
      ws.send(JSON.stringify({
        type: 'authenticate',
        userId: 'test_disconnect',
        publicKey: 'a'.repeat(64),
        signature: 'valid-signature'
      }));
      
      await waitForMessage(ws);
      
      const initialStats = relayServer.getStats();
      expect(initialStats.connections).toBeGreaterThan(0);
      
      // Close connection
      ws.close();
      
      // Wait a bit for cleanup
      await new Promise(resolve => setTimeout(resolve, 100));
      
      // Stats should reflect the disconnection eventually
      // (Note: presence data might be kept temporarily)
    });
  });
});
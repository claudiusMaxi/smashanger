/**
 * Crypto Service Unit Tests
 */

const CryptoService = require('../crypto-service');

// Mock hardware service
const mockHardwareService = {
  isConnected: jest.fn(() => false),
  sendCommand: jest.fn(),
  getDeviceStatus: jest.fn(() => ({ connected: false, mock: true }))
};

describe('CryptoService', () => {
  let cryptoService;

  beforeEach(() => {
    jest.clearAllMocks();
    cryptoService = new CryptoService(mockHardwareService);
  });

  describe('Initialization', () => {
    test('should initialize with mock mode when hardware is not connected', () => {
      expect(cryptoService.mockMode).toBe(true);
      const status = cryptoService.getStatus();
      expect(status.mockMode).toBe(true);
      expect(status.securityMode).toBe('development');
    });

    test('should use hardware when connected', () => {
      mockHardwareService.isConnected.mockReturnValue(true);
      const cryptoService2 = new CryptoService(mockHardwareService);
      
      expect(cryptoService2.mockMode).toBe(false);
    });
  });

  describe('Key Generation', () => {
    test('should generate keypair in mock mode', async () => {
      const result = await cryptoService.generateKeypair();
      
      expect(result.success).toBe(true);
      expect(result.publicKey).toMatch(/^[0-9a-f]{64}$/);
      expect(result.privateKey).toMatch(/^[0-9a-f]{64}$/);
      expect(result.algorithm).toBe('X25519');
    });

    test('should call hardware for key generation when connected', async () => {
      mockHardwareService.isConnected.mockReturnValue(true);
      mockHardwareService.sendCommand.mockResolvedValue({
        success: true,
        public_key: 'a'.repeat(64),
        private_key: 'b'.repeat(64)
      });

      cryptoService.mockMode = false;
      
      const result = await cryptoService.generateKeypair();
      
      expect(mockHardwareService.sendCommand).toHaveBeenCalledWith('GEN_KEY', { algorithm: 'X25519' });
      expect(result.success).toBe(true);
      expect(result.publicKey).toBe('a'.repeat(64));
    });

    test('should handle hardware key generation failure', async () => {
      mockHardwareService.isConnected.mockReturnValue(true);
      mockHardwareService.sendCommand.mockRejectedValue(new Error('Hardware error'));

      cryptoService.mockMode = false;
      
      const result = await cryptoService.generateKeypair();
      
      expect(result.success).toBe(false);
      expect(result.error).toBe('Hardware error');
    });
  });

  describe('Message Encryption', () => {
    const testMessage = 'Hello, World! This is a test message.';
    const testPublicKey = 'a'.repeat(64);

    test('should encrypt message in mock mode', async () => {
      const result = await cryptoService.encryptMessage(testMessage, testPublicKey);
      
      expect(result.success).toBe(true);
      expect(result.encrypted).toBeDefined();
      expect(result.encrypted.version).toBe('1.0');
      expect(result.encrypted.algorithm).toBe('X25519+AES256GCM');
      expect(result.encrypted.ciphertext).toMatch(/^[0-9a-f]+$/);
      expect(result.encrypted.nonce).toMatch(/^[0-9a-f]{24}$/);
      expect(result.encrypted.ephemeral_pubkey).toMatch(/^[0-9a-f]{64}$/);
      expect(result.encrypted.tag).toMatch(/^[0-9a-f]{32}$/);
    });

    test('should handle empty message', async () => {
      const result = await cryptoService.encryptMessage('', testPublicKey);
      
      expect(result.success).toBe(false);
      expect(result.error).toBe('Message cannot be empty');
    });

    test('should handle invalid public key', async () => {
      const result = await cryptoService.encryptMessage(testMessage, 'invalid-key');
      
      expect(result.success).toBe(false);
      expect(result.error).toBe('Invalid public key format');
    });

    test('should enforce message size limits', async () => {
      const largeMessage = 'x'.repeat(100001); // Exceed 100KB limit
      const result = await cryptoService.encryptMessage(largeMessage, testPublicKey);
      
      expect(result.success).toBe(false);
      expect(result.error).toBe('Message too large (max 100KB)');
    });
  });

  describe('Message Decryption', () => {
    let encryptedMessage;

    beforeEach(async () => {
      const testMessage = 'Test decryption message';
      const testPublicKey = 'a'.repeat(64);
      
      const result = await cryptoService.encryptMessage(testMessage, testPublicKey);
      encryptedMessage = result.encrypted;
    });

    test('should decrypt message in mock mode', async () => {
      const result = await cryptoService.decryptMessage(encryptedMessage);
      
      expect(result.success).toBe(true);
      expect(result.plaintext).toBe('Test decryption message');
      expect(result.displayedOnHardware).toBe(false);
      expect(result.securityMode).toBe('development');
    });

    test('should handle invalid encrypted data', async () => {
      const invalidData = { version: '1.0', ciphertext: 'invalid' };
      const result = await cryptoService.decryptMessage(invalidData);
      
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    test('should handle missing required fields', async () => {
      const incompleteData = { version: '1.0' };
      const result = await cryptoService.decryptMessage(incompleteData);
      
      expect(result.success).toBe(false);
      expect(result.error).toBe('Missing required encryption fields');
    });
  });

  describe('Security Modes', () => {
    test('should set security mode to strict', async () => {
      const result = await cryptoService.setSecurityMode('strict');
      
      expect(result.success).toBe(true);
      expect(result.mode).toBe('strict');
      
      const status = cryptoService.getStatus();
      expect(status.securityMode).toBe('strict');
    });

    test('should set security mode to temporary', async () => {
      const result = await cryptoService.setSecurityMode('temporary');
      
      expect(result.success).toBe(true);
      expect(result.mode).toBe('temporary');
    });

    test('should reject invalid security mode', async () => {
      const result = await cryptoService.setSecurityMode('invalid');
      
      expect(result.success).toBe(false);
      expect(result.error).toBe('Invalid security mode');
    });

    test('should handle security mode behavior in strict mode', async () => {
      await cryptoService.setSecurityMode('strict');
      
      const testMessage = 'Strict mode test';
      const testPublicKey = 'a'.repeat(64);
      
      const encrypted = await cryptoService.encryptMessage(testMessage, testPublicKey);
      const decrypted = await cryptoService.decryptMessage(encrypted.encrypted, { mode: 'strict' });
      
      expect(decrypted.success).toBe(true);
      expect(decrypted.displayedOnHardware).toBe(true);
      expect(decrypted.plaintext).toBeUndefined(); // Should not return plaintext in strict mode
    });
  });

  describe('Memory Management', () => {
    test('should clear temporary data after timeout', (done) => {
      cryptoService.setSecurityMode('temporary');
      cryptoService.temporaryData.set('test-key', 'test-data');
      
      expect(cryptoService.temporaryData.has('test-key')).toBe(true);
      
      setTimeout(() => {
        expect(cryptoService.temporaryData.has('test-key')).toBe(false);
        done();
      }, 11000); // Default timeout is 10 seconds
    }, 12000);

    test('should clear all temporary data', () => {
      cryptoService.temporaryData.set('key1', 'data1');
      cryptoService.temporaryData.set('key2', 'data2');
      
      expect(cryptoService.temporaryData.size).toBe(2);
      
      cryptoService.clearTemporaryData();
      
      expect(cryptoService.temporaryData.size).toBe(0);
    });
  });

  describe('Error Handling', () => {
    test('should handle hardware communication errors', async () => {
      mockHardwareService.isConnected.mockReturnValue(true);
      mockHardwareService.sendCommand.mockRejectedValue(new Error('Hardware timeout'));
      
      cryptoService.mockMode = false;
      
      const result = await cryptoService.generateKeypair();
      
      expect(result.success).toBe(false);
      expect(result.error).toBe('Hardware timeout');
    });

    test('should fallback to mock mode on hardware failure', async () => {
      mockHardwareService.isConnected.mockReturnValue(false);
      
      const result = await cryptoService.encryptMessage('test', 'a'.repeat(64));
      
      expect(result.success).toBe(true);
      expect(result.encrypted).toBeDefined();
    });
  });

  describe('Statistics and Status', () => {
    test('should return comprehensive status', () => {
      const status = cryptoService.getStatus();
      
      expect(status).toMatchObject({
        mockMode: expect.any(Boolean),
        securityMode: expect.any(String),
        operationCount: expect.any(Number),
        lastOperation: expect.any(Number),
        temporaryDataCount: expect.any(Number)
      });
    });

    test('should track operation count', async () => {
      const initialStatus = cryptoService.getStatus();
      const initialCount = initialStatus.operationCount;
      
      await cryptoService.generateKeypair();
      await cryptoService.encryptMessage('test', 'a'.repeat(64));
      
      const finalStatus = cryptoService.getStatus();
      expect(finalStatus.operationCount).toBe(initialCount + 2);
      expect(finalStatus.lastOperation).toBeGreaterThan(initialStatus.lastOperation);
    });
  });

  describe('Integration with Hardware', () => {
    beforeEach(() => {
      mockHardwareService.isConnected.mockReturnValue(true);
      cryptoService.mockMode = false;
    });

    test('should format hardware commands correctly', async () => {
      mockHardwareService.sendCommand.mockResolvedValue({
        success: true,
        ciphertext: 'encrypted-data',
        nonce: 'random-nonce',
        tag: 'auth-tag'
      });

      await cryptoService.encryptMessage('test', 'a'.repeat(64));
      
      expect(mockHardwareService.sendCommand).toHaveBeenCalledWith('ENCRYPT', {
        message: 'test',
        recipient_pubkey: 'a'.repeat(64),
        algorithm: 'X25519+AES256GCM'
      });
    });

    test('should handle hardware response format', async () => {
      mockHardwareService.sendCommand.mockResolvedValue({
        success: true,
        plaintext: 'decrypted-message',
        displayed_on_hardware: true,
        security_mode: 'strict'
      });

      const encryptedData = {
        version: '1.0',
        algorithm: 'X25519+AES256GCM',
        ciphertext: 'test-ciphertext',
        nonce: 'test-nonce',
        ephemeral_pubkey: 'a'.repeat(64),
        tag: 'test-tag',
        timestamp: Date.now()
      };

      const result = await cryptoService.decryptMessage(encryptedData);
      
      expect(result.success).toBe(true);
      expect(result.plaintext).toBe('decrypted-message');
      expect(result.displayedOnHardware).toBe(true);
    });
  });
});
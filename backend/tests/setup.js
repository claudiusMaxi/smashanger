/**
 * Jest Test Setup
 * Global test configuration and utilities
 */

// Suppress console logs during testing unless explicitly needed
global.console = {
  ...console,
  log: jest.fn(),
  debug: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  error: console.error // Keep error for debugging
};

// Test environment setup
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'error';
process.env.MOCK_HARDWARE = 'true';

// Global test utilities
global.testUtils = {
  generateUserId: () => `test_user_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
  generatePublicKey: () => 'a'.repeat(64),
  generateMessageId: () => `msg_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
  generateConversationId: () => `conv_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
  
  wait: (ms) => new Promise(resolve => setTimeout(resolve, ms)),
  
  createTestUser: () => ({
    userId: global.testUtils.generateUserId(),
    publicKey: global.testUtils.generatePublicKey(),
    displayName: `Test User ${Math.floor(Math.random() * 1000)}`,
    settings: { theme: 'dark', notifications: true }
  })
};

// Increase timeout for integration tests
jest.setTimeout(30000);

// Clean up resources after each test
afterEach(async () => {
  // Clean up any test resources
  if (global.testCleanup) {
    await global.testCleanup();
    global.testCleanup = null;
  }
});
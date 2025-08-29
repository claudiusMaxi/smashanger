/**
 * Smashanger Hardware Communication Service
 * Handles USB CDC communication with the secure hardware device
 */

const { SerialPort } = require('serialport');
const { ReadlineParser } = require('@serialport/parser-readline');
const EventEmitter = require('events');
const { v4: uuidv4 } = require('uuid');
const config = require('./config');
const logger = require('./logger');

class HardwareService extends EventEmitter {
  constructor(options = {}) {
    super();
    
    this.config = { ...config.hardware, ...options };
    this.port = null;
    this.parser = null;
    this.connected = false;
    this.connecting = false;
    
    // Command management
    this.pendingCommands = new Map();
    this.commandQueue = [];
    this.processingCommand = false;
    
    // Connection management
    this.reconnectAttempts = 0;
    this.heartbeatInterval = null;
    this.lastHeartbeat = null;
    
    // Device info cache
    this.deviceInfo = null;
    this.capabilities = new Set();
    
    this.init();
  }

  async init() {
    logger.hardware('Initializing hardware service');
    
    // Start connection attempt
    await this.connect();
    
    // Setup heartbeat monitoring
    this.setupHeartbeat();
  }

  async connect() {
    if (this.connecting || this.connected) {
      return;
    }

    this.connecting = true;
    logger.hardware(`Attempting to connect to ${this.config.serialPort.path}`);

    try {
      // Check if mock hardware is enabled
      if (config.development.mockHardware) {
        logger.hardware('Using mock hardware for development');
        this.setupMockHardware();
        return;
      }

      this.port = new SerialPort({
        path: this.config.serialPort.path,
        baudRate: this.config.serialPort.baudRate,
        autoOpen: false
      });

      this.parser = this.port.pipe(new ReadlineParser({ 
        delimiter: this.config.serialPort.parser.delimiter 
      }));

      // Setup event handlers
      this.setupEventHandlers();

      // Open the port
      await new Promise((resolve, reject) => {
        this.port.open((err) => {
          if (err) reject(err);
          else resolve();
        });
      });

      logger.hardware('Hardware connection established');
      
    } catch (error) {
      logger.error(`Hardware connection failed: ${error.message}`);
      this.handleConnectionError(error);
    } finally {
      this.connecting = false;
    }
  }

  setupEventHandlers() {
    this.port.on('open', () => {
      this.connected = true;
      this.reconnectAttempts = 0;
      this.emit('connected');
      
      logger.hardware('Hardware port opened successfully');
      
      // Get device info
      this.getDeviceInfo();
    });

    this.port.on('close', () => {
      this.connected = false;
      this.emit('disconnected');
      
      logger.hardware('Hardware port closed');
      
      // Attempt reconnection
      this.scheduleReconnect();
    });

    this.port.on('error', (error) => {
      logger.error(`Hardware port error: ${error.message}`);
      this.emit('error', error);
    });

    this.parser.on('data', (data) => {
      this.handleResponse(data.trim());
    });
  }

  setupMockHardware() {
    this.connected = true;
    this.reconnectAttempts = 0;
    this.deviceInfo = {
      device_id: 'SHM-MOCK-001',
      firmware_version: '1.0.0-MOCK',
      hardware_version: '1.0.0',
      serial_number: 'MOCK000001',
      secure_element_status: 'OK'
    };
    
    this.emit('connected');
    logger.hardware('Mock hardware connected');
  }

  setupHeartbeat() {
    this.heartbeatInterval = setInterval(() => {
      if (this.connected) {
        this.sendHeartbeat();
      }
    }, this.config.reconnect.heartbeatInterval);
  }

  async sendHeartbeat() {
    try {
      const response = await this.sendCommand('GET_STATUS', null, 3000);
      this.lastHeartbeat = Date.now();
      
      if (!response.success) {
        logger.warn('Heartbeat failed, connection may be unstable');
      }
    } catch (error) {
      logger.warn(`Heartbeat error: ${error.message}`);
    }
  }

  handleConnectionError(error) {
    this.connected = false;
    this.emit('error', error);
    this.scheduleReconnect();
  }

  scheduleReconnect() {
    if (this.reconnectAttempts >= this.config.reconnect.maxRetries) {
      logger.error('Max reconnection attempts reached');
      this.emit('reconnect_failed');
      return;
    }

    this.reconnectAttempts++;
    const delay = this.config.reconnect.retryDelay * this.reconnectAttempts;
    
    logger.hardware(`Scheduling reconnection attempt ${this.reconnectAttempts} in ${delay}ms`);
    
    setTimeout(() => {
      this.connect();
    }, delay);
  }

  async sendCommand(command, params = null, timeout = null) {
    return new Promise((resolve, reject) => {
      if (!this.connected && !config.development.mockHardware) {
        reject(new Error('Hardware not connected'));
        return;
      }

      const commandId = uuidv4();
      const commandTimeout = timeout || this.config.timeout.command;

      const commandData = {
        id: commandId,
        command: command,
        params: params,
        timestamp: Date.now()
      };

      // Mock hardware responses
      if (config.development.mockHardware) {
        this.handleMockResponse(commandData, resolve, reject);
        return;
      }

      // Store pending command
      const timeoutId = setTimeout(() => {
        this.pendingCommands.delete(commandId);
        reject(new Error(`Command timeout: ${command}`));
      }, commandTimeout);

      this.pendingCommands.set(commandId, {
        resolve,
        reject,
        timeout: timeoutId,
        command: commandData
      });

      // Send command
      const jsonCommand = JSON.stringify(commandData) + '\n';
      
      logger.hardware(`Sending command: ${command}`, { commandId, params });
      
      this.port.write(jsonCommand, (error) => {
        if (error) {
          this.pendingCommands.delete(commandId);
          clearTimeout(timeoutId);
          reject(error);
        }
      });
    });
  }

  handleMockResponse(commandData, resolve, reject) {
    // Simulate processing delay
    setTimeout(() => {
      const { command, params } = commandData;
      
      switch (command) {
        case 'GET_INFO':
          resolve({
            success: true,
            data: this.deviceInfo
          });
          break;
          
        case 'GET_STATUS':
          resolve({
            success: true,
            data: {
              connected: true,
              firmware_version: this.deviceInfo.firmware_version,
              secure_element_status: 'OK',
              encryption_mode: 'STRICT',
              keys_generated: 1
            }
          });
          break;
          
        case 'GEN_KEY':
          const mockPublicKey = Buffer.from(Array(32).fill().map(() => Math.floor(Math.random() * 256)));
          resolve({
            success: true,
            data: mockPublicKey.toString('hex').toUpperCase()
          });
          break;
          
        case 'ENCRYPT':
          resolve({
            success: true,
            data: {
              ciphertext: Buffer.from('MOCK_ENCRYPTED_DATA').toString('base64'),
              nonce: Buffer.from(Array(12).fill().map(() => Math.floor(Math.random() * 256))).toString('base64'),
              ephemeral_pubkey: Buffer.from(Array(32).fill().map(() => Math.floor(Math.random() * 256))).toString('base64'),
              tag: Buffer.from(Array(16).fill().map(() => Math.floor(Math.random() * 256))).toString('base64')
            }
          });
          break;
          
        case 'DECRYPT':
          resolve({
            success: true,
            data: 'DISPLAYED_ON_HARDWARE'
          });
          break;
          
        default:
          reject(new Error(`Unknown command: ${command}`));
      }
    }, 50 + Math.random() * 100); // 50-150ms delay
  }

  handleResponse(data) {
    try {
      const response = JSON.parse(data);
      
      logger.hardware(`Received response`, { 
        id: response.id, 
        success: response.success 
      });

      if (response.id && this.pendingCommands.has(response.id)) {
        const pendingCommand = this.pendingCommands.get(response.id);
        this.pendingCommands.delete(response.id);
        clearTimeout(pendingCommand.timeout);

        if (response.success) {
          pendingCommand.resolve(response);
        } else {
          pendingCommand.reject(new Error(response.error || 'Command failed'));
        }
      } else {
        // Unsolicited response or notification
        this.emit('notification', response);
      }
    } catch (error) {
      logger.error(`Failed to parse hardware response: ${error.message}`, { data });
    }
  }

  async getDeviceInfo() {
    try {
      const response = await this.sendCommand('GET_INFO');
      if (response.success) {
        this.deviceInfo = response.data;
        this.emit('device_info', this.deviceInfo);
        logger.hardware('Device info updated', this.deviceInfo);
      }
    } catch (error) {
      logger.error(`Failed to get device info: ${error.message}`);
    }
  }

  // High-level command methods
  async generateKeypair() {
    logger.crypto('Generating keypair on hardware');
    return await this.sendCommand('GEN_KEY');
  }

  async encryptMessage(message, recipientPublicKey) {
    logger.crypto('Encrypting message on hardware');
    return await this.sendCommand('ENCRYPT', {
      message: message,
      recipient_public_key: recipientPublicKey
    });
  }

  async decryptMessage(encryptedData) {
    logger.crypto('Decrypting message on hardware');
    return await this.sendCommand('DECRYPT', {
      encrypted_data: encryptedData
    });
  }

  async setSecurityMode(mode) {
    logger.security(`Setting security mode to: ${mode}`);
    return await this.sendCommand('SET_SECURITY_MODE', {
      mode: mode
    });
  }

  async displayMessage(message) {
    return await this.sendCommand('DISPLAY_MESSAGE', {
      message: message
    });
  }

  async clearDisplay() {
    return await this.sendCommand('CLEAR_DISPLAY');
  }

  // Status methods
  isConnected() {
    return this.connected;
  }

  getDeviceStatus() {
    return {
      connected: this.connected,
      deviceInfo: this.deviceInfo,
      lastHeartbeat: this.lastHeartbeat,
      reconnectAttempts: this.reconnectAttempts
    };
  }

  // Cleanup
  async disconnect() {
    logger.hardware('Disconnecting from hardware');
    
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }

    // Clear pending commands
    for (const [id, pending] of this.pendingCommands) {
      clearTimeout(pending.timeout);
      pending.reject(new Error('Service disconnecting'));
    }
    this.pendingCommands.clear();

    if (this.port && this.port.isOpen) {
      await new Promise((resolve) => {
        this.port.close(() => resolve());
      });
    }

    this.connected = false;
    this.emit('disconnected');
  }
}

module.exports = HardwareService;
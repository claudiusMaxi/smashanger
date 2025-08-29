/**
 * Bluetooth Service for Hardware Communication
 * Handles BLE communication with Smashanger hardware devices
 */

import { BleManager, Device, Service, Characteristic } from 'react-native-ble-plx';
import { EventEmitter } from 'events';
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface HardwareDevice {
  id: string;
  name: string;
  rssi: number;
  isConnected: boolean;
  batteryLevel?: number;
  firmwareVersion?: string;
  publicKey?: string;
}

export interface CryptoCommand {
  command: string;
  params?: any;
}

export interface CryptoResponse {
  success: boolean;
  data?: any;
  error?: string;
}

// Smashanger BLE Service UUIDs
const SMASHANGER_SERVICE_UUID = '12345678-1234-5678-9abc-123456789abc';
const COMMAND_CHARACTERISTIC_UUID = '12345678-1234-5678-9abc-123456789abd';
const RESPONSE_CHARACTERISTIC_UUID = '12345678-1234-5678-9abc-123456789abe';
const STATUS_CHARACTERISTIC_UUID = '12345678-1234-5678-9abc-123456789abf';

class BluetoothManager extends EventEmitter {
  private bleManager: BleManager;
  private connectedDevice: Device | null = null;
  private commandCharacteristic: Characteristic | null = null;
  private responseCharacteristic: Characteristic | null = null;
  private statusCharacteristic: Characteristic | null = null;
  private isScanning = false;
  private devices: Map<string, HardwareDevice> = new Map();
  private commandQueue: Array<{ command: CryptoCommand; resolve: Function; reject: Function }> = [];
  private isProcessingCommand = false;

  constructor() {
    super();
    this.bleManager = new BleManager();
    this.setupBleManager();
  }

  private setupBleManager() {
    this.bleManager.onStateChange((state) => {
      console.log('Bluetooth state changed:', state);
      this.emit('stateChange', state);
      
      if (state === 'PoweredOn') {
        this.emit('ready');
      } else {
        this.stopScanning();
        this.disconnectDevice();
      }
    }, true);
  }

  async initialize(): Promise<boolean> {
    try {
      const state = await this.bleManager.state();
      console.log('Initial Bluetooth state:', state);
      
      if (state !== 'PoweredOn') {
        console.log('Bluetooth is not powered on');
        return false;
      }

      // Try to restore previous connection
      await this.restorePreviousConnection();
      
      return true;
    } catch (error) {
      console.error('Failed to initialize Bluetooth:', error);
      return false;
    }
  }

  private async restorePreviousConnection() {
    try {
      const deviceId = await AsyncStorage.getItem('connected_device_id');
      if (deviceId) {
        console.log('Attempting to restore connection to:', deviceId);
        const device = await this.bleManager.getConnectedDevice(deviceId);
        if (device) {
          await this.connectToDevice(device);
        }
      }
    } catch (error) {
      console.log('Could not restore previous connection:', error);
    }
  }

  async startScanning(timeoutMs = 10000): Promise<HardwareDevice[]> {
    if (this.isScanning) {
      console.log('Already scanning');
      return Array.from(this.devices.values());
    }

    console.log('Starting BLE scan...');
    this.isScanning = true;
    this.devices.clear();
    this.emit('scanStarted');

    try {
      this.bleManager.startDeviceScan(
        [SMASHANGER_SERVICE_UUID],
        { allowDuplicates: false },
        (error, device) => {
          if (error) {
            console.error('Scan error:', error);
            this.emit('scanError', error);
            return;
          }

          if (device && device.name && device.name.includes('Smashanger')) {
            const hardwareDevice: HardwareDevice = {
              id: device.id,
              name: device.name,
              rssi: device.rssi || -100,
              isConnected: false,
            };

            this.devices.set(device.id, hardwareDevice);
            this.emit('deviceFound', hardwareDevice);
            console.log('Found Smashanger device:', hardwareDevice.name);
          }
        }
      );

      // Stop scanning after timeout
      setTimeout(() => {
        this.stopScanning();
      }, timeoutMs);

      return new Promise((resolve) => {
        setTimeout(() => {
          resolve(Array.from(this.devices.values()));
        }, timeoutMs);
      });
    } catch (error) {
      console.error('Failed to start scanning:', error);
      this.isScanning = false;
      throw error;
    }
  }

  stopScanning() {
    if (this.isScanning) {
      console.log('Stopping BLE scan');
      this.bleManager.stopDeviceScan();
      this.isScanning = false;
      this.emit('scanStopped');
    }
  }

  async connectToDevice(device: Device): Promise<boolean> {
    if (this.connectedDevice) {
      await this.disconnectDevice();
    }

    try {
      console.log('Connecting to device:', device.name);
      this.emit('connectionStarted', device.id);

      const connectedDevice = await device.connect();
      console.log('Device connected, discovering services...');

      await connectedDevice.discoverAllServicesAndCharacteristics();
      
      // Get the Smashanger service
      const service = await connectedDevice.serviceForUUID(SMASHANGER_SERVICE_UUID);
      if (!service) {
        throw new Error('Smashanger service not found');
      }

      // Get characteristics
      this.commandCharacteristic = await service.characteristicForUUID(COMMAND_CHARACTERISTIC_UUID);
      this.responseCharacteristic = await service.characteristicForUUID(RESPONSE_CHARACTERISTIC_UUID);
      this.statusCharacteristic = await service.characteristicForUUID(STATUS_CHARACTERISTIC_UUID);

      if (!this.commandCharacteristic || !this.responseCharacteristic) {
        throw new Error('Required characteristics not found');
      }

      // Monitor response characteristic
      this.responseCharacteristic.monitor((error, characteristic) => {
        if (error) {
          console.error('Response monitoring error:', error);
          return;
        }

        if (characteristic?.value) {
          this.handleResponse(characteristic.value);
        }
      });

      // Monitor status characteristic if available
      if (this.statusCharacteristic) {
        this.statusCharacteristic.monitor((error, characteristic) => {
          if (error) {
            console.error('Status monitoring error:', error);
            return;
          }

          if (characteristic?.value) {
            this.handleStatusUpdate(characteristic.value);
          }
        });
      }

      this.connectedDevice = connectedDevice;
      
      // Update device info
      const deviceInfo = this.devices.get(device.id);
      if (deviceInfo) {
        deviceInfo.isConnected = true;
        this.devices.set(device.id, deviceInfo);
      }

      // Store device ID for reconnection
      await AsyncStorage.setItem('connected_device_id', device.id);

      // Get device info
      await this.getDeviceInfo();

      this.emit('connected', device);
      console.log('Successfully connected to Smashanger device');
      
      return true;
    } catch (error) {
      console.error('Failed to connect to device:', error);
      this.emit('connectionError', error);
      return false;
    }
  }

  async disconnectDevice() {
    if (this.connectedDevice) {
      try {
        console.log('Disconnecting from device...');
        await this.connectedDevice.cancelConnection();
        
        const deviceInfo = this.devices.get(this.connectedDevice.id);
        if (deviceInfo) {
          deviceInfo.isConnected = false;
          this.devices.set(this.connectedDevice.id, deviceInfo);
        }

        this.connectedDevice = null;
        this.commandCharacteristic = null;
        this.responseCharacteristic = null;
        this.statusCharacteristic = null;

        await AsyncStorage.removeItem('connected_device_id');
        
        this.emit('disconnected');
        console.log('Device disconnected');
      } catch (error) {
        console.error('Error during disconnection:', error);
      }
    }
  }

  isConnected(): boolean {
    return this.connectedDevice !== null;
  }

  getConnectedDevice(): HardwareDevice | null {
    if (!this.connectedDevice) return null;

    const deviceInfo = this.devices.get(this.connectedDevice.id);
    return deviceInfo || null;
  }

  private handleResponse(data: string) {
    try {
      const response = JSON.parse(Buffer.from(data, 'base64').toString());
      console.log('Received response:', response);
      
      // Process command queue
      if (this.commandQueue.length > 0) {
        const { resolve } = this.commandQueue.shift()!;
        resolve(response);
        this.processNextCommand();
      }
      
      this.emit('response', response);
    } catch (error) {
      console.error('Failed to parse response:', error);
    }
  }

  private handleStatusUpdate(data: string) {
    try {
      const status = JSON.parse(Buffer.from(data, 'base64').toString());
      console.log('Status update:', status);
      this.emit('statusUpdate', status);
    } catch (error) {
      console.error('Failed to parse status update:', error);
    }
  }

  async sendCommand(command: CryptoCommand): Promise<CryptoResponse> {
    if (!this.connectedDevice || !this.commandCharacteristic) {
      throw new Error('Not connected to device');
    }

    return new Promise((resolve, reject) => {
      this.commandQueue.push({ command, resolve, reject });
      
      if (!this.isProcessingCommand) {
        this.processNextCommand();
      }
    });
  }

  private async processNextCommand() {
    if (this.commandQueue.length === 0) {
      this.isProcessingCommand = false;
      return;
    }

    this.isProcessingCommand = true;
    const { command, reject } = this.commandQueue[0];

    try {
      const commandData = Buffer.from(JSON.stringify(command)).toString('base64');
      await this.commandCharacteristic!.writeWithResponse(commandData);
      console.log('Command sent:', command.command);

      // Set timeout for response
      setTimeout(() => {
        if (this.commandQueue.length > 0 && this.commandQueue[0].command === command) {
          this.commandQueue.shift();
          reject(new Error('Command timeout'));
          this.processNextCommand();
        }
      }, 10000); // 10 second timeout
    } catch (error) {
      console.error('Failed to send command:', error);
      this.commandQueue.shift();
      reject(error);
      this.processNextCommand();
    }
  }

  // High-level crypto operations
  async generateKeypair(): Promise<{ publicKey: string; privateKey: string }> {
    const response = await this.sendCommand({
      command: 'GEN_KEY',
      params: { algorithm: 'X25519' },
    });

    if (!response.success) {
      throw new Error(response.error || 'Key generation failed');
    }

    return {
      publicKey: response.data.public_key,
      privateKey: response.data.private_key,
    };
  }

  async encryptMessage(message: string, recipientPublicKey: string): Promise<any> {
    const response = await this.sendCommand({
      command: 'ENCRYPT',
      params: {
        message,
        recipient_pubkey: recipientPublicKey,
        algorithm: 'X25519+AES256GCM',
      },
    });

    if (!response.success) {
      throw new Error(response.error || 'Encryption failed');
    }

    return response.data;
  }

  async decryptMessage(encryptedData: any): Promise<string> {
    const response = await this.sendCommand({
      command: 'DECRYPT',
      params: encryptedData,
    });

    if (!response.success) {
      throw new Error(response.error || 'Decryption failed');
    }

    return response.data.plaintext;
  }

  async setSecurityMode(mode: 'strict' | 'temporary' | 'development'): Promise<boolean> {
    const response = await this.sendCommand({
      command: 'SET_SECURITY_MODE',
      params: { mode },
    });

    return response.success;
  }

  private async getDeviceInfo() {
    try {
      const response = await this.sendCommand({ command: 'GET_INFO' });
      
      if (response.success && this.connectedDevice) {
        const deviceInfo = this.devices.get(this.connectedDevice.id);
        if (deviceInfo) {
          deviceInfo.firmwareVersion = response.data.firmware_version;
          deviceInfo.publicKey = response.data.public_key;
          deviceInfo.batteryLevel = response.data.battery_level;
          this.devices.set(this.connectedDevice.id, deviceInfo);
        }
      }
    } catch (error) {
      console.error('Failed to get device info:', error);
    }
  }

  async getStatus(): Promise<any> {
    const response = await this.sendCommand({ command: 'GET_STATUS' });
    
    if (!response.success) {
      throw new Error(response.error || 'Status request failed');
    }

    return response.data;
  }

  // Device discovery and management
  getDiscoveredDevices(): HardwareDevice[] {
    return Array.from(this.devices.values());
  }

  async forgetDevice(deviceId: string) {
    this.devices.delete(deviceId);
    
    if (this.connectedDevice && this.connectedDevice.id === deviceId) {
      await this.disconnectDevice();
    }

    await AsyncStorage.removeItem('connected_device_id');
  }

  // Cleanup
  destroy() {
    this.stopScanning();
    this.disconnectDevice();
    this.removeAllListeners();
  }
}

export const bleManager = new BluetoothManager();
/**
 * Hardware Status Component
 * Displays real-time hardware connection status and device information
 */

import React from 'react';
import { useHardware } from '../hooks/useHardware';

interface HardwareStatusProps {
  onScan?: () => void;
  onGenerateKey?: () => void;
  onCommand?: (command: string) => void;
}

const HardwareStatus: React.FC<HardwareStatusProps> = ({
  onScan,
  onGenerateKey,
  onCommand
}) => {
  const {
    hardwareStatus,
    isConnected,
    isLoading,
    error,
    scanHardware,
    generateKeypair,
    sendCommand,
    lastActivity,
    reconnectAttempts
  } = useHardware();

  const handleScan = async () => {
    await scanHardware();
    onScan?.();
  };

  const handleGenerateKey = async () => {
    try {
      const result = await generateKeypair();
      console.log('Keypair generated:', result);
      onGenerateKey?.();
    } catch (error) {
      console.error('Keypair generation failed:', error);
    }
  };

  const handleCommand = async (command: string) => {
    try {
      const result = await sendCommand(command);
      console.log(`Command ${command} result:`, result);
      onCommand?.(command);
    } catch (error) {
      console.error(`Command ${command} failed:`, error);
    }
  };

  return (
    <section className="hardware-status">
      <h2>Hardware Status</h2>
      
      {/* Connection Status Indicator */}
      <div className={`status-indicator ${isConnected ? 'connected' : 'disconnected'}`}>
        <div className="status-light"></div>
        <div className="status-text">
          <span className="status-label">
            {isConnected ? 'Connected' : 'Disconnected'}
          </span>
          {isConnected && hardwareStatus.port && (
            <span className="status-detail">Port: {hardwareStatus.port}</span>
          )}
        </div>
      </div>

      {/* Error Display */}
      {error && (
        <div className="error-message">
          <span className="error-icon">⚠️</span>
          <span className="error-text">{error}</span>
        </div>
      )}

      {/* Reconnection Info */}
      {!isConnected && reconnectAttempts > 0 && (
        <div className="reconnect-info">
          <span>Reconnection attempts: {reconnectAttempts}</span>
        </div>
      )}

      {/* Device Information */}
      {isConnected && hardwareStatus.deviceInfo && (
        <div className="device-info">
          <h3>Device Information</h3>
          <div className="info-grid">
            <div className="info-item">
              <label>Device ID:</label>
              <span>{hardwareStatus.deviceInfo.device_id}</span>
            </div>
            <div className="info-item">
              <label>Firmware:</label>
              <span>{hardwareStatus.deviceInfo.firmware_version}</span>
            </div>
            <div className="info-item">
              <label>Hardware:</label>
              <span>{hardwareStatus.deviceInfo.hardware_version}</span>
            </div>
            <div className="info-item">
              <label>Serial:</label>
              <span>{hardwareStatus.deviceInfo.serial_number}</span>
            </div>
            <div className="info-item">
              <label>Secure Element:</label>
              <span className={`status-badge ${
                hardwareStatus.deviceInfo.secure_element_status === 'OK' ? 'ok' : 'error'
              }`}>
                {hardwareStatus.deviceInfo.secure_element_status}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Connection Activity */}
      {lastActivity && (
        <div className="activity-info">
          <span>Last activity: {lastActivity.toLocaleTimeString()}</span>
        </div>
      )}

      {/* Control Buttons */}
      <div className="hardware-controls">
        <button 
          onClick={handleScan}
          disabled={isLoading}
          className="btn btn-primary"
        >
          {isLoading ? 'Scanning...' : 'Scan Hardware'}
        </button>
        
        <button 
          onClick={() => handleCommand('GET_INFO')}
          disabled={!isConnected || isLoading}
          className="btn btn-secondary"
        >
          Device Info
        </button>
        
        <button 
          onClick={handleGenerateKey}
          disabled={!isConnected || isLoading}
          className="btn btn-accent"
        >
          Generate Keypair
        </button>
        
        <button 
          onClick={() => handleCommand('GET_STATUS')}
          disabled={!isConnected || isLoading}
          className="btn btn-secondary"
        >
          Get Status
        </button>
      </div>

      {/* Loading Indicator */}
      {isLoading && (
        <div className="loading-indicator">
          <div className="spinner"></div>
          <span>Processing...</span>
        </div>
      )}

      {/* WebSocket Connection Status */}
      <div className="websocket-status">
        <span className={`ws-indicator ${apiService?.isWebSocketConnected() ? 'connected' : 'disconnected'}`}>
          {apiService?.isWebSocketConnected() ? '🟢' : '🔴'} Real-time
        </span>
      </div>
    </section>
  );
};

export default HardwareStatus;
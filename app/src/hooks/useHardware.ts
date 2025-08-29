/**
 * React Hook for Hardware Communication
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { apiService, HardwareStatus, CryptoResponse } from '../services/api';

export interface UseHardwareReturn {
  // Status
  hardwareStatus: HardwareStatus;
  isConnected: boolean;
  isLoading: boolean;
  error: string | null;
  
  // Actions
  scanHardware: () => Promise<void>;
  sendCommand: (command: string, params?: any) => Promise<CryptoResponse>;
  generateKeypair: () => Promise<CryptoResponse>;
  setSecurityMode: (mode: 'strict' | 'temporary' | 'development') => Promise<void>;
  
  // Connection info
  lastActivity: Date | null;
  reconnectAttempts: number;
}

export const useHardware = (): UseHardwareReturn => {
  const [hardwareStatus, setHardwareStatus] = useState<HardwareStatus>({
    connected: false
  });
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastActivity, setLastActivity] = useState<Date | null>(null);
  const [reconnectAttempts, setReconnectAttempts] = useState(0);
  
  const statusIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Update hardware status periodically
  const updateStatus = useCallback(async () => {
    try {
      const status = await apiService.getHardwareStatus();
      setHardwareStatus(status);
      setLastActivity(new Date());
      setReconnectAttempts(status.reconnectAttempts || 0);
      
      if (status.connected && error) {
        setError(null); // Clear error if connection restored
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown error';
      setError(errorMessage);
      setHardwareStatus({ connected: false });
    }
  }, [error]);

  // Scan for hardware
  const scanHardware = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    
    try {
      const status = await apiService.scanHardware();
      setHardwareStatus(status);
      setLastActivity(new Date());
      
      if (status.connected) {
        setReconnectAttempts(0);
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Scan failed';
      setError(errorMessage);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Send hardware command
  const sendCommand = useCallback(async (command: string, params?: any): Promise<CryptoResponse> => {
    setIsLoading(true);
    setError(null);
    
    try {
      const response = await apiService.sendHardwareCommand(command, params);
      setLastActivity(new Date());
      return response;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Command failed';
      setError(errorMessage);
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Generate keypair
  const generateKeypair = useCallback(async (): Promise<CryptoResponse> => {
    setIsLoading(true);
    setError(null);
    
    try {
      const response = await apiService.generateKeypair();
      setLastActivity(new Date());
      return response;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Keypair generation failed';
      setError(errorMessage);
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Set security mode
  const setSecurityMode = useCallback(async (mode: 'strict' | 'temporary' | 'development') => {
    setIsLoading(true);
    setError(null);
    
    try {
      await apiService.setSecurityMode(mode);
      setLastActivity(new Date());
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Security mode change failed';
      setError(errorMessage);
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, []);

  // WebSocket event handlers
  useEffect(() => {
    const handleHardwareStatus = (data: any) => {
      setHardwareStatus(prevStatus => ({
        ...prevStatus,
        connected: data.connected,
        lastHeartbeat: data.timestamp
      }));
      setLastActivity(new Date());
    };

    const handleDeviceInfo = (data: any) => {
      setHardwareStatus(prevStatus => ({
        ...prevStatus,
        deviceInfo: data
      }));
    };

    const handleHardwareNotification = (data: any) => {
      console.log('Hardware notification:', data);
      setLastActivity(new Date());
    };

    const handleConnectionError = (data: any) => {
      setError(data.message || 'Connection error');
      setHardwareStatus({ connected: false });
    };

    // Register WebSocket handlers
    apiService.on('hardware_status', handleHardwareStatus);
    apiService.on('device_info', handleDeviceInfo);
    apiService.on('hardware_notification', handleHardwareNotification);
    apiService.on('error', handleConnectionError);

    // Cleanup
    return () => {
      apiService.off('hardware_status', handleHardwareStatus);
      apiService.off('device_info', handleDeviceInfo);
      apiService.off('hardware_notification', handleHardwareNotification);
      apiService.off('error', handleConnectionError);
    };
  }, []);

  // Set up periodic status updates
  useEffect(() => {
    // Initial status check
    updateStatus();
    
    // Set up interval for status updates (every 5 seconds)
    statusIntervalRef.current = setInterval(updateStatus, 5000);
    
    return () => {
      if (statusIntervalRef.current) {
        clearInterval(statusIntervalRef.current);
      }
    };
  }, [updateStatus]);

  return {
    hardwareStatus,
    isConnected: hardwareStatus.connected,
    isLoading,
    error,
    scanHardware,
    sendCommand,
    generateKeypair,
    setSecurityMode,
    lastActivity,
    reconnectAttempts
  };
};
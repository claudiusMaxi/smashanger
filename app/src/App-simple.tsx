import React, { useEffect, useState } from 'react';
import './App.css';

interface HardwareStatus {
  connected: boolean;
  port?: string;
  device_info?: {
    device_id: string;
    firmware_version: string;
    hardware_version: string;
    serial_number: string;
    secure_element_status: string;
  };
  last_seen?: number;
}

const API_BASE = 'http://localhost:8080/api';

function App() {
  const [hardwareStatus, setHardwareStatus] = useState<HardwareStatus>({
    connected: false
  });
  const [isScanning, setIsScanning] = useState(false);
  const [message, setMessage] = useState('');
  const [recipient, setRecipient] = useState('alice@example.com');
  const [logs, setLogs] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const addLog = (log: string) => {
    setLogs(prev => [...prev.slice(-9), `${new Date().toLocaleTimeString()}: ${log}`]);
  };

  const apiCall = async (endpoint: string, method: string = 'GET', data?: any) => {
    try {
      const options: RequestInit = {
        method,
        headers: {
          'Content-Type': 'application/json',
        },
      };
      
      if (data) {
        options.body = JSON.stringify(data);
      }
      
      const response = await fetch(`${API_BASE}${endpoint}`, options);
      return await response.json();
    } catch (error) {
      addLog(`API Error: ${error}`);
      throw error;
    }
  };

  const scanHardware = async () => {
    setIsScanning(true);
    try {
      const status = await apiCall('/hardware/scan');
      setHardwareStatus(status);
      addLog(`Hardware scan: ${status.connected ? 'Connected' : 'Not found'}`);
    } catch (error) {
      addLog(`Scan error: ${error}`);
    } finally {
      setIsScanning(false);
    }
  };

  const sendHardwareCommand = async (command: string) => {
    if (!hardwareStatus.connected) {
      addLog('Hardware not connected');
      return;
    }

    setIsLoading(true);
    try {
      const response = await apiCall('/hardware/command', 'POST', {
        command: command,
        data: null
      });
      
      addLog(`${command}: ${response.success ? 'Success' : 'Failed'}`);
      if (response.data) {
        addLog(`Response: ${String(response.data).substring(0, 100)}...`);
      }
      if (response.error) {
        addLog(`Error: ${response.error}`);
      }
    } catch (error) {
      addLog(`Command error: ${error}`);
    } finally {
      setIsLoading(false);
    }
  };

  const sendMessage = async () => {
    if (!message || !recipient) {
      addLog('Please enter message and recipient');
      return;
    }

    setIsLoading(true);
    try {
      // First encrypt with hardware
      await sendHardwareCommand('ENCRYPT');
      
      // Then simulate sending
      const response = await apiCall('/messaging/send', 'POST', {
        recipient: recipient,
        message: message
      });
      
      if (response.success) {
        addLog(`Message sent to ${recipient}`);
        addLog(`Message ID: ${response.message_id}`);
        setMessage(''); // Clear after sending
      } else {
        addLog(`Send failed: ${response.error}`);
      }
    } catch (error) {
      addLog(`Send error: ${error}`);
    } finally {
      setIsLoading(false);
    }
  };

  const testDecryption = async () => {
    setIsLoading(true);
    try {
      // First simulate decryption command
      await sendHardwareCommand('DECRYPT');
      
      // Then simulate getting decrypted message
      const response = await apiCall('/messaging/decrypt', 'POST', {
        message_id: 'test_msg_001'
      });
      
      if (response.success) {
        if (response.displayed_on_hardware) {
          addLog('Message displayed on secure hardware display');
        } else {
          addLog(`Decrypted: ${response.plaintext?.substring(0, 50)}...`);
        }
      } else {
        addLog(`Decrypt failed: ${response.error}`);
      }
    } catch (error) {
      addLog(`Decrypt error: ${error}`);
    } finally {
      setIsLoading(false);
    }
  };

  const getHardwareStatus = async () => {
    try {
      const status = await apiCall('/hardware/status');
      setHardwareStatus(status);
    } catch (error) {
      // Silent fail for status updates
    }
  };

  useEffect(() => {
    // Initial setup
    getHardwareStatus();
    scanHardware();

    // Set up periodic status updates
    const interval = setInterval(getHardwareStatus, 5000);

    return () => {
      clearInterval(interval);
    };
  }, []);

  return (
    <div className="app">
      <header className="app-header">
        <h1>🔐 Smashanger</h1>
        <p>Hardware-Backed Secure Messenger (Demo Mode)</p>
      </header>

      <main className="app-main">
        {/* Hardware Status */}
        <section className="hardware-status">
          <h2>Hardware Status</h2>
          <div className={`status-indicator ${hardwareStatus.connected ? 'connected' : 'disconnected'}`}>
            <div className="status-light"></div>
            <span>{hardwareStatus.connected ? 'Connected (Simulated)' : 'Disconnected'}</span>
          </div>
          
          {hardwareStatus.device_info && (
            <div className="device-info">
              <p><strong>Device ID:</strong> {hardwareStatus.device_info.device_id}</p>
              <p><strong>Firmware:</strong> {hardwareStatus.device_info.firmware_version}</p>
              <p><strong>Secure Element:</strong> {hardwareStatus.device_info.secure_element_status}</p>
              <p><strong>Port:</strong> {hardwareStatus.port}</p>
            </div>
          )}

          <div className="hardware-controls">
            <button 
              onClick={scanHardware} 
              disabled={isScanning || isLoading}
              className="btn btn-primary"
            >
              {isScanning ? 'Scanning...' : 'Scan Hardware'}
            </button>
            <button 
              onClick={() => sendHardwareCommand('GET_INFO')} 
              disabled={!hardwareStatus.connected || isLoading}
              className="btn btn-secondary"
            >
              Device Info
            </button>
            <button 
              onClick={() => sendHardwareCommand('GEN_KEY')} 
              disabled={!hardwareStatus.connected || isLoading}
              className="btn btn-accent"
            >
              Generate Keypair
            </button>
            <button 
              onClick={() => sendHardwareCommand('GET_STATUS')} 
              disabled={!hardwareStatus.connected || isLoading}
              className="btn btn-secondary"
            >
              Get Status
            </button>
          </div>
        </section>

        {/* Message Interface */}
        <section className="messaging">
          <h2>Secure Messaging Demo</h2>
          <div className="message-form">
            <input
              type="text"
              placeholder="Recipient (e.g., alice@example.com)"
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              className="input"
            />
            <textarea
              placeholder="Type your secure message..."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={3}
              className="textarea"
            />
            <div className="message-controls">
              <button 
                onClick={sendMessage}
                disabled={!hardwareStatus.connected || !message || !recipient || isLoading}
                className="btn btn-primary"
              >
                {isLoading ? 'Processing...' : 'Send Encrypted Message'}
              </button>
              <button 
                onClick={testDecryption}
                disabled={!hardwareStatus.connected || isLoading}
                className="btn btn-accent"
              >
                Test Decryption
              </button>
            </div>
          </div>
        </section>

        {/* Security Demo */}
        <section className="security-demo">
          <h2>Security Features Demo</h2>
          <div className="security-info">
            <div className="security-mode">
              <h3>🔒 Strict Security Mode</h3>
              <p>Plaintext messages are ONLY displayed on the secure hardware display. 
                 No plaintext ever leaves the secure element.</p>
            </div>
            <div className="security-mode">
              <h3>⚠️ Temporary Display Mode</h3>
              <p>Plaintext is temporarily shown in the app for 10 seconds, 
                 then automatically cleared from memory.</p>
            </div>
          </div>
        </section>

        {/* Activity Log */}
        <section className="activity-log">
          <h2>Activity Log</h2>
          <div className="log-container">
            {logs.map((log, index) => (
              <div key={index} className="log-entry">{log}</div>
            ))}
            {logs.length === 0 && (
              <div className="log-entry">No activity yet... Try scanning for hardware!</div>
            )}
          </div>
          <button 
            onClick={() => setLogs([])}
            className="btn btn-secondary"
            style={{marginTop: '10px'}}
          >
            Clear Log
          </button>
        </section>
      </main>
    </div>
  );
}

export default App;
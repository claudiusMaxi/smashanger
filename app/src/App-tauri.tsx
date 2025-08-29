import React, { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/tauri';
import { listen } from '@tauri-apps/api/event';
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

function App() {
  const [hardwareStatus, setHardwareStatus] = useState<HardwareStatus>({
    connected: false
  });
  const [isScanning, setIsScanning] = useState(false);
  const [message, setMessage] = useState('');
  const [recipient, setRecipient] = useState('');
  const [logs, setLogs] = useState<string[]>([]);

  const addLog = (log: string) => {
    setLogs(prev => [...prev.slice(-9), `${new Date().toLocaleTimeString()}: ${log}`]);
  };

  const scanHardware = async () => {
    setIsScanning(true);
    try {
      const status = await invoke<HardwareStatus>('scan_hardware');
      setHardwareStatus(status);
      addLog(`Hardware scan: ${status.connected ? 'Connected' : 'Not found'}`);
    } catch (error) {
      addLog(`Scan error: ${error}`);
    } finally {
      setIsScanning(false);
    }
  };

  const sendTestCommand = async () => {
    if (!hardwareStatus.connected) {
      addLog('Hardware not connected');
      return;
    }

    try {
      const response = await invoke('hardware_command', {
        command: 'GET_INFO',
        data: null
      });
      addLog(`Command response: ${JSON.stringify(response)}`);
    } catch (error) {
      addLog(`Command error: ${error}`);
    }
  };

  const generateKeypair = async () => {
    if (!hardwareStatus.connected) {
      addLog('Hardware not connected');
      return;
    }

    try {
      const response = await invoke('hardware_command', {
        command: 'GEN_KEY',
        data: null
      });
      addLog(`Key generation: ${JSON.stringify(response)}`);
    } catch (error) {
      addLog(`Key generation error: ${error}`);
    }
  };

  useEffect(() => {
    // Initial hardware scan
    scanHardware();

    // Set up periodic scanning
    const interval = setInterval(scanHardware, 5000);

    // Listen for hardware events
    const unlistenHardware = listen('hardware-status', (event) => {
      setHardwareStatus(event.payload as HardwareStatus);
    });

    return () => {
      clearInterval(interval);
      unlistenHardware.then(fn => fn());
    };
  }, []);

  return (
    <div className="app">
      <header className="app-header">
        <h1>🔐 Smashanger</h1>
        <p>Hardware-Backed Secure Messenger</p>
      </header>

      <main className="app-main">
        {/* Hardware Status */}
        <section className="hardware-status">
          <h2>Hardware Status</h2>
          <div className={`status-indicator ${hardwareStatus.connected ? 'connected' : 'disconnected'}`}>
            <div className="status-light"></div>
            <span>{hardwareStatus.connected ? 'Connected' : 'Disconnected'}</span>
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
              disabled={isScanning}
              className="btn btn-primary"
            >
              {isScanning ? 'Scanning...' : 'Scan Hardware'}
            </button>
            <button 
              onClick={sendTestCommand} 
              disabled={!hardwareStatus.connected}
              className="btn btn-secondary"
            >
              Test Communication
            </button>
            <button 
              onClick={generateKeypair} 
              disabled={!hardwareStatus.connected}
              className="btn btn-accent"
            >
              Generate Keypair
            </button>
          </div>
        </section>

        {/* Message Interface */}
        <section className="messaging">
          <h2>Secure Messaging</h2>
          <div className="message-form">
            <input
              type="text"
              placeholder="Recipient ID"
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
            <button 
              disabled={!hardwareStatus.connected || !message || !recipient}
              className="btn btn-primary"
            >
              Send Encrypted Message
            </button>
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
              <div className="log-entry">No activity yet...</div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}

export default App;
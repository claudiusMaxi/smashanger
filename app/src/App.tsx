import React, { useEffect, useState } from 'react';
import './App.css';
import { apiService } from './services/api';
import { useHardware } from './hooks/useHardware';
import HardwareStatusComponent from './components/HardwareStatus';

function App() {
  const [message, setMessage] = useState('');
  const [recipient, setRecipient] = useState('alice@example.com');
  const [recipientPublicKey, setRecipientPublicKey] = useState('0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF');
  const [logs, setLogs] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [securityMode, setSecurityMode] = useState<'strict' | 'temporary' | 'development'>('strict');
  const [websocketStatus, setWebsocketStatus] = useState<'connected' | 'disconnected' | 'connecting'>('connecting');

  const { hardwareStatus, isConnected, error, setSecurityMode: updateSecurityMode } = useHardware();

  const addLog = (log: string) => {
    setLogs(prev => [...prev.slice(-9), `${new Date().toLocaleTimeString()}: ${log}`]);
  };

  // WebSocket status monitoring
  useEffect(() => {
    const checkWebSocketStatus = () => {
      if (apiService.isWebSocketConnected()) {
        setWebsocketStatus('connected');
      } else {
        setWebsocketStatus('disconnected');
      }
    };

    // Check initially
    checkWebSocketStatus();
    
    // Check periodically
    const interval = setInterval(checkWebSocketStatus, 1000);
    
    return () => clearInterval(interval);
  }, []);

  // Message event handlers
  useEffect(() => {
    const handleMessageDecrypted = (data: any) => {
      addLog(`Message decrypted: ${data.messageId}`);
      if (data.plaintext) {
        addLog(`Plaintext: ${data.plaintext.substring(0, 50)}${data.plaintext.length > 50 ? '...' : ''}`);
      }
      if (data.displayedOnHardware) {
        addLog('Message displayed on secure hardware display only');
      }
    };

    const handleMessageEncrypted = (data: any) => {
      addLog(`Message encrypted for ${data.recipientPublicKey.substring(0, 16)}...`);
    };

    const handleSecurityModeChanged = (data: any) => {
      addLog(`Security mode changed: ${data.oldMode} → ${data.newMode}`);
      setSecurityMode(data.newMode);
    };

    const handleTemporaryDataCleared = (data: any) => {
      addLog(`Temporary data cleared: ${data.messageId}`);
    };

    // Register WebSocket event handlers
    apiService.on('message_decrypted', handleMessageDecrypted);
    apiService.on('message_encrypted', handleMessageEncrypted);
    apiService.on('security_mode_changed', handleSecurityModeChanged);
    apiService.on('temporary_data_cleared', handleTemporaryDataCleared);

    return () => {
      apiService.off('message_decrypted', handleMessageDecrypted);
      apiService.off('message_encrypted', handleMessageEncrypted);
      apiService.off('security_mode_changed', handleSecurityModeChanged);
      apiService.off('temporary_data_cleared', handleTemporaryDataCleared);
    };
  }, []);

  const sendMessage = async () => {
    if (!message || !recipient || !recipientPublicKey) {
      addLog('Please enter message, recipient, and public key');
      return;
    }

    if (!isConnected) {
      addLog('Hardware not connected');
      return;
    }

    setIsLoading(true);
    try {
      addLog(`Encrypting message for ${recipient}...`);
      
      const response = await apiService.sendMessage(recipient, message, recipientPublicKey);
      
      if (response.success) {
        addLog(`Message sent to ${recipient}`);
        addLog(`Message ID: ${response.message_id}`);
        setMessage(''); // Clear after sending
      } else {
        addLog(`Send failed: ${response.error}`);
      }
    } catch (error) {
      addLog(`Send error: ${error instanceof Error ? error.message : 'Unknown error'}`);
    } finally {
      setIsLoading(false);
    }
  };

  const testDecryption = async () => {
    if (!isConnected) {
      addLog('Hardware not connected');
      return;
    }

    setIsLoading(true);
    try {
      addLog('Testing message decryption...');
      
      // Create mock encrypted data for testing
      const mockEncryptedData = {
        version: '1.0',
        algorithm: 'X25519-AES256-GCM',
        ciphertext: 'MOCK_ENCRYPTED_DATA',
        nonce: 'MOCK_NONCE',
        ephemeral_pubkey: 'MOCK_EPHEMERAL_KEY',
        tag: 'MOCK_TAG',
        timestamp: Date.now()
      };
      
      const response = await apiService.decryptIncomingMessage('test_msg_001', mockEncryptedData);
      
      if (response.success) {
        if (response.displayed_on_hardware) {
          addLog('Test message displayed on secure hardware display');
        } else if (response.plaintext) {
          addLog(`Test decrypted: ${response.plaintext.substring(0, 50)}...`);
        }
      } else {
        addLog(`Test decrypt failed: ${response.error}`);
      }
    } catch (error) {
      addLog(`Test decrypt error: ${error instanceof Error ? error.message : 'Unknown error'}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSecurityModeChange = async (mode: 'strict' | 'temporary' | 'development') => {
    if (!isConnected) {
      addLog('Hardware not connected');
      return;
    }

    try {
      addLog(`Changing security mode to: ${mode}`);
      await updateSecurityMode(mode);
      setSecurityMode(mode);
      addLog(`Security mode changed to: ${mode}`);
    } catch (error) {
      addLog(`Security mode change failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  };

  const generateKeypair = async () => {
    if (!isConnected) {
      addLog('Hardware not connected');
      return;
    }

    try {
      addLog('Generating keypair on hardware...');
      const response = await apiService.generateKeypair();
      
      if (response.success) {
        addLog('Keypair generated successfully');
        addLog(`Public key: ${response.data.substring(0, 32)}...`);
        
        // Optionally set as recipient public key for testing
        setRecipientPublicKey(response.data);
      } else {
        addLog(`Keypair generation failed: ${response.error}`);
      }
    } catch (error) {
      addLog(`Keypair generation error: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  };

  return (
    <div className="app">
      <header className="app-header">
        <h1>🔐 Smashanger</h1>
        <p>Hardware-Backed Secure Messenger</p>
        <div className="connection-status">
          <span className={`ws-status ${websocketStatus}`}>
            {websocketStatus === 'connected' ? '🟢' : '🔴'} Backend: {websocketStatus}
          </span>
        </div>
      </header>

      <main className="app-main">
        {/* Hardware Status Component */}
        <HardwareStatusComponent 
          onScan={() => addLog('Hardware scan completed')}
          onGenerateKey={() => addLog('Keypair generation completed')}
          onCommand={(cmd) => addLog(`Hardware command ${cmd} completed`)}
        />

        {/* Error Display */}
        {error && (
          <div className="global-error">
            <span className="error-icon">⚠️</span>
            <span>Hardware Error: {error}</span>
          </div>
        )}

        {/* Security Mode Controls */}
        <section className="security-controls">
          <h2>Security Mode</h2>
          <div className="mode-selector">
            <label>
              <input
                type="radio"
                name="securityMode"
                value="strict"
                checked={securityMode === 'strict'}
                onChange={() => handleSecurityModeChange('strict')}
                disabled={!isConnected}
              />
              <span>🔒 Strict Mode</span>
              <small>Plaintext only on hardware display</small>
            </label>
            
            <label>
              <input
                type="radio"
                name="securityMode"
                value="temporary"
                checked={securityMode === 'temporary'}
                onChange={() => handleSecurityModeChange('temporary')}
                disabled={!isConnected}
              />
              <span>⚠️ Temporary Mode</span>
              <small>10-second temporary display</small>
            </label>
            
            <label>
              <input
                type="radio"
                name="securityMode"
                value="development"
                checked={securityMode === 'development'}
                onChange={() => handleSecurityModeChange('development')}
                disabled={!isConnected}
              />
              <span>🔧 Development Mode</span>
              <small>Full debugging access</small>
            </label>
          </div>
        </section>

        {/* Message Interface */}
        <section className="messaging">
          <h2>Secure Messaging</h2>
          <div className="message-form">
            <div className="input-row">
              <input
                type="text"
                placeholder="Recipient email"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                className="input"
              />
              <button 
                onClick={generateKeypair}
                disabled={!isConnected || isLoading}
                className="btn btn-secondary"
              >
                Generate Key
              </button>
            </div>
            
            <input
              type="text"
              placeholder="Recipient's public key (64 hex chars)"
              value={recipientPublicKey}
              onChange={(e) => setRecipientPublicKey(e.target.value)}
              className="input key-input"
              maxLength={64}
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
                disabled={!isConnected || !message || !recipient || !recipientPublicKey || isLoading}
                className="btn btn-primary"
              >
                {isLoading ? 'Encrypting...' : 'Send Encrypted Message'}
              </button>
              
              <button 
                onClick={testDecryption}
                disabled={!isConnected || isLoading}
                className="btn btn-accent"
              >
                Test Decryption
              </button>
            </div>
          </div>
        </section>

        {/* Security Info */}
        <section className="security-info">
          <h2>Security Features</h2>
          <div className="security-modes">
            <div className={`mode-card ${securityMode === 'strict' ? 'active' : ''}`}>
              <h3>🔒 Strict Security Mode</h3>
              <p>Plaintext messages are ONLY displayed on the secure hardware display. 
                 No plaintext ever transmitted over USB or stored in software.</p>
            </div>
            
            <div className={`mode-card ${securityMode === 'temporary' ? 'active' : ''}`}>
              <h3>⚠️ Temporary Display Mode</h3>
              <p>Plaintext is temporarily shown in the app for 10 seconds, 
                 then automatically cleared from memory.</p>
            </div>
            
            <div className={`mode-card ${securityMode === 'development' ? 'active' : ''}`}>
              <h3>🔧 Development Mode</h3>
              <p>Full plaintext access for debugging and development purposes. 
                 Not recommended for production use.</p>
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
              <div className="log-entry">No activity yet... Connect hardware to start!</div>
            )}
          </div>
          
          <div className="log-controls">
            <button 
              onClick={() => setLogs([])}
              className="btn btn-secondary"
            >
              Clear Log
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}

export default App;
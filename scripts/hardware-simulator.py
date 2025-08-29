#!/usr/bin/env python3
"""
Smashanger Hardware Simulator

This script simulates the Smashanger hardware device for testing the desktop application
without requiring actual hardware. It creates a virtual serial port and responds to 
commands as if it were the real firmware.
"""

import json
import time
import sys
import os
import threading
import logging
from datetime import datetime

# Mock hardware state
class HardwareSimulator:
    def __init__(self):
        self.device_id = "SHM-SIMULATOR-001"
        self.firmware_version = "1.0.0-SIM"
        self.hardware_version = "1.0.0"
        self.serial_number = "SIM000001"
        self.secure_element_status = "OK"
        self.connected = True
        self.encryption_mode = "STRICT"
        
        # Crypto state
        self.keys = {}  # Store generated keys
        self.key_counter = 0
        
        self.logger = self.setup_logging()
        self.logger.info("Hardware simulator initialized")

    def setup_logging(self):
        logging.basicConfig(
            level=logging.INFO,
            format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
        )
        return logging.getLogger('HardwareSimulator')

    def handle_command(self, command_str):
        """Handle incoming command from desktop application"""
        try:
            command = json.loads(command_str.strip())
            cmd = command.get('cmd', '')
            data = command.get('data', [])
            
            self.logger.info(f"Received command: {cmd}")
            
            if cmd == 'GET_INFO':
                return self.handle_get_info()
            elif cmd == 'GEN_KEY':
                return self.handle_generate_key()
            elif cmd == 'ENCRYPT':
                return self.handle_encrypt(data)
            elif cmd == 'DECRYPT':
                return self.handle_decrypt(data)
            elif cmd == 'SET_MODE':
                return self.handle_set_mode(data)
            elif cmd == 'GET_STATUS':
                return self.handle_get_status()
            else:
                return self.create_error_response(f"Unknown command: {cmd}")
                
        except json.JSONDecodeError as e:
            self.logger.error(f"JSON decode error: {e}")
            return self.create_error_response("Invalid JSON command")
        except Exception as e:
            self.logger.error(f"Command handling error: {e}")
            return self.create_error_response(f"Command error: {str(e)}")

    def handle_get_info(self):
        """Handle GET_INFO command"""
        device_info = {
            "device_id": self.device_id,
            "firmware_version": self.firmware_version,
            "hardware_version": self.hardware_version,
            "serial_number": self.serial_number,
            "secure_element_status": self.secure_element_status
        }
        
        return {
            "success": True,
            "data": json.dumps(device_info).encode('utf-8'),
            "error": None
        }

    def handle_generate_key(self):
        """Handle GEN_KEY command - simulate key generation"""
        # Simulate processing time
        time.sleep(0.1)
        
        self.key_counter += 1
        key_id = f"key_{self.key_counter}"
        
        # Generate mock keypair (32 bytes each for X25519)
        import os
        private_key = os.urandom(32)
        public_key = os.urandom(32)
        
        # Store the keypair
        self.keys[key_id] = {
            "private": private_key,
            "public": public_key,
            "created_at": time.time()
        }
        
        # Return public key as hex string for easy display
        public_key_hex = public_key.hex().upper()
        
        self.logger.info(f"Generated keypair {key_id}, public key: {public_key_hex[:16]}...")
        
        return {
            "success": True,
            "data": public_key_hex.encode('utf-8'),
            "error": None
        }

    def handle_encrypt(self, data):
        """Handle ENCRYPT command"""
        # Simulate encryption processing
        time.sleep(0.05)
        
        if not data:
            return self.create_error_response("No data to encrypt")
        
        # In real implementation, this would use the TROPIC01
        # For simulation, just return base64 encoded "encrypted" data
        import base64
        
        # Simulate encrypted message structure
        encrypted_msg = {
            "ciphertext": base64.b64encode(b"SIMULATED_ENCRYPTED_DATA").decode(),
            "nonce": base64.b64encode(os.urandom(12)).decode(),
            "ephemeral_pubkey": base64.b64encode(os.urandom(32)).decode(),
            "tag": base64.b64encode(os.urandom(16)).decode()
        }
        
        self.logger.info("Simulated encryption operation")
        
        return {
            "success": True,
            "data": json.dumps(encrypted_msg).encode('utf-8'),
            "error": None
        }

    def handle_decrypt(self, data):
        """Handle DECRYPT command"""
        # Simulate decryption processing
        time.sleep(0.05)
        
        if self.encryption_mode == "STRICT":
            # In strict mode, display on hardware display only
            self.logger.info("STRICT MODE: Displaying message on hardware display")
            self.simulate_hardware_display("Hello from secure hardware!")
            
            return {
                "success": True,
                "data": b"DISPLAYED_ON_HARDWARE",
                "error": None
            }
        else:
            # Temporary mode - return plaintext
            plaintext = "Hello from the secure hardware simulator!"
            self.logger.info("TEMPORARY MODE: Returning plaintext to application")
            
            return {
                "success": True,
                "data": plaintext.encode('utf-8'),
                "error": None
            }

    def handle_set_mode(self, data):
        """Handle SET_MODE command"""
        try:
            mode_data = json.loads(data.decode('utf-8'))
            mode = mode_data.get('mode', 'STRICT')
            
            if mode in ['STRICT', 'TEMPORARY']:
                self.encryption_mode = mode
                self.logger.info(f"Encryption mode set to: {mode}")
                
                return {
                    "success": True,
                    "data": f"Mode set to {mode}".encode('utf-8'),
                    "error": None
                }
            else:
                return self.create_error_response(f"Invalid mode: {mode}")
                
        except Exception as e:
            return self.create_error_response(f"Mode setting error: {str(e)}")

    def handle_get_status(self):
        """Handle GET_STATUS command"""
        status = {
            "connected": self.connected,
            "firmware_version": self.firmware_version,
            "secure_element_status": self.secure_element_status,
            "encryption_mode": self.encryption_mode,
            "keys_generated": len(self.keys)
        }
        
        return {
            "success": True,
            "data": json.dumps(status).encode('utf-8'),
            "error": None
        }

    def simulate_hardware_display(self, message):
        """Simulate displaying message on hardware display"""
        print("\n" + "="*50)
        print("📟 SECURE HARDWARE DISPLAY")
        print("="*50)
        print(f"🔒 {message}")
        print(f"⏰ {datetime.now().strftime('%H:%M:%S')}")
        print("="*50)
        print("(Auto-clear in 30 seconds)\n")
        
        # Simulate auto-clear after 5 seconds for demo
        def clear_display():
            time.sleep(5)
            print("📟 Display cleared for security")
        
        threading.Thread(target=clear_display, daemon=True).start()

    def create_error_response(self, error_msg):
        """Create an error response"""
        return {
            "success": False,
            "data": None,
            "error": error_msg
        }

    def run_interactive(self):
        """Run in interactive mode for testing"""
        print("🔐 Smashanger Hardware Simulator")
        print("Enter JSON commands (or 'quit' to exit):")
        print("Examples:")
        print('  {"cmd": "GET_INFO"}')
        print('  {"cmd": "GEN_KEY"}')
        print()
        
        while True:
            try:
                user_input = input("Command> ").strip()
                if user_input.lower() in ['quit', 'exit']:
                    break
                    
                if not user_input:
                    continue
                    
                response = self.handle_command(user_input)
                print("Response:")
                print(json.dumps(response, indent=2, default=str))
                print()
                
            except KeyboardInterrupt:
                break
            except Exception as e:
                print(f"Error: {e}")

def main():
    simulator = HardwareSimulator()
    
    if len(sys.argv) > 1 and sys.argv[1] == '--interactive':
        simulator.run_interactive()
    else:
        # Run as a simple HTTP server for testing
        print("🔐 Starting Smashanger Hardware Simulator")
        print("Use --interactive for command-line testing")
        
        # Simple test
        test_commands = [
            '{"cmd": "GET_INFO"}',
            '{"cmd": "GEN_KEY"}',
            '{"cmd": "GET_STATUS"}'
        ]
        
        for cmd in test_commands:
            print(f"\nTesting: {cmd}")
            response = simulator.handle_command(cmd)
            print(f"Response: {response['success']}")
            if response.get('data'):
                try:
                    data_str = response['data'].decode('utf-8')
                    print(f"Data: {data_str[:100]}...")
                except:
                    print(f"Data: {len(response['data'])} bytes")

if __name__ == "__main__":
    main()
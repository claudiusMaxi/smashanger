#!/usr/bin/env python3
"""
Simple Smashanger Backend Server

This provides a simplified HTTP API for testing the Smashanger frontend
without requiring the full Rust/Tauri build environment.
"""

import json
import subprocess
import threading
import time
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
import sys
import os

class SmashBackendHandler(BaseHTTPRequestHandler):
    
    def do_OPTIONS(self):
        """Handle CORS preflight requests"""
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()
    
    def do_GET(self):
        """Handle GET requests"""
        self.send_cors_headers()
        
        path = urlparse(self.path).path
        
        if path == '/api/hardware/status':
            self.handle_hardware_status()
        elif path == '/api/hardware/scan':
            self.handle_hardware_scan()
        elif path == '/api/hardware/statistics':
            self.handle_hardware_statistics()
        else:
            self.send_error(404, "API endpoint not found")
    
    def do_POST(self):
        """Handle POST requests"""
        self.send_cors_headers()
        
        path = urlparse(self.path).path
        content_length = int(self.headers['Content-Length'])
        post_data = self.rfile.read(content_length)
        
        try:
            data = json.loads(post_data.decode('utf-8'))
        except json.JSONDecodeError:
            self.send_error(400, "Invalid JSON")
            return
        
        if path == '/api/hardware/command':
            self.handle_hardware_command(data)
        elif path == '/api/messaging/send':
            self.handle_send_message(data)
        elif path == '/api/messaging/decrypt':
            self.handle_decrypt_message(data)
        else:
            self.send_error(404, "API endpoint not found")
    
    def send_cors_headers(self):
        """Send CORS headers"""
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
    
    def send_json_response(self, data, status=200):
        """Send JSON response"""
        self.send_response(status)
        self.send_cors_headers()
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        
        response = json.dumps(data, indent=2)
        self.wfile.write(response.encode('utf-8'))
    
    def handle_hardware_status(self):
        """Get hardware status"""
        # Simulate hardware status
        status = {
            "connected": True,
            "port": "/dev/ttyACM0 (simulated)",
            "device_info": {
                "device_id": "SHM-SIMULATOR-001",
                "firmware_version": "1.0.0-SIM",
                "hardware_version": "1.0.0",
                "serial_number": "SIM000001",
                "secure_element_status": "OK"
            },
            "last_seen": int(time.time())
        }
        
        self.send_json_response(status)
    
    def handle_hardware_scan(self):
        """Scan for hardware devices"""
        # Simulate scan result
        result = {
            "connected": True,
            "port": "/dev/ttyACM0 (simulated)",
            "device_info": {
                "device_id": "SHM-SIMULATOR-001",
                "firmware_version": "1.0.0-SIM",
                "hardware_version": "1.0.0",
                "serial_number": "SIM000001",
                "secure_element_status": "OK"
            },
            "last_seen": int(time.time())
        }
        
        self.send_json_response(result)
    
    def handle_hardware_statistics(self):
        """Get hardware statistics"""
        stats = {
            "connected": True,
            "device_count": 1,
            "last_scan": 0,
            "current_device": "SHM-SIMULATOR-001"
        }
        
        self.send_json_response(stats)
    
    def handle_hardware_command(self, data):
        """Handle hardware command"""
        command = data.get('command', '')
        command_data = data.get('data', None)
        
        print(f"📡 Hardware Command: {command}")
        
        # Use the hardware simulator
        try:
            # Create command for simulator
            sim_command = {
                "cmd": command,
                "data": command_data or []
            }
            
            # Call the hardware simulator
            script_path = "/home/cybnon/code/smashanger/scripts/hardware-simulator.py"
            result = subprocess.run([
                'python3', '-c', f'''
import sys
sys.path.append("/home/cybnon/code/smashanger/scripts")
from hardware_simulator import HardwareSimulator
import json

simulator = HardwareSimulator()
response = simulator.handle_command('{json.dumps(sim_command)}')

# Convert bytes to string for JSON serialization
if response.get("data") and isinstance(response["data"], bytes):
    try:
        response["data"] = response["data"].decode("utf-8")
    except:
        response["data"] = response["data"].hex()

print(json.dumps(response))
'''
            ], capture_output=True, text=True)
            
            if result.returncode == 0:
                sim_response = json.loads(result.stdout.strip())
                
                # Format response for frontend
                response = {
                    "success": sim_response["success"],
                    "data": sim_response.get("data"),
                    "error": sim_response.get("error")
                }
                
                print(f"✅ Response: {response['success']}")
                if response.get("data"):
                    print(f"📄 Data: {str(response['data'])[:100]}...")
                    
                self.send_json_response(response)
            else:
                self.send_json_response({
                    "success": False,
                    "error": f"Simulator error: {result.stderr}"
                })
                
        except Exception as e:
            print(f"❌ Command error: {e}")
            self.send_json_response({
                "success": False,
                "error": str(e)
            })
    
    def handle_send_message(self, data):
        """Handle send message request"""
        recipient = data.get('recipient', '')
        message = data.get('message', '')
        
        print(f"📤 Sending message to {recipient}: {message[:50]}...")
        
        # Simulate message sending
        time.sleep(0.1)
        
        response = {
            "message_id": f"msg_{int(time.time())}",
            "success": True,
            "error": None
        }
        
        self.send_json_response(response)
    
    def handle_decrypt_message(self, data):
        """Handle decrypt message request"""
        message_id = data.get('message_id', '')
        
        print(f"🔓 Decrypting message: {message_id}")
        
        # Simulate decryption based on mode
        response = {
            "success": True,
            "plaintext": "Hello from secure hardware! This is a simulated decrypted message.",
            "displayed_on_hardware": False,
            "error": None
        }
        
        self.send_json_response(response)
    
    def log_message(self, format, *args):
        """Override to suppress HTTP logs"""
        return  # Suppress default logging

def main():
    port = 8081
    server = HTTPServer(('localhost', port), SmashBackendHandler)
    
    print(f"🚀 Smashanger Backend Server starting on http://localhost:{port}")
    print("📡 API Endpoints:")
    print("  GET  /api/hardware/status")
    print("  GET  /api/hardware/scan") 
    print("  POST /api/hardware/command")
    print("  POST /api/messaging/send")
    print("  POST /api/messaging/decrypt")
    print()
    print("Press Ctrl+C to stop")
    
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n🛑 Server stopped")
        server.shutdown()

if __name__ == "__main__":
    main()
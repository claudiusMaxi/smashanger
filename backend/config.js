/**
 * Smashanger Backend Configuration
 */

module.exports = {
  // Server Configuration
  server: {
    port: process.env.PORT || 8081,
    host: process.env.HOST || 'localhost',
    cors: {
      origin: process.env.CORS_ORIGIN || ['http://localhost:3000', 'http://localhost:5173'],
      credentials: true
    }
  },

  // Hardware Configuration
  hardware: {
    serialPort: {
      path: process.env.HARDWARE_PORT || '/dev/ttyACM0',
      baudRate: 115200,
      autoOpen: false,
      parser: {
        delimiter: '\n'
      }
    },
    reconnect: {
      maxRetries: 5,
      retryDelay: 2000,
      heartbeatInterval: 5000
    },
    timeout: {
      command: 10000,
      connection: 30000
    }
  },

  // WebSocket Configuration
  websocket: {
    port: process.env.WS_PORT || 8082,
    heartbeat: 30000,
    maxConnections: 100
  },

  // Security Configuration
  security: {
    rateLimiting: {
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 100 // limit each IP to 100 requests per windowMs
    },
    session: {
      timeout: 30 * 60 * 1000 // 30 minutes
    },
    modes: {
      STRICT: 'strict',
      TEMPORARY: 'temporary', 
      DEVELOPMENT: 'development'
    }
  },

  // Logging Configuration
  logging: {
    level: process.env.LOG_LEVEL || 'info',
    format: process.env.NODE_ENV === 'production' ? 'json' : 'simple',
    file: {
      enabled: true,
      filename: 'smashanger.log',
      maxFiles: 5,
      maxSize: '10m'
    }
  },

  // Database Configuration (for future use)
  database: {
    path: process.env.DB_PATH || './data/smashanger.db',
    encrypted: true
  },

  // Development Configuration
  development: {
    mockHardware: process.env.MOCK_HARDWARE === 'true',
    verbose: process.env.VERBOSE === 'true'
  }
};
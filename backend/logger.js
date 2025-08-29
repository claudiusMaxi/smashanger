/**
 * Smashanger Backend Logger
 */

const winston = require('winston');
const path = require('path');
const config = require('./config');

// Create logs directory if it doesn't exist
const fs = require('fs');
const logDir = './logs';
if (!fs.existsSync(logDir)) {
  fs.mkdirSync(logDir);
}

// Define log levels
const logLevels = {
  error: 0,
  warn: 1,
  info: 2,
  http: 3,
  verbose: 4,
  debug: 5,
  silly: 6
};

// Define colors for console output
const logColors = {
  error: 'red',
  warn: 'yellow',
  info: 'green',
  http: 'magenta',
  verbose: 'cyan',
  debug: 'blue',
  silly: 'grey'
};

winston.addColors(logColors);

// Create winston logger
const logger = winston.createLogger({
  level: config.logging.level,
  levels: logLevels,
  format: winston.format.combine(
    winston.format.timestamp({
      format: 'YYYY-MM-DD HH:mm:ss'
    }),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: 'smashanger-backend' },
  transports: []
});

// Console transport for development
if (process.env.NODE_ENV !== 'production') {
  logger.add(new winston.transports.Console({
    format: winston.format.combine(
      winston.format.colorize(),
      winston.format.simple(),
      winston.format.printf(({ timestamp, level, message, service, ...meta }) => {
        const metaStr = Object.keys(meta).length ? JSON.stringify(meta, null, 2) : '';
        return `${timestamp} [${service}] ${level}: ${message} ${metaStr}`;
      })
    )
  }));
}

// File transport for production
if (config.logging.file.enabled) {
  logger.add(new winston.transports.File({
    filename: path.join(logDir, 'error.log'),
    level: 'error',
    maxsize: config.logging.file.maxSize,
    maxFiles: config.logging.file.maxFiles,
  }));

  logger.add(new winston.transports.File({
    filename: path.join(logDir, config.logging.file.filename),
    maxsize: config.logging.file.maxSize,
    maxFiles: config.logging.file.maxFiles,
  }));
}

// Security-focused logging methods
logger.security = (message, meta = {}) => {
  logger.warn(`[SECURITY] ${message}`, { ...meta, security: true });
};

logger.hardware = (message, meta = {}) => {
  logger.info(`[HARDWARE] ${message}`, { ...meta, component: 'hardware' });
};

logger.crypto = (message, meta = {}) => {
  logger.info(`[CRYPTO] ${message}`, { ...meta, component: 'crypto' });
};

logger.websocket = (message, meta = {}) => {
  logger.info(`[WS] ${message}`, { ...meta, component: 'websocket' });
};

logger.api = (message, meta = {}) => {
  logger.http(`[API] ${message}`, { ...meta, component: 'api' });
};

module.exports = logger;
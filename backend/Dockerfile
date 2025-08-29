# Smashanger Backend Service
FROM node:18-alpine

# Install system dependencies
RUN apk add --no-cache \
    udev \
    eudev \
    dbus \
    python3 \
    make \
    g++ \
    linux-headers \
    && rm -rf /var/cache/apk/*

# Create app directory
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci --only=production && npm cache clean --force

# Create non-root user
RUN addgroup -g 1001 -S smashanger && \
    adduser -S smashanger -u 1001

# Copy application code
COPY --chown=smashanger:smashanger . .

# Create required directories
RUN mkdir -p logs data && \
    chown -R smashanger:smashanger logs data

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD node -e "require('http').get('http://localhost:8081/health', (res) => { \
        process.exit(res.statusCode === 200 ? 0 : 1) \
    }).on('error', () => process.exit(1))"

# Expose port
EXPOSE 8081

# Switch to non-root user
USER smashanger

# Environment variables
ENV NODE_ENV=production
ENV PORT=8081
ENV HOST=0.0.0.0
ENV LOG_LEVEL=info
ENV MOCK_HARDWARE=true

# Start command
CMD ["node", "server.js"]
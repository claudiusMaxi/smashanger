# 🐳 Smashanger Docker Deployment Guide

Complete containerized deployment solution for the Smashanger secure messaging system.

## 📋 Table of Contents

- [Quick Start](#quick-start)
- [System Requirements](#system-requirements)
- [Architecture Overview](#architecture-overview)
- [Deployment Environments](#deployment-environments)
- [Configuration](#configuration)
- [Monitoring & Logging](#monitoring--logging)
- [Security](#security)
- [Troubleshooting](#troubleshooting)
- [Advanced Usage](#advanced-usage)

## 🚀 Quick Start

### 1. Prerequisites Check

```bash
# Check if Docker and Docker Compose are installed
docker --version
docker-compose --version

# Ensure Docker daemon is running
docker info
```

### 2. Initial Setup

```bash
# Clone or navigate to project directory
cd smashanger

# Run initial setup
./scripts/setup.sh
```

### 3. Deploy Development Environment

```bash
# Deploy with mock hardware
./scripts/deploy.sh

# Or deploy with specific environment
./scripts/deploy.sh -e development
```

### 4. Access Applications

- **Frontend**: http://localhost:3000
- **Backend API**: http://localhost:8081
- **Health Check**: http://localhost:8081/health
- **API Documentation**: http://localhost:8081/api/docs (if enabled)

## 📋 System Requirements

### Minimum Requirements

| Component | Requirement |
|-----------|-------------|
| **OS** | Linux, macOS, Windows 10+ |
| **Docker** | 20.10+ |
| **Docker Compose** | 1.29+ or Docker Compose V2 |
| **Memory** | 2GB RAM available |
| **Storage** | 5GB free space |
| **CPU** | 2 cores recommended |

### Hardware Device (Optional)

| Component | Requirement |
|-----------|-------------|
| **MCU** | Seeed XIAO RP2350 |
| **Secure Element** | TROPIC01 (Mikroe Secure Click) |
| **Display** | GC9A01 Round Display |
| **Connection** | USB-C cable |

## 🏗️ Architecture Overview

### Container Architecture

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   Frontend      │    │    Backend      │    │     Redis       │
│   (Nginx)       │    │   (Node.js)     │    │   (Optional)    │
│                 │    │                 │    │                 │
│ • React App     │    │ • Express API   │    │ • Session Store │
│ • Static Assets │    │ • WebSocket     │    │ • Rate Limiting │
│ • Reverse Proxy │    │ • Hardware Comm │    │ • Caching       │
└─────────────────┘    └─────────────────┘    └─────────────────┘
        │                        │                        │
        └────────────┬───────────┴──────────┬─────────────┘
                     │                      │
         ┌─────────────────┐    ┌─────────────────┐
         │   Monitoring    │    │    Hardware     │
         │                 │    │                 │
         │ • Prometheus    │    │ • USB Device    │
         │ • Grafana       │    │ • /dev/ttyACM0  │
         │ • Alerting      │    │ • Mock Mode     │
         └─────────────────┘    └─────────────────┘
```

### Network Configuration

- **Internal Network**: `smashanger-network` (bridge)
- **Port Mappings**:
  - Frontend: `3000:80`
  - Backend: `8081:8081`  
  - Prometheus: `9090:9090` (monitoring profile)
  - Grafana: `3001:3000` (monitoring profile)

## 🌍 Deployment Environments

### Development Environment

```bash
./scripts/deploy.sh -e development
```

**Features:**
- Hot reload for frontend and backend
- Mock hardware mode enabled
- Verbose logging
- Development tools included
- Volume mounts for live editing

**Services:**
- Frontend (React dev server)
- Backend (nodemon with auto-restart)
- Redis (session storage)

### Staging Environment

```bash
./scripts/deploy.sh -e staging
```

**Features:**
- Production-like environment
- Monitoring stack enabled
- Real hardware support
- Performance optimization
- Error tracking

**Services:**
- Frontend (Nginx + built assets)
- Backend (production Node.js)
- Redis (persistence enabled)
- Prometheus (metrics collection)
- Grafana (dashboards)

### Production Environment

```bash
./scripts/deploy.sh -e production -f
```

**Features:**
- Optimized builds
- SSL/TLS termination
- Security headers
- Log aggregation
- Health monitoring
- Auto-restart policies

**Services:**
- All staging services
- Nginx reverse proxy
- SSL certificate management
- Log rotation
- Automated backups

## ⚙️ Configuration

### Environment Variables (.env)

```bash
# Application Environment
NODE_ENV=production
COMPOSE_PROJECT_NAME=smashanger

# Backend Configuration
BACKEND_PORT=8081
BACKEND_HOST=0.0.0.0
LOG_LEVEL=info
MOCK_HARDWARE=true
CORS_ORIGIN=http://localhost:3000

# Hardware Configuration
HARDWARE_PORT=/dev/ttyACM0
HARDWARE_BAUDRATE=115200

# Security Configuration
JWT_SECRET=your-secret-key-change-in-production
SESSION_SECRET=your-session-secret-change-in-production

# Redis Configuration
REDIS_PASSWORD=smashanger123

# Monitoring Configuration
GRAFANA_PASSWORD=admin123
```

### Docker Compose Profiles

| Profile | Services | Use Case |
|---------|----------|----------|
| **default** | frontend, backend, redis | Basic deployment |
| **monitoring** | + prometheus, grafana | Metrics & dashboards |
| **production** | + nginx-proxy, ssl | Production deployment |

### Hardware Integration

#### Mock Hardware Mode (Default)
```bash
export MOCK_HARDWARE=true
./scripts/deploy.sh
```

#### Real Hardware Mode
```bash
export MOCK_HARDWARE=false
export HARDWARE_PORT=/dev/ttyACM0

# Add device mapping to docker-compose.yml
docker-compose down
docker-compose up -d
```

## 📊 Monitoring & Logging

### Prometheus Metrics

Access: http://localhost:9090

**Available Metrics:**
- HTTP request counts and durations
- WebSocket connections
- Hardware communication status
- Memory and CPU usage
- Error rates

### Grafana Dashboards

Access: http://localhost:3001
- **Username**: admin
- **Password**: admin123 (change in production)

**Pre-configured Dashboards:**
- System Overview
- API Performance
- Hardware Communication
- Security Events
- Error Analysis

### Log Management

```bash
# View all logs
docker-compose logs -f

# View specific service logs
docker-compose logs -f smashanger-backend
docker-compose logs -f smashanger-frontend

# Export logs for analysis
docker-compose logs > smashanger-logs.txt
```

### Health Checks

All containers include health checks:

```bash
# Check container health
docker-compose ps

# Manual health check
curl http://localhost:8081/health
```

## 🔒 Security

### Container Security

- **Non-root users** in all containers
- **Read-only filesystems** where possible
- **Minimal base images** (Alpine Linux)
- **Security scanning** with `docker scan`
- **Secret management** via environment variables

### Network Security

- **Internal networks** for service communication
- **Firewall rules** restrict external access
- **TLS encryption** for production traffic
- **Rate limiting** on API endpoints

### Data Security

- **Encrypted volumes** for sensitive data
- **Secure secret storage**
- **Regular security updates**
- **Backup encryption**

### Security Scanning

```bash
# Scan images for vulnerabilities
docker scan smashanger-backend
docker scan smashanger-frontend

# Update base images
./scripts/deploy.sh -p -f
```

## 🛠️ Troubleshooting

### Common Issues

#### 1. Container Won't Start

```bash
# Check container status
docker-compose ps

# View container logs
docker-compose logs smashanger-backend

# Check resource usage
docker stats
```

#### 2. Hardware Device Not Detected

```bash
# Check device exists
ls -la /dev/ttyACM*

# Check permissions
sudo chmod 666 /dev/ttyACM0

# Add user to dialout group
sudo usermod -a -G dialout $USER
```

#### 3. Port Already in Use

```bash
# Find process using port
sudo lsof -i :8081

# Kill process
sudo kill -9 <PID>

# Or use different port
export BACKEND_PORT=8082
```

#### 4. Docker Permission Denied

```bash
# Add user to docker group
sudo usermod -aG docker $USER

# Restart session
newgrp docker
```

#### 5. WebSocket Connection Failed

```bash
# Check nginx configuration
docker-compose exec smashanger-frontend cat /etc/nginx/conf.d/default.conf

# Test WebSocket manually
wscat -c ws://localhost:8081/ws
```

### Debug Mode

```bash
# Enable debug logging
export LOG_LEVEL=debug
export DEBUG=*
docker-compose up -d

# Access container shell
docker-compose exec smashanger-backend sh
```

### Reset Everything

```bash
# Stop all containers
docker-compose down -v

# Remove all containers and volumes
docker-compose down -v --remove-orphans

# Clean up images
docker system prune -a

# Fresh deployment
./scripts/deploy.sh -f
```

## 🚀 Advanced Usage

### Custom Build Arguments

```bash
# Build with specific Node version
docker-compose build --build-arg NODE_VERSION=18.17.0

# Build for different architecture
docker-compose build --build-arg TARGETARCH=arm64
```

### Scaling Services

```bash
# Scale backend service
docker-compose up -d --scale smashanger-backend=3

# Load balance with nginx
# (requires nginx configuration update)
```

### Backup and Restore

```bash
# Backup volumes
docker run --rm -v smashanger-backend-data:/data -v $(pwd):/backup \
  alpine tar czf /backup/backup.tar.gz -C /data .

# Restore volumes
docker run --rm -v smashanger-backend-data:/data -v $(pwd):/backup \
  alpine tar xzf /backup/backup.tar.gz -C /data
```

### Development Workflow

```bash
# Development with live reload
docker-compose -f docker-compose.yml -f docker-compose.dev.yml up -d

# Run tests in container
docker-compose exec smashanger-backend npm test
docker-compose exec smashanger-frontend npm test

# Install new dependencies
docker-compose exec smashanger-backend npm install <package>
docker-compose restart smashanger-backend
```

### Production Deployment

```bash
# 1. Build production images
./scripts/deploy.sh -e production -f

# 2. Setup SSL certificates
cp your-cert.pem nginx/certs/cert.pem
cp your-key.pem nginx/certs/key.pem

# 3. Configure environment
export MOCK_HARDWARE=false
export NODE_ENV=production

# 4. Deploy with monitoring
./scripts/deploy.sh -e production

# 5. Verify deployment
curl -k https://localhost/health
```

### CI/CD Integration

```yaml
# Example GitHub Actions workflow
name: Deploy Smashanger
on:
  push:
    branches: [main]

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - name: Setup and Deploy
        run: |
          ./scripts/setup.sh
          ./scripts/deploy.sh -e production -f
```

## 📞 Support

### Getting Help

1. **Check logs**: `docker-compose logs -f`
2. **Review health**: `curl http://localhost:8081/health`
3. **Verify configuration**: Check `.env` file
4. **Hardware check**: Ensure device permissions
5. **Network test**: Test WebSocket connectivity

### Useful Commands

```bash
# Container management
docker-compose up -d              # Start services
docker-compose down               # Stop services
docker-compose restart <service>  # Restart service
docker-compose exec <service> sh  # Access container

# Monitoring
docker-compose ps                 # Service status
docker-compose logs -f            # Follow logs
docker stats                      # Resource usage
docker system df                  # Disk usage

# Cleanup
docker system prune               # Clean unused resources
docker volume prune               # Clean unused volumes
docker image prune -a             # Clean unused images
```

The containerized deployment provides a complete, scalable, and secure foundation for running the Smashanger secure messaging system! 🐳🔒
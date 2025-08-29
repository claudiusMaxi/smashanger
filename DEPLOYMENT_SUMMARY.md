# 🐳 Smashanger Containerized Deployment - Complete Setup

**Everything is now containerized and ready for easy deployment!**

## 📦 What's Been Containerized

### ✅ **Complete Docker Solution**

1. **Backend Service Container**
   - Node.js 18 Alpine base
   - Express API server with WebSocket support
   - Hardware communication service
   - Crypto operations with security modes
   - Health checks and monitoring

2. **Frontend Application Container**
   - Multi-stage build (Node.js → Nginx)
   - React app with TypeScript
   - Production-optimized Nginx configuration
   - Reverse proxy for API and WebSocket

3. **Supporting Services**
   - Redis for session storage
   - Prometheus for metrics collection
   - Grafana for monitoring dashboards
   - Nginx reverse proxy for production

### 🔧 **Orchestration & Management**

- **Docker Compose** with multiple environments
- **Deployment scripts** with automated setup
- **Environment management** with .env configuration
- **Health checks** and restart policies
- **Volume management** for persistent data
- **Network security** with internal communication

## 🚀 Quick Deployment Guide

### **Step 1: Initial Setup**
```bash
# Clone/navigate to project
cd smashanger

# Run setup script (checks Docker, creates config)
./scripts/setup.sh
```

### **Step 2: Choose Deployment Method**

#### **Option A: Using Scripts (Recommended)**
```bash
# Development environment
./scripts/deploy.sh

# Production environment
./scripts/deploy.sh -e production -f
```

#### **Option B: Using Makefile**
```bash
# Development
make dev

# Production
make deploy-prod
```

#### **Option C: Manual Docker Compose**
```bash
# Development
docker-compose up -d

# Production with monitoring
COMPOSE_PROFILES=production,monitoring docker-compose up -d
```

### **Step 3: Access Applications**

| Service | Development | Production |
|---------|-------------|------------|
| **Frontend** | http://localhost:3000 | https://localhost |
| **Backend API** | http://localhost:8081 | https://localhost/api |
| **Health Check** | http://localhost:8081/health | https://localhost/health |
| **Monitoring** | http://localhost:3001 | https://localhost:3001 |

## 🎯 Deployment Environments

### **Development** (`make dev`)
- Hot reload enabled
- Mock hardware mode
- Debug logging
- Development tools included
- Volume mounts for live editing

### **Staging** (`./scripts/deploy.sh -e staging`)
- Production-like build
- Real hardware support
- Monitoring enabled
- Performance optimization

### **Production** (`./scripts/deploy.sh -e production`)
- Optimized builds
- SSL/TLS termination
- Security headers
- Monitoring & alerting
- Automated backups

## 📊 Container Architecture

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   Frontend      │    │    Backend      │    │   Monitoring    │
│   (React/Nginx) │◄──►│   (Node.js)     │◄──►│ (Prometheus/    │
│                 │    │                 │    │  Grafana)       │
│ Port: 3000      │    │ Port: 8081      │    │ Ports: 9090,    │
│                 │    │                 │    │        3001     │
└─────────────────┘    └─────────────────┘    └─────────────────┘
         │                       │                       │
         └───────────────────────┼───────────────────────┘
                                 │
                    ┌─────────────────┐
                    │    Hardware     │
                    │  (USB Device)   │
                    │ /dev/ttyACM0    │
                    │ (or Mock Mode)  │
                    └─────────────────┘
```

## ⚙️ Configuration Files Created

### **Docker Files**
- `backend/Dockerfile` - Backend service container
- `app/Dockerfile` - Frontend application container
- `docker-compose.yml` - Main orchestration
- `docker-compose.dev.yml` - Development overrides

### **Configuration**
- `.env.example` - Environment template
- `nginx.conf` - Frontend reverse proxy config
- Monitoring configs for Prometheus/Grafana

### **Scripts**
- `scripts/setup.sh` - Initial environment setup
- `scripts/deploy.sh` - Automated deployment
- `Makefile` - Convenient command shortcuts

## 🔐 Security Features

### **Container Security**
- Non-root users in all containers
- Minimal Alpine Linux base images
- Read-only filesystems where possible
- Health checks and restart policies

### **Network Security**
- Internal Docker network isolation
- Reverse proxy with security headers
- SSL/TLS support for production
- Rate limiting on API endpoints

### **Data Security**
- Encrypted volume storage
- Secure environment variable management
- Regular security updates
- Backup encryption support

## 🛠️ Management Commands

### **Daily Operations**
```bash
make help          # Show all available commands
make status        # Check container status
make logs          # View all logs
make health        # Check service health
```

### **Maintenance**
```bash
make clean         # Clean up containers/volumes
make update        # Update dependencies
make backup        # Create data backup
make restart       # Restart all services
```

### **Development**
```bash
make shell-backend   # Access backend container
make logs-backend    # View backend logs only
make build          # Rebuild all images
```

## 📈 Monitoring & Observability

### **Prometheus Metrics** (Port 9090)
- HTTP request metrics
- WebSocket connection counts
- Hardware communication status
- System resource usage
- Custom business metrics

### **Grafana Dashboards** (Port 3001)
- System overview dashboard
- API performance metrics
- Hardware communication status
- Security event monitoring
- Error rate analysis

### **Centralized Logging**
```bash
# View all service logs
docker-compose logs -f

# Export logs for analysis
docker-compose logs > system-logs.txt
```

## 🔄 Hardware Integration

### **Mock Hardware Mode (Default)**
```bash
export MOCK_HARDWARE=true
make dev
```
- Perfect for development
- No physical hardware required
- Simulates all crypto operations

### **Real Hardware Mode**
```bash
export MOCK_HARDWARE=false
export HARDWARE_PORT=/dev/ttyACM0
make deploy ENV=production
```
- Connects to physical device
- Full TROPIC01 integration
- Hardware-backed security

## 🆘 Troubleshooting Made Easy

### **Quick Diagnostics**
```bash
make status        # Check if containers are running
make health        # Test service health
docker-compose ps  # Detailed container status
```

### **Common Fixes**
```bash
# Hardware device not found
sudo chmod 666 /dev/ttyACM0
sudo usermod -a -G dialout $USER

# Port conflicts
export BACKEND_PORT=8082
export FRONTEND_PORT=3001

# Permission issues
sudo usermod -aG docker $USER
newgrp docker
```

### **Reset Everything**
```bash
make clean         # Clean containers/volumes
./scripts/setup.sh # Re-run setup
make dev           # Fresh deployment
```

## 🎉 **You're All Set!**

The complete Smashanger system is now containerized with:

✅ **Production-ready containers**  
✅ **Multiple deployment environments**  
✅ **Automated setup and deployment scripts**  
✅ **Monitoring and observability**  
✅ **Security best practices**  
✅ **Hardware integration support**  
✅ **Comprehensive documentation**  

### **Get Started Now:**

```bash
# Quick start (5 minutes to running system)
cd smashanger
./scripts/setup.sh
make dev

# Access your secure messaging system
open http://localhost:3000
```

**Perfect for:**
- Local development
- Team collaboration
- Staging environments
- Production deployment
- CI/CD integration
- Cloud deployment (AWS, GCP, Azure)

The entire system is now **cloud-ready**, **scalable**, and **easy to deploy anywhere**! 🚀🔒
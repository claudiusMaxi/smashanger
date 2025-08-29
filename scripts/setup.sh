#!/bin/bash

# Smashanger Initial Setup Script
# Prepares the environment for first-time deployment

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

# Configuration
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

print_banner() {
    echo -e "${BLUE}"
    cat << "EOF"
   _____ __  __          _____ _    _          _   _  _____ ______ _____  
  / ____|  \/  |   /\   / ____| |  | |   /\   | \ | |/ ____|  ____|  __ \ 
 | (___ | \  / |  /  \ | (___ | |__| |  /  \  |  \| | |  __| |__  | |__) |
  \___ \| |\/| | / /\ \ \___ \|  __  | / /\ \ | . ` | | |_ |  __| |  _  / 
  ____) | |  | |/ ____ \____) | |  | |/ ____ \| |\  | |__| | |____| | \ \ 
 |_____/|_|  |_/_/    \_\_____/|_|  |_/_/    \_\_| \_|\_____|______|_|  \_\
                                                                          
EOF
    echo -e "${NC}"
    echo "🔐 Hardware-Backed Secure Messaging System"
    echo "🐳 Docker Setup and Configuration"
    echo
}

check_system_requirements() {
    log_info "Checking system requirements..."
    
    local errors=0
    
    # Check Docker
    if command -v docker &> /dev/null; then
        local docker_version=$(docker --version | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -1)
        log_success "Docker: $docker_version"
        
        # Check if Docker daemon is running
        if docker info &> /dev/null; then
            log_success "Docker daemon: Running"
        else
            log_error "Docker daemon: Not running"
            errors=$((errors + 1))
        fi
    else
        log_error "Docker: Not installed"
        errors=$((errors + 1))
    fi
    
    # Check Docker Compose
    if command -v docker-compose &> /dev/null; then
        local compose_version=$(docker-compose --version | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -1)
        log_success "Docker Compose: $compose_version"
    elif docker compose version &> /dev/null; then
        local compose_version=$(docker compose version | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -1)
        log_success "Docker Compose (plugin): $compose_version"
    else
        log_error "Docker Compose: Not installed"
        errors=$((errors + 1))
    fi
    
    if [ $errors -gt 0 ]; then
        log_error "$errors critical requirements not met"
        return 1
    fi
    
    return 0
}

setup_environment_files() {
    log_info "Setting up environment files..."
    
    cd "$PROJECT_ROOT"
    
    # Create .env file
    if [ ! -f ".env" ]; then
        log_info "Creating .env file from template..."
        cp .env.example .env
        log_success ".env file created"
        log_warning "Please review and update .env file with your settings"
    else
        log_info ".env file already exists"
    fi
}

show_next_steps() {
    echo
    log_success "🎉 Setup completed successfully!"
    echo
    log_info "Next steps:"
    echo
    echo "1. Review and update configuration:"
    echo "   ${BLUE}nano .env${NC}"
    echo
    echo "2. Deploy the development environment:"
    echo "   ${BLUE}./scripts/deploy.sh${NC}"
    echo
    echo "3. Access the applications:"
    echo "   • Frontend: http://localhost:3000"
    echo "   • Backend API: http://localhost:8081"
    echo "   • API Health: http://localhost:8081/health"
    echo
    echo "4. For production deployment:"
    echo "   ${BLUE}./scripts/deploy.sh -e production${NC}"
    echo
    echo "5. Monitor logs:"
    echo "   ${BLUE}docker-compose logs -f${NC}"
    echo
}

main() {
    print_banner
    
    cd "$PROJECT_ROOT"
    
    if ! check_system_requirements; then
        log_error "System requirements check failed"
        echo
        log_info "Please install missing dependencies and run setup again"
        exit 1
    fi
    
    setup_environment_files
    show_next_steps
}

main "$@"
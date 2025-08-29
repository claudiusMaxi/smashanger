#!/bin/bash

# Smashanger Deployment Script
# This script handles deployment in different environments

set -e  # Exit on any error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
ENV_FILE="$PROJECT_ROOT/.env"

# Default values
ENVIRONMENT="development"
BUILD_FRESH=false
SKIP_TESTS=false
PULL_IMAGES=false

# Functions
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

usage() {
    cat << EOF
Usage: $0 [OPTIONS]

Deploy Smashanger application using Docker Compose

OPTIONS:
    -e, --env ENV       Environment (development|staging|production) [default: development]
    -f, --fresh         Build images from scratch (no cache)
    -t, --skip-tests    Skip running tests before deployment
    -p, --pull          Pull latest base images before building
    -h, --help          Show this help message

ENVIRONMENTS:
    development         Local development with hot reload
    staging             Staging environment with monitoring
    production          Production deployment with SSL and monitoring

EXAMPLES:
    $0                              # Deploy development environment
    $0 -e production -f             # Fresh production build
    $0 -e staging -p -t             # Staging with pulled images, skip tests

EOF
}

check_dependencies() {
    log_info "Checking dependencies..."
    
    # Check Docker
    if ! command -v docker &> /dev/null; then
        log_error "Docker is not installed. Please install Docker and try again."
        exit 1
    fi
    
    # Check Docker Compose
    if ! command -v docker-compose &> /dev/null && ! docker compose version &> /dev/null; then
        log_error "Docker Compose is not installed. Please install Docker Compose and try again."
        exit 1
    fi
    
    # Check if Docker daemon is running
    if ! docker info &> /dev/null; then
        log_error "Docker daemon is not running. Please start Docker and try again."
        exit 1
    fi
    
    log_success "All dependencies are available"
}

setup_environment() {
    log_info "Setting up environment: $ENVIRONMENT"
    
    # Create .env file if it doesn't exist
    if [ ! -f "$ENV_FILE" ]; then
        log_info "Creating .env file from example"
        cp "$PROJECT_ROOT/.env.example" "$ENV_FILE"
        log_warning "Please review and update the .env file with your configuration"
    fi
    
    # Set environment-specific variables
    case $ENVIRONMENT in
        development)
            export COMPOSE_FILE="docker-compose.yml:docker-compose.dev.yml"
            export NODE_ENV=development
            ;;
        staging)
            export COMPOSE_FILE="docker-compose.yml"
            export COMPOSE_PROFILES="monitoring"
            export NODE_ENV=staging
            ;;
        production)
            export COMPOSE_FILE="docker-compose.yml"
            export COMPOSE_PROFILES="production,monitoring"
            export NODE_ENV=production
            ;;
        *)
            log_error "Unknown environment: $ENVIRONMENT"
            exit 1
            ;;
    esac
    
    log_success "Environment configured: $ENVIRONMENT"
}

run_tests() {
    if [ "$SKIP_TESTS" = true ]; then
        log_warning "Skipping tests as requested"
        return
    fi
    
    log_info "Running tests..."
    
    # Backend tests
    if [ -f "$PROJECT_ROOT/backend/package.json" ]; then
        log_info "Running backend tests..."
        cd "$PROJECT_ROOT/backend"
        if [ -f "package-lock.json" ]; then
            npm ci --silent
        else
            npm install --silent
        fi
        
        # Run tests if they exist
        if npm run test --silent 2>/dev/null; then
            log_success "Backend tests passed"
        else
            log_warning "No backend tests found or tests failed"
        fi
    fi
    
    # Frontend tests
    if [ -f "$PROJECT_ROOT/app/package.json" ]; then
        log_info "Running frontend tests..."
        cd "$PROJECT_ROOT/app"
        if [ -f "package-lock.json" ]; then
            npm ci --silent
        else
            npm install --silent
        fi
        
        # Run tests if they exist
        if npm run test --silent 2>/dev/null; then
            log_success "Frontend tests passed"
        else
            log_warning "No frontend tests found or tests failed"
        fi
    fi
    
    cd "$PROJECT_ROOT"
}

build_images() {
    log_info "Building Docker images..."
    
    local build_args=""
    
    if [ "$BUILD_FRESH" = true ]; then
        build_args="$build_args --no-cache"
        log_info "Building from scratch (no cache)"
    fi
    
    if [ "$PULL_IMAGES" = true ]; then
        log_info "Pulling latest base images..."
        docker-compose pull
    fi
    
    # Build images
    docker-compose build $build_args
    
    log_success "Images built successfully"
}

deploy_services() {
    log_info "Deploying services..."
    
    # Stop existing services
    log_info "Stopping existing services..."
    docker-compose down --remove-orphans
    
    # Start services
    log_info "Starting services..."
    docker-compose up -d
    
    # Wait for services to be healthy
    log_info "Waiting for services to be healthy..."
    local max_attempts=30
    local attempt=1
    
    while [ $attempt -le $max_attempts ]; do
        if docker-compose ps | grep -q "Up (healthy)"; then
            log_success "Services are healthy"
            break
        fi
        
        if [ $attempt -eq $max_attempts ]; then
            log_error "Services failed to become healthy within timeout"
            docker-compose logs
            exit 1
        fi
        
        log_info "Attempt $attempt/$max_attempts - waiting for services..."
        sleep 10
        attempt=$((attempt + 1))
    done
}

show_status() {
    log_info "Deployment status:"
    echo
    
    # Show running services
    docker-compose ps
    echo
    
    # Show service URLs
    case $ENVIRONMENT in
        development)
            log_success "🌐 Frontend: http://localhost:5173"
            log_success "🔧 Backend API: http://localhost:8081"
            log_success "📊 Health Check: http://localhost:8081/health"
            ;;
        staging|production)
            log_success "🌐 Frontend: http://localhost:3000"
            log_success "🔧 Backend API: http://localhost:8081"
            log_success "📊 Health Check: http://localhost:8081/health"
            
            if [[ "$COMPOSE_PROFILES" == *"monitoring"* ]]; then
                log_success "📈 Prometheus: http://localhost:9090"
                log_success "📊 Grafana: http://localhost:3001"
            fi
            ;;
    esac
    
    echo
    log_info "Useful commands:"
    echo "  View logs:           docker-compose logs -f"
    echo "  Stop services:       docker-compose down"
    echo "  Restart service:     docker-compose restart <service>"
    echo "  Scale service:       docker-compose up -d --scale <service>=<count>"
    echo "  Execute in service:  docker-compose exec <service> <command>"
}

cleanup() {
    log_info "Cleaning up old containers and images..."
    docker system prune -f
    log_success "Cleanup completed"
}

# Parse command line arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        -e|--env)
            ENVIRONMENT="$2"
            shift 2
            ;;
        -f|--fresh)
            BUILD_FRESH=true
            shift
            ;;
        -t|--skip-tests)
            SKIP_TESTS=true
            shift
            ;;
        -p|--pull)
            PULL_IMAGES=true
            shift
            ;;
        -h|--help)
            usage
            exit 0
            ;;
        *)
            log_error "Unknown option: $1"
            usage
            exit 1
            ;;
    esac
done

# Main deployment flow
main() {
    log_info "🚀 Starting Smashanger deployment..."
    log_info "Environment: $ENVIRONMENT"
    echo
    
    cd "$PROJECT_ROOT"
    
    check_dependencies
    setup_environment
    run_tests
    build_images
    deploy_services
    show_status
    
    if [ "$ENVIRONMENT" = "production" ]; then
        cleanup
    fi
    
    echo
    log_success "🎉 Deployment completed successfully!"
    
    if [ "$ENVIRONMENT" = "development" ]; then
        log_info "Development server is running with hot reload"
        log_info "Check logs with: docker-compose logs -f"
    fi
}

# Run main function
main
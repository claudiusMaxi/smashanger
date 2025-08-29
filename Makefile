# Smashanger Project Makefile
# Convenient commands for development and deployment

.PHONY: help setup dev build deploy test clean logs status

# Default target
.DEFAULT_GOAL := help

# Colors for output
BLUE := \033[0;34m
GREEN := \033[0;32m
YELLOW := \033[1;33m
RED := \033[0;31m
NC := \033[0m

help: ## Show this help message
	@echo "$(BLUE)🔐 Smashanger - Hardware-Backed Secure Messaging$(NC)"
	@echo "$(BLUE)================================================$(NC)"
	@echo ""
	@echo "$(GREEN)Available targets:$(NC)"
	@awk 'BEGIN {FS = ":.*?## "} /^[a-zA-Z_-]+:.*?## / {printf "  $(YELLOW)%-15s$(NC) %s\n", $$1, $$2}' $(MAKEFILE_LIST)

setup: ## Run initial setup
	@echo "$(BLUE)[SETUP]$(NC) Running initial project setup..."
	./scripts/setup.sh

dev: ## Start development environment
	@echo "$(BLUE)[DEV]$(NC) Starting development environment..."
	./scripts/deploy.sh -e development

build: ## Build all Docker images
	@echo "$(BLUE)[BUILD]$(NC) Building Docker images..."
	docker-compose build --parallel

deploy: ## Deploy to specified environment (ENV=dev|staging|prod)
	@echo "$(BLUE)[DEPLOY]$(NC) Deploying to $(or $(ENV),development) environment..."
	./scripts/deploy.sh -e $(or $(ENV),development)

deploy-prod: ## Deploy to production with fresh build
	@echo "$(BLUE)[DEPLOY]$(NC) Deploying to production..."
	./scripts/deploy.sh -e production -f

start: ## Start services
	@echo "$(BLUE)[START]$(NC) Starting services..."
	docker-compose up -d

stop: ## Stop services
	@echo "$(BLUE)[STOP]$(NC) Stopping services..."
	docker-compose down

restart: ## Restart services
	@echo "$(BLUE)[RESTART]$(NC) Restarting services..."
	docker-compose restart

logs: ## View container logs
	@echo "$(BLUE)[LOGS]$(NC) Showing container logs..."
	docker-compose logs -f

status: ## Show container status
	@echo "$(BLUE)[STATUS]$(NC) Container status:"
	docker-compose ps

health: ## Check service health
	@echo "$(BLUE)[HEALTH]$(NC) Checking service health..."
	@curl -s http://localhost:8081/health || echo "$(RED)Backend health check failed$(NC)"

clean: ## Clean up containers and volumes
	@echo "$(YELLOW)[CLEAN]$(NC) Cleaning up containers and volumes..."
	docker-compose down -v --remove-orphans
	docker system prune -f
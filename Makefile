.PHONY: dev db migrate seed test build clean setup pgadmin install-hooks lint-podman lint-gates

dev: db
	@echo "Waiting for database..."
	@until podman exec heear-db pg_isready -U heear -d heear_editor > /dev/null 2>&1; do sleep 1; done
	@echo "Database ready. Starting dev servers..."
	npm run dev

db:
	podman-compose up -d db

migrate:
	npm run migrate -w apps/api

seed:
	npm run seed -w apps/api

test:
	npm test

build:
	npm run build

clean:
	podman-compose down -v
	rm -rf node_modules apps/*/node_modules packages/*/node_modules
	rm -rf apps/*/dist packages/*/dist

setup: db
	@echo "Waiting for database..."
	@until podman exec heear-db pg_isready -U heear -d heear_editor > /dev/null 2>&1; do sleep 1; done
	npm install
	$(MAKE) migrate
	$(MAKE) seed
	@echo "Setup complete. Run 'make dev' to start."

pgadmin:
	podman-compose --profile tools up -d pgadmin

install-hooks:
	@bash scripts/install-hooks.sh

lint-podman:
	@bash scripts/check-podman.sh

lint-gates:
	@bash scripts/check-podman.sh
	@bash scripts/check-auth-gates.sh

# HEEAR Editor

Hierarchical content management and editing platform for the HEEAR 3.0 Unified Capability Model.

## Prerequisites

- Node.js >= 20
- [Podman](https://podman.io/) + podman-compose (for PostgreSQL)
- npm

```bash
# macOS install
brew install podman podman-compose
podman machine init && podman machine start
```

## Getting Started

```bash
# 1. Clone and configure
cp .env.example .env

# 2. Install git hooks (required after cloning)
make install-hooks

# 3. Install deps, start DB, run migrations, seed data
make setup

# 4. Start dev servers
make dev
```

- **Web**: http://localhost:5173
- **API**: http://localhost:3000
- **API Docs**: http://localhost:3000/docs

## Seed Data

The `seed-data/` directory contains canonical Excel workbooks that populate the database:

- `heear_enduser_business_processes_v25_7.xlsx` — HEEAR 3.0 model (hierarchy + leaf entities)
- `heear_sme_review_kit_v16_0.xlsx` — SME review kit (sections A-L per OC)
- `heear_oc_id_reconciliation_map.xlsx` — OC slug validation reference (optional)

`make seed` parses these files and upserts all data. It is idempotent — safe to re-run against an already-seeded database. It runs automatically as part of `make setup`.

## Makefile Targets

| Target | Description |
|--------|-------------|
| `make install-hooks` | Install git pre-commit hooks (required after cloning) |
| `make dev` | Start DB + API + Web dev servers |
| `make db` | Start PostgreSQL container only |
| `make migrate` | Run database migrations |
| `make seed` | Seed database from canonical Excel workbooks |
| `make test` | Run test suite |
| `make build` | Build all packages |
| `make clean` | Remove containers, volumes, and node_modules |
| `make setup` | Full setup: install, migrate, seed |
| `make lint-podman` | Verify no prohibited container tool references |
| `make pgadmin` | Start pgAdmin UI at http://localhost:5050 |

## Project Structure

```
heear-editor/
├── apps/
│   ├── api/          # Fastify backend
│   └── web/          # React + Vite frontend
├── packages/
│   └── shared/       # Zod schemas and shared types
├── seed-data/        # Canonical Excel workbooks
├── scripts/          # Git hooks and policy checks
├── podman-compose.yml
└── Makefile
```

## Auth

Local development uses `AUTH_BYPASS=true` which injects a hardcoded admin user. Production targets Ellucian SAML SSO.

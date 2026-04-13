#!/usr/bin/env bash
# Pre-commit hook composition. Runs every lint gate; any failure aborts
# the commit. Kept as a tiny dispatch so individual gates can be invoked
# standalone via `make lint-gates` on CI.

set -e

dir="$(git rev-parse --show-toplevel)"

bash "$dir/scripts/check-podman.sh"
bash "$dir/scripts/check-auth-gates.sh"

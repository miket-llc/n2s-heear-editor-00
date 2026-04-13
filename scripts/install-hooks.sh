#!/usr/bin/env bash
# Run once after cloning: make install-hooks

if [ ! -d .git ]; then
  echo "No .git directory found. Initialize git first: git init"
  exit 1
fi

mkdir -p .git/hooks
cp scripts/pre-commit.sh .git/hooks/pre-commit
chmod +x .git/hooks/pre-commit
chmod +x scripts/check-podman.sh scripts/check-auth-gates.sh scripts/pre-commit.sh
echo "  Git hooks installed (podman + auth gates)"

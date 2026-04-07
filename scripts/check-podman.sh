#!/usr/bin/env bash
# Enforces Podman-only policy. This project never uses the prohibited container tool.
# Any affirmative reference in tracked files fails this check.

VIOLATIONS=$(grep -rn \
  --include="*.yml" \
  --include="*.yaml" \
  --include="*.ts" \
  --include="*.tsx" \
  --include="*.js" \
  --include="*.json" \
  --include="*.md" \
  --include="Makefile" \
  --include="*.sh" \
  --include="*.env*" \
  "docker" . \
  | grep -iv "not docker\|no docker\|never docker\|never been docker\|will never be docker\|failed the brief\|podman.*not.*docker\|not.*docker-compose\|prohibition\|check-podman\|this project\|prohibited container tool" \
  | grep -v "^Binary\|^./.git/\|node_modules\|.next\|dist/\|build/\|.claude/")

if [ -n "$VIOLATIONS" ]; then
  echo ""
  echo "  PODMAN POLICY VIOLATION"
  echo "    This project uses Podman exclusively."
  echo "    Offending references:"
  echo ""
  echo "$VIOLATIONS"
  echo ""
  echo "    Fix: replace with 'podman' / 'podman-compose'."
  echo ""
  exit 1
fi

echo "  Podman policy clean"
exit 0

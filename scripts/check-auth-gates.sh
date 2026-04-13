#!/usr/bin/env bash
# R-10 — regression fence for the auth surface.
#
# 1. DEV_ADMIN_USER must appear only in apps/api/src/plugins/auth.ts.
#    It is the hardcoded session identity for AUTH_BYPASS=true; any other
#    reference to it has probably leaked the bypass user into a code path
#    that must not depend on it.
#
# 2. AUTH_BYPASS=true must not appear anywhere under apps/web/. The web
#    app has no business toggling the server-side bypass flag; if someone
#    added it to .env, a dev script, or a test fixture there, that is a
#    regression waiting to happen.

set -euo pipefail

fail=0

# --- DEV_ADMIN_USER scoping ----------------------------------------------
dev_admin_hits=$(grep -rn "DEV_ADMIN_USER" \
    --include="*.ts" --include="*.tsx" --include="*.js" \
    --include="*.sh" --include="*.yml" --include="*.yaml" \
    --include="Makefile" \
    apps/ packages/ scripts/ 2>/dev/null || true)

offending_admin=$(echo "$dev_admin_hits" \
    | grep -v "^$" \
    | grep -v "^apps/api/src/plugins/auth.ts:" \
    | grep -v "^apps/api/dist/" \
    | grep -v "^scripts/check-auth-gates.sh:" || true)

if [ -n "$offending_admin" ]; then
    echo ""
    echo "  AUTH GATE VIOLATION: DEV_ADMIN_USER referenced outside auth.ts"
    echo ""
    echo "$offending_admin"
    echo ""
    echo "  Fix: remove the reference or refactor the caller to read"
    echo "       request.user (which auth.ts already populates)."
    echo ""
    fail=1
fi

# --- AUTH_BYPASS=true in apps/web ----------------------------------------
web_bypass_hits=$(grep -rn "AUTH_BYPASS[= ]*.\?true" \
    --include="*.ts" --include="*.tsx" --include="*.js" \
    --include="*.env*" \
    apps/web/ 2>/dev/null || true)

if [ -n "$web_bypass_hits" ]; then
    echo ""
    echo "  AUTH GATE VIOLATION: AUTH_BYPASS=true appears under apps/web/"
    echo ""
    echo "$web_bypass_hits"
    echo ""
    echo "  Fix: AUTH_BYPASS is a server-side flag. The web app must not"
    echo "       depend on it — use real session login."
    echo ""
    fail=1
fi

if [ $fail -ne 0 ]; then
    exit 1
fi

echo "  Auth gates clean"
exit 0

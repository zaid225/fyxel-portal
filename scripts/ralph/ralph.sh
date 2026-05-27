#!/usr/bin/env bash
# Ralph for nexvert-portal — wraps the shared scripts/ralph-v2/ralph.sh.
#
# Run from anywhere:
#   ./nexvert-portal/scripts/ralph/ralph.sh           # default 30 iterations
#   ./nexvert-portal/scripts/ralph/ralph.sh 60        # custom
#
# Or from the repo root:
#   cd nexvert-portal && ./scripts/ralph/ralph.sh

set -e

# Resolve the project root (parent of nexvert-portal).
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
PROJECT_ROOT="$(cd "$REPO_DIR/.." && pwd)"
SHARED="$PROJECT_ROOT/scripts/ralph-v2/ralph.sh"

if [ ! -x "$SHARED" ]; then
  echo "ERROR: shared loop not found or not executable: $SHARED" >&2
  exit 1
fi

export REPO="portal"
export REPO_DIR="$REPO_DIR"
export BUILD_CMD="pnpm typecheck && pnpm build"

exec "$SHARED" "$@"

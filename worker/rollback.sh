#!/usr/bin/env bash
# Quick rollback script for Freeroll Worker
# Usage: ./rollback.sh [node|dotnet]

set -euo pipefail

WORKER_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DOTNET_WORKER_DIR="${WORKER_DIR}/../src/PokerFreerollAlert.Worker"

MODE="${1:-status}"

case "$MODE" in
  node)
    echo "=== Rolling back to Node.js worker ==="
    echo "Stopping .NET worker if running..."
    pkill -f "PokerFreerollAlert.Worker" 2>/dev/null || true
    
    echo "Starting Node.js worker..."
    cd "$WORKER_DIR"
    if [[ ! -d "node_modules" ]]; then
      npm ci
    fi
    npm run build
    nohup npm start > worker.log 2>&1 &
    echo "Node.js worker started (PID: $!)"
    echo "Logs: tail -f $WORKER_DIR/worker.log"
    ;;
    
  dotnet)
    echo "=== Rolling back to .NET worker ==="
    echo "Stopping Node.js worker if running..."
    pkill -f "freeroll-worker" 2>/dev/null || true
    pkill -f "node.*dist/index.js" 2>/dev/null || true
    
    echo "Starting .NET worker..."
    cd "$DOTNET_WORKER_DIR"
    nohup dotnet run --project PokerFreerollAlert.Worker.csproj > worker.log 2>&1 &
    echo ".NET worker started (PID: $!)"
    echo "Logs: tail -f $DOTNET_WORKER_DIR/worker.log"
    ;;
    
  status)
    echo "=== Worker Status ==="
    echo
    echo "Node.js worker:"
    if pgrep -f "freeroll-worker" >/dev/null || pgrep -f "node.*dist/index.js" >/dev/null; then
      echo "  RUNNING"
      pgrep -af "freeroll-worker\|node.*dist/index.js" | head -5
    else
      echo "  STOPPED"
    fi
    echo
    echo ".NET worker:"
    if pgrep -f "PokerFreerollAlert.Worker" >/dev/null; then
      echo "  RUNNING"
      pgrep -af "PokerFreerollAlert.Worker" | head -5
    else
      echo "  STOPPED"
    fi
    ;;
    
  stop)
    echo "Stopping all workers..."
    pkill -f "freeroll-worker" 2>/dev/null || true
    pkill -f "node.*dist/index.js" 2>/dev/null || true
    pkill -f "PokerFreerollAlert.Worker" 2>/dev/null || true
    echo "All workers stopped"
    ;;
    
  *)
    echo "Usage: $0 {node|dotnet|status|stop}"
    echo "  node   - Switch to Node.js worker"
    echo "  dotnet - Switch to .NET worker"
    echo "  status - Show current status"
    echo "  stop   - Stop all workers"
    exit 1
    ;;
esac
#!/usr/bin/env bash
# PlayCoach control script: start / stop / restart / status / logs
#
# Usage:
#   ./playcoach.sh start [dev|prod]   # default: prod (built frontend via vite preview)
#   ./playcoach.sh stop
#   ./playcoach.sh restart [dev|prod]
#   ./playcoach.sh status
#   ./playcoach.sh logs [api|web]
#
# Configuration (environment variables):
#   API_PORT   backend port            (default 8800)
#   WEB_PORT   frontend port           (default 5199)
#   HOST       bind address            (default 127.0.0.1; use 0.0.0.0 to expose)

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUN_DIR="$ROOT/.run"
API_PORT="${API_PORT:-8800}"
WEB_PORT="${WEB_PORT:-5199}"
HOST="${HOST:-127.0.0.1}"
API_URL="http://${HOST}:${API_PORT}"
WEB_URL="http://${HOST}:${WEB_PORT}"

mkdir -p "$RUN_DIR"

pid_alive() { # pid_alive <pidfile>
  local f="$1"
  [[ -f "$f" ]] && kill -0 "$(cat "$f")" 2>/dev/null
}

wait_for() { # wait_for <url> <name>
  local url="$1" name="$2" i
  for i in $(seq 1 30); do
    if curl -sf -o /dev/null "$url"; then
      echo "  ✔ $name is up ($url)"
      return 0
    fi
    sleep 0.5
  done
  echo "  ✖ $name did not come up at $url (see ./playcoach.sh logs)"
  return 1
}

ensure_backend_env() {
  if [[ ! -x "$ROOT/backend/.venv/bin/uvicorn" ]]; then
    echo "• Creating backend virtualenv…"
    python3 -m venv "$ROOT/backend/.venv"
    "$ROOT/backend/.venv/bin/pip" install -q -e "$ROOT/backend"
  fi
}

ensure_frontend_deps() {
  if [[ ! -d "$ROOT/frontend/node_modules" ]]; then
    echo "• Installing frontend dependencies…"
    (cd "$ROOT/frontend" && npm install --silent)
  fi
}

start_api() {
  if pid_alive "$RUN_DIR/api.pid"; then
    echo "• API already running (pid $(cat "$RUN_DIR/api.pid"))"
    return
  fi
  echo "• Starting API on $API_URL…"
  (
    cd "$ROOT/backend"
    FRONTEND_URL="$WEB_URL" VAPID_DIR="$ROOT/backend" \
      setsid "$ROOT/backend/.venv/bin/uvicorn" app.main:app \
      --host "$HOST" --port "$API_PORT" \
      >>"$RUN_DIR/api.log" 2>&1 &
    echo $! >"$RUN_DIR/api.pid"
  )
  wait_for "$API_URL/health" "API"
}

start_web() {
  local mode="$1"
  if pid_alive "$RUN_DIR/web.pid"; then
    echo "• Frontend already running (pid $(cat "$RUN_DIR/web.pid"))"
    return
  fi
  if [[ "$mode" == "dev" ]]; then
    echo "• Starting frontend (dev) on $WEB_URL…"
    (
      cd "$ROOT/frontend"
      VITE_API_URL="$API_URL" setsid npm run dev -- --host "$HOST" --port "$WEB_PORT" \
        >>"$RUN_DIR/web.log" 2>&1 &
      echo $! >"$RUN_DIR/web.pid"
    )
  else
    echo "• Building frontend…"
    (cd "$ROOT/frontend" && VITE_API_URL="$API_URL" npm run build >>"$RUN_DIR/web.log" 2>&1)
    echo "• Starting frontend (prod preview) on $WEB_URL…"
    (
      cd "$ROOT/frontend"
      setsid npm run preview -- --host "$HOST" --port "$WEB_PORT" \
        >>"$RUN_DIR/web.log" 2>&1 &
      echo $! >"$RUN_DIR/web.pid"
    )
  fi
  wait_for "$WEB_URL/" "Frontend"
}

stop_one() { # stop_one <pidfile> <name>
  local f="$1" name="$2"
  if pid_alive "$f"; then
    local pid
    pid="$(cat "$f")"
    echo "• Stopping $name (pid $pid)…"
    # kill the whole process group (setsid made the pid a group leader)
    kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
    for _ in $(seq 1 20); do
      kill -0 "$pid" 2>/dev/null || break
      sleep 0.25
    done
    if kill -0 "$pid" 2>/dev/null; then
      kill -KILL -- "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null || true
    fi
  else
    echo "• $name is not running"
  fi
  rm -f "$f"
}

cmd_start() {
  local mode="${1:-prod}"
  ensure_backend_env
  ensure_frontend_deps
  start_api
  start_web "$mode"
  echo
  echo "PlayCoach is running:"
  echo "  App  $WEB_URL"
  echo "  API  $API_URL  (docs: $API_URL/docs)"
}

cmd_stop() {
  stop_one "$RUN_DIR/web.pid" "Frontend"
  stop_one "$RUN_DIR/api.pid" "API"
}

cmd_status() {
  local ok=0
  if pid_alive "$RUN_DIR/api.pid" && curl -sf -o /dev/null "$API_URL/health"; then
    echo "API       running (pid $(cat "$RUN_DIR/api.pid")) at $API_URL"
  else
    echo "API       stopped"
    ok=1
  fi
  if pid_alive "$RUN_DIR/web.pid" && curl -sf -o /dev/null "$WEB_URL/"; then
    echo "Frontend  running (pid $(cat "$RUN_DIR/web.pid")) at $WEB_URL"
  else
    echo "Frontend  stopped"
    ok=1
  fi
  return $ok
}

cmd_logs() {
  case "${1:-}" in
    api) tail -n 50 -f "$RUN_DIR/api.log" ;;
    web) tail -n 50 -f "$RUN_DIR/web.log" ;;
    *) tail -n 30 "$RUN_DIR/api.log" "$RUN_DIR/web.log" 2>/dev/null ;;
  esac
}

case "${1:-}" in
  start) cmd_start "${2:-prod}" ;;
  stop) cmd_stop ;;
  restart)
    cmd_stop
    cmd_start "${2:-prod}"
    ;;
  status) cmd_status ;;
  logs) cmd_logs "${2:-}" ;;
  *)
    sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'
    exit 1
    ;;
esac

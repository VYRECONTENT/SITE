#!/usr/bin/env bash
set -euo pipefail

# -----------------------------------------------------------------------------
# Bet Operation Manager - Production updater / first install
#
# Baseado no seu script original, mas com:
# - modo RESET para zerar o Postgres (docker compose down -v)
# - instalação automática de Docker + Docker Compose plugin (Ubuntu/Debian)
# - espera ativa do Postgres (evita erro de "psql: could not connect")
# - bootstrap do banco via Prisma (db push) para instalação do zero
# - build com cache opcional (padrão usa cache; --no-cache força rebuild)
#
# Uso:
#   ./server/update_server.sh                  # update mantendo dados
#   ./server/update_server.sh --reset          # APAGA dados (zera volume do Postgres)
#   ./server/update_server.sh --no-cache       # rebuild sem cache
#   BETAPP_DIR=/opt/betapp ./server/update_server.sh
# -----------------------------------------------------------------------------

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET_DIR="${BETAPP_DIR:-/opt/betapp}"
TS="$(date +%Y%m%d_%H%M%S)"

RESET=0
NO_CACHE=0

usage() {
  cat <<'USAGE'
Usage:
  update_server.sh [--reset] [--no-cache]

Options:
  --reset     ZERA o ambiente: derruba containers e REMOVE volumes (Postgres).
  --no-cache  Faz build das imagens sem cache.

Env:
  BETAPP_DIR  Diretório alvo (default: /opt/betapp)
USAGE
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --reset) RESET=1; shift ;;
    --no-cache) NO_CACHE=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Argumento desconhecido: $1"; usage; exit 2 ;;
  esac
done

SUDO=""
if [[ "$(id -u)" -ne 0 ]]; then
  if command -v sudo >/dev/null 2>&1; then
    SUDO="sudo"
  else
    echo "ERRO: este script precisa de root (ou sudo instalado)." >&2
    exit 1
  fi
fi

echo "==> Bet Operation Manager v42.1.0"
echo "    Source:  $ROOT_DIR"
echo "    Target:  $TARGET_DIR"
echo "    Reset?:  $RESET"
echo "    NoCache: $NO_CACHE"

ensure_packages() {
  # Instala dependências mínimas quando faltar algo.
  # (Ubuntu/Debian) — suficiente para droplet novo.
  local missing=0
  for bin in curl; do
    if ! command -v "$bin" >/dev/null 2>&1; then missing=1; fi
  done
  if [[ $missing -eq 1 ]]; then
    $SUDO apt-get update -y
    $SUDO apt-get install -y curl ca-certificates gnupg lsb-release
  fi
}

ensure_docker() {
  if command -v docker >/dev/null 2>&1; then
    return
  fi
  echo "==> Docker não encontrado. Instalando (apt)..."
  ensure_packages
  $SUDO apt-get update -y
  $SUDO apt-get install -y docker.io docker-compose-plugin unzip rsync openssl
  $SUDO systemctl enable --now docker
}

ensure_tools() {
  # Garante ferramentas usadas pelo script (mesmo se Docker já existir).
  local pkgs=()
  command -v rsync >/dev/null 2>&1 || pkgs+=(rsync)
  command -v openssl >/dev/null 2>&1 || pkgs+=(openssl)
  command -v unzip >/dev/null 2>&1 || pkgs+=(unzip)
  if [[ ${#pkgs[@]} -gt 0 ]]; then
    echo "==> Instalando dependências faltantes: ${pkgs[*]}"
    $SUDO apt-get update -y
    $SUDO apt-get install -y "${pkgs[@]}"
  fi
}

compose_cmd() {
  if docker compose version >/dev/null 2>&1; then
    echo "docker compose"
    return
  fi
  if command -v docker-compose >/dev/null 2>&1; then
    echo "docker-compose"
    return
  fi
  # Se chegou aqui, tenta instalar plugin
  echo "==> Docker Compose não encontrado. Tentando instalar (apt)..."
  $SUDO apt-get update -y
  $SUDO apt-get install -y docker-compose-plugin
  if docker compose version >/dev/null 2>&1; then
    echo "docker compose"
    return
  fi
  echo "ERRO: não foi possível instalar/achar Docker Compose." >&2
  exit 1
}

wait_for_postgres() {
  echo "==> Aguardando Postgres ficar pronto..."
  for i in $(seq 1 60); do
    if $SUDO docker exec betapp-db pg_isready -U finops -d finops >/dev/null 2>&1; then
      echo "    Postgres OK."
      return
    fi
    sleep 2
  done
  echo "ERRO: Postgres não respondeu a tempo." >&2
  $SUDO docker logs betapp-db || true
  exit 1
}

ensure_docker
ensure_tools
COMPOSE="$(compose_cmd)"

$SUDO mkdir -p "$TARGET_DIR"

# Se --reset, derruba stack anterior e remove volumes (zera Postgres)
if [[ $RESET -eq 1 ]]; then
  if [[ -f "$TARGET_DIR/docker-compose.yml" ]]; then
    echo "==> RESET: derrubando stack e removendo volumes (Postgres)..."
    (cd "$TARGET_DIR" && $SUDO $COMPOSE down -v --remove-orphans) || true
  fi
fi

# Backup do src atual
if [[ -d "$TARGET_DIR/src" ]]; then
  echo "==> Backup current src -> src.backup_${TS}"
  $SUDO rm -rf "$TARGET_DIR/src.backup_${TS}" || true
  $SUDO cp -a "$TARGET_DIR/src" "$TARGET_DIR/src.backup_${TS}" || true
fi

echo "==> Syncing source -> $TARGET_DIR/src"
$SUDO rm -rf "$TARGET_DIR/src"
$SUDO mkdir -p "$TARGET_DIR/src"

# Sync do conteúdo do repo (não copia .env)
$SUDO rsync -a --delete \
  --exclude '.git' \
  --exclude 'node_modules' \
  --exclude '.next' \
  --exclude 'dist' \
  "$ROOT_DIR/apps" "$TARGET_DIR/src/"
$SUDO rsync -a --delete "$ROOT_DIR/packages" "$TARGET_DIR/src/"
$SUDO cp -a "$ROOT_DIR/package.json" "$TARGET_DIR/src/"
$SUDO cp -a "$ROOT_DIR/pnpm-workspace.yaml" "$TARGET_DIR/src/"
$SUDO cp -a "$ROOT_DIR/README.md" "$TARGET_DIR/src/" 2>/dev/null || true

echo "==> Installing Dockerfiles + compose"
$SUDO cp -a "$ROOT_DIR/server/Dockerfile.api" "$TARGET_DIR/Dockerfile.api"
$SUDO cp -a "$ROOT_DIR/server/Dockerfile.web" "$TARGET_DIR/Dockerfile.web"
$SUDO cp -a "$ROOT_DIR/server/docker-compose.yml" "$TARGET_DIR/docker-compose.yml"
$SUDO cp -a "$ROOT_DIR/server/migrate_v42.sql" "$TARGET_DIR/migrate_v42.sql" 2>/dev/null || true

if [[ ! -f "$TARGET_DIR/.env" ]]; then
  echo "==> $TARGET_DIR/.env não encontrado. Criando automaticamente (com secrets randômicos)."
  JWT_ACCESS_SECRET="${JWT_ACCESS_SECRET:-$(openssl rand -hex 32)}"
  JWT_REFRESH_SECRET="${JWT_REFRESH_SECRET:-$(openssl rand -hex 32)}"
  SUPER_PASS="${SEED_SUPERADMIN_PASSWORD:-$(openssl rand -base64 18 | tr -d '=+/\n' | head -c 22)}"

  cat <<ENVFILE | $SUDO tee "$TARGET_DIR/.env" >/dev/null
DATABASE_URL=postgresql://finops:finops@db:5432/finops
JWT_ACCESS_SECRET=${JWT_ACCESS_SECRET}
JWT_REFRESH_SECRET=${JWT_REFRESH_SECRET}

# CORS (separe por vírgula; use * apenas para testes)
CORS_ORIGIN=${CORS_ORIGIN:-*}

# Seed inicial (idempotente)
SEED_PROFILE_SLUG=${SEED_PROFILE_SLUG:-amaro-maps}
SEED_PROFILE_NAME=${SEED_PROFILE_NAME:-AmaroMaps}
SEED_ADMIN_EMAIL=${SEED_ADMIN_EMAIL:-AmaroMaps}
SEED_ADMIN_PASSWORD=${SEED_ADMIN_PASSWORD:-AmaroMaps0562@}

# SUPERADMIN separado (síndico) — recomendado
SEED_SUPERADMIN_EMAIL=${SEED_SUPERADMIN_EMAIL:-superadmin@platform.com}
SEED_SUPERADMIN_PASSWORD=${SUPER_PASS}

API_PORT=${API_PORT:-3001}
NEXT_PUBLIC_API_BASE=${NEXT_PUBLIC_API_BASE:-AUTO}
ENVFILE

  echo "==> .env criado. Guarde estes secrets!"
  echo "    JWT_ACCESS_SECRET=$JWT_ACCESS_SECRET"
  echo "    JWT_REFRESH_SECRET=$JWT_REFRESH_SECRET"
  echo "    SEED_SUPERADMIN_PASSWORD=$SUPER_PASS"
fi

cd "$TARGET_DIR"

echo "==> Starting DB"
$SUDO $COMPOSE up -d db
wait_for_postgres

echo "==> Building images"
if [[ $NO_CACHE -eq 1 ]]; then
  $SUDO $COMPOSE build --no-cache
else
  $SUDO $COMPOSE build
fi

if [[ $RESET -eq 1 ]]; then
  echo "==> RESET: aplicando schema via Prisma (db push --force-reset) + seed"
  $SUDO $COMPOSE run --rm api bash -lc "cd /app && pnpm -C apps/api prisma:generate && pnpm -C apps/api prisma db push --force-reset --accept-data-loss && pnpm -C apps/api prisma:seed"
else
  # Detecta se DB está vazio (sem tabela User) e faz bootstrap
  USER_TABLE_COUNT="$($SUDO docker exec -i betapp-db psql -U finops -d finops -tAc \"SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='public' AND table_name='User';\" | tr -d '[:space:]' || true)"
  if [[ "${USER_TABLE_COUNT:-0}" == "0" ]]; then
    echo "==> DB parece vazio. Criando schema via Prisma (db push) + seed"
    $SUDO $COMPOSE run --rm api bash -lc "cd /app && pnpm -C apps/api prisma:generate && pnpm -C apps/api prisma db push && pnpm -C apps/api prisma:seed"
  else
    echo "==> DB existente detectado. Rodando migração SQL idempotente (best-effort) + seed"
    if [[ -f "$TARGET_DIR/migrate_v42.sql" ]]; then
      $SUDO docker exec -i betapp-db psql -U finops -d finops < "$TARGET_DIR/migrate_v42.sql" || true
    fi
    $SUDO $COMPOSE run --rm api bash -lc "cd /app && pnpm -C apps/api prisma:seed" || true
  fi
fi

echo "==> Starting services"
$SUDO $COMPOSE up -d

echo "==> Done. Containers:"
$SUDO docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'

echo "==> UI"
echo "    http://<IP>:3000  (Web)"
echo "    http://<IP>:3001  (API)"
echo "==> Version: v42.1.0"

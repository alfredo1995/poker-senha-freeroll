#!/usr/bin/env bash
set -euo pipefail

echo "=== Preparando VM Google Cloud e2-micro para Alerta Freeroll de Poker ==="

if [[ ! -r /etc/os-release ]]; then
  echo "Não foi possível identificar a distribuição Linux." >&2
  exit 1
fi

. /etc/os-release
if [[ "${ID:-}" != "ubuntu" && "${ID:-}" != "debian" ]]; then
  echo "Este setup requer Ubuntu ou Debian; sistema detectado: ${ID:-desconhecido}." >&2
  exit 1
fi

# 1. Criar swap de 2 GB para reduzir a pressão de memória no e2-micro.
if ! swapon --show=NAME | grep -Fxq '/swapfile'; then
  if [[ ! -f /swapfile ]]; then
    sudo fallocate -l 2G /swapfile
    sudo chmod 600 /swapfile
    sudo mkswap /swapfile
  fi
  sudo swapon /swapfile
  if ! grep -q '^/swapfile ' /etc/fstab; then
    echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
  fi
fi

# 2. Instalar Docker Engine e Docker Compose Plugin.
if ! command -v docker >/dev/null 2>&1; then
  installer="$(mktemp)"
  trap 'rm -f "$installer"' EXIT
  curl -fsSL https://get.docker.com -o "$installer"
  sudo sh "$installer"
fi
sudo systemctl enable --now docker

if ! sudo docker compose version >/dev/null 2>&1; then
  echo "Docker Compose Plugin não está disponível." >&2
  exit 1
fi

# 3. Preparar diretório persistente do SQLite
mkdir -p ./data
chmod 755 ./data

if [ ! -f .env ]; then
  cp .env.example .env
  echo "ATENCAO: Edite o arquivo .env com seu Telegram__BotToken e Telegram__ChatId antes de subir."
  exit 1
fi
chmod 600 .env

# 4. Build e inicialização em background
sudo docker compose up -d --build
sudo docker compose ps
echo "=== Worker em execução! Logs: docker compose logs -f ==="

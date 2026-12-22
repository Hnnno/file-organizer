#!/bin/bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

echo "Instalando File Organizer..."

if ! command -v node &> /dev/null; then
  echo "Error: Node.js no está instalado. Instalar desde https://nodejs.org"
  exit 1
fi

if ! command -v npm &> /dev/null; then
  echo "Error: npm no está instalado. Viene incluido con Node.js."
  exit 1
fi

echo "Node.js $(node -v) detectado."

echo "Instalando dependencias..."
if [ -f package-lock.json ]; then
  npm ci
else
  npm install
fi

if [ ! -f .env ]; then
  cp .env.example .env
  echo "Archivo .env creado desde .env.example."
else
  echo "Archivo .env ya existe, se omite."
fi

read_env_var() {
  local key="$1"
  local default_value="$2"
  local value=""

  if [ -f .env ]; then
    value="$(grep -E "^[[:space:]]*${key}=" .env | tail -n 1 | sed -E "s/^[[:space:]]*${key}=//" | sed -E "s/^[\"']//; s/[\"']$//" || true)"
  fi

  if [ -z "${value}" ]; then
    printf '%s' "$default_value"
  else
    printf '%s' "$value"
  fi
}

resolve_dir() {
  local dir="$1"
  if [[ "$dir" = /* ]]; then
    printf '%s' "$dir"
  else
    printf '%s' "$ROOT_DIR/$dir"
  fi
}

INPUT_DIR="$(resolve_dir "$(read_env_var INPUT_DIR "./input")")"
OUTPUT_DIR="$(resolve_dir "$(read_env_var OUTPUT_DIR "./output")")"
LOG_DIR="$(resolve_dir "$(read_env_var LOG_DIR "./logs")")"

mkdir -p "$INPUT_DIR" "$OUTPUT_DIR" "$LOG_DIR"
echo "Carpetas listas:"
echo "  INPUT_DIR=$INPUT_DIR"
echo "  OUTPUT_DIR=$OUTPUT_DIR"
echo "  LOG_DIR=$LOG_DIR"

echo ""
echo "Instalación completada."
echo "Para iniciar el proyecto: npm start"
echo "Para desarrollo con hot reload: npm run dev"

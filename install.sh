#!/bin/bash

echo "Instalando File Organizer..."

# Verificar que Node.js este instalado
if ! command -v node &> /dev/null; then
  echo "Error: Node.js no esta instalado. Instalar desde https://nodejs.org"
  exit 1
fi

# Verificar que npm este instalado
if ! command -v npm &> /dev/null; then
  echo "Error: npm no esta instalado. Viene incluido con Node.js."
  exit 1
fi

echo "Node.js $(node -v) detectado."

# Instalar dependencias
echo "Instalando dependencias..."
npm install

# Crear .env si no existe
if [ ! -f .env ]; then
  cp .env.example .env
  echo "Archivo .env creado desde .env.example."
else
  echo "Archivo .env ya existe, se omite."
fi

# Crear carpetas necesarias
mkdir -p input output logs
echo "Carpetas input/, output/ y logs/ listas."

echo ""
echo "Instalacion completada."
echo "Para iniciar el proyecto: npm start"
echo "Para desarrollo con hot reload: npm run dev"
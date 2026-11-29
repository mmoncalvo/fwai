#!/usr/bin/env bash
# Prepara fwai para correr en una Mac con Homebrew.
# Se puede correr varias veces: no rompe lo que ya está creado.
# En desarrollo la base es SQLite (database.sqlite, se crea sola).
# Con --postgres además prepara Postgres (usuario y bases fwai y fwai_test)
# para probar como en producción: `npm run test:pg` o DATABASE_URL en el .env.
set -euo pipefail
cd "$(dirname "$0")/.."

step() { printf '\n\033[1m▸ %s\033[0m\n' "$1"; }

step "Verificando Node y npm"
command -v node >/dev/null || { echo "Falta Node 20 o superior: brew install node"; exit 1; }
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
[ "$NODE_MAJOR" -ge 20 ] || { echo "Node $NODE_MAJOR es viejo; se necesita 20 o superior"; exit 1; }
echo "Node $(node -v), npm $(npm -v)"

if [ "${1:-}" = "--postgres" ]; then
  step "Verificando PostgreSQL"
  if ! command -v psql >/dev/null; then
    echo "No hay PostgreSQL; instalando postgresql@16 con Homebrew"
    brew install postgresql@16
    brew link --force postgresql@16
  fi
  if ! pg_isready -q -h localhost -p 5432; then
    echo "PostgreSQL no está corriendo; lo inicio con brew services"
    brew services start postgresql@16 2>/dev/null || brew services start postgresql
    for _ in $(seq 1 15); do pg_isready -q -h localhost -p 5432 && break; sleep 1; done
  fi
  pg_isready -h localhost -p 5432

  step "Creando usuario y bases de datos (fwai, fwai_test)"
  ADMIN_DB="psql -h localhost -p 5432 -d postgres -v ON_ERROR_STOP=1 -q"
  $ADMIN_DB -tc "SELECT 1 FROM pg_roles WHERE rolname='fwai'" | grep -q 1 \
    || $ADMIN_DB -c "CREATE ROLE fwai LOGIN PASSWORD 'fwai' CREATEDB"
  for db in fwai fwai_test; do
    $ADMIN_DB -tc "SELECT 1 FROM pg_database WHERE datname='$db'" | grep -q 1 \
      || $ADMIN_DB -c "CREATE DATABASE $db OWNER fwai"
    # Si la base se creó a mano con otro usuario, fwai no puede crear tablas
    # (desde Postgres 15 el schema public no da CREATE a los demás): se corrige el dueño
    $ADMIN_DB -c "ALTER DATABASE $db OWNER TO fwai"
    psql -h localhost -p 5432 -d "$db" -v ON_ERROR_STOP=1 -q -c "ALTER SCHEMA public OWNER TO fwai"
  done
  echo "Listo"
fi

step "Archivo .env"
if [ ! -f .env ]; then
  cp .env.example .env
  echo "Creado .env"
else
  echo ".env ya existe; no lo toco"
fi

step "Instalando dependencias"
npm install

step "Cargando datos de ejemplo (SQLite en database.sqlite)"
npm run db:seed

step "Corriendo las pruebas"
npm test
if [ "${1:-}" = "--postgres" ]; then npm run test:pg; fi

cat <<'FIN'

Todo listo. Para levantar la app (API + web en un solo puerto):

  npm run dev

Abrí http://localhost:3000
Usuario de prueba: admin@demo.uy (contraseña demo12345)
FIN

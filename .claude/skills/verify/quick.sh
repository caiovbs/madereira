#!/usr/bin/env bash
# Repete os jobs Backend e Frontend do CI com banco e portas descartáveis.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

DB=madereira-verify-db
LOGS=$(mktemp -d)
PIDS=()
# 127.0.0.1, e não localhost: no Windows, cada conexão nova por localhost leva ~2 s.
export DATABASE_URL="postgresql://madeireira:madeireira@127.0.0.1:55432/madeireira?schema=public"
# O login de desenvolvimento do .env.example, que é também o padrão dos scripts.
set -a; eval "$(grep -E '^(AUTH_|JWT_)' backend/.env.example | tr -d '\r')"; set +a
unset API_USER API_PASSWORD
export PORT=3100 API_URL=http://localhost:3100 MOCK_GEO_PORT=3998
export NOMINATIM_URL=http://localhost:3998 PHOTON_URL=http://localhost:3998 OSRM_URL=http://localhost:3998

step() { printf '\n== %s\n' "$*"; }
cleanup() {
  code=$?
  for pid in "${PIDS[@]}"; do kill "$pid" 2>/dev/null || true; done
  docker rm -fv "$DB" >/dev/null 2>&1 || true
  if [ "$code" -eq 0 ]; then
    echo "VERIFY RÁPIDO: OK"
  else
    tail -n 40 "$LOGS"/*.log 2>/dev/null || true
    echo "VERIFY RÁPIDO: FALHOU ($code)"
  fi
}

# 3000: o build apaga backend/dist, o que derrubaria uma API de dev em execução.
for port in 3000 3100 3998; do
  if curl -s -o /dev/null "http://localhost:$port"; then
    echo "Porta $port em uso; pare o processo antes de verificar."
    exit 1
  fi
done
trap cleanup EXIT

step "Postgres descartável (porta 55432)"
docker rm -fv "$DB" >/dev/null 2>&1 || true
docker run -d --name "$DB" -p 127.0.0.1:55432:5432 -e POSTGRES_USER=madeireira \
  -e POSTGRES_PASSWORD=madeireira -e POSTGRES_DB=madeireira postgres:16-alpine >/dev/null
for i in $(seq 1 30); do
  docker exec "$DB" pg_isready -h 127.0.0.1 -U madeireira >/dev/null 2>&1 && break
  [ "$i" -lt 30 ] || { echo "Postgres não subiu"; exit 1; }
  sleep 1
done

cd backend
step "Backend: generate, lint, typecheck, testes e build"
npx prisma generate
npm run lint:check
npm run typecheck
npm test -- --ci
npm run build

step "Migrations e diferença para o schema"
npx prisma migrate deploy
npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --exit-code

step "API + mock-geo: seed e smoke"
node scripts/mock-geo.mjs >"$LOGS/mock-geo.log" 2>&1 &
PIDS+=($!)
node dist/main >"$LOGS/api.log" 2>&1 &
PIDS+=($!)
for i in $(seq 1 30); do
  curl -sf -o /dev/null "$API_URL/health" && break
  [ "$i" -lt 30 ] || { echo "API não subiu"; exit 1; }
  sleep 1
done
node scripts/seed.mjs
node scripts/smoke.mjs

cd ../frontend
step "Frontend: lint e build"
npm run lint
npm run build

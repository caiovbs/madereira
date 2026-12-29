#!/usr/bin/env bash
# Sobe a stack de produção num projeto Compose próprio (madereira-verify).
# Uso: full.sh up | logs | down
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

# Mesmo usuário e senha dos scripts, com hash e segredo novos: a API recusa os do .env.example em produção.
set -a; eval "$(echo madeireira | node backend/scripts/gerar-login.mjs admin)"; set +a
unset API_USER API_PASSWORD
export DB_PASSWORD=verify-only WEB_PORT=8088
export API_IMAGE=madereira-api:verify MIGRATE_IMAGE=madereira-migrate:verify WEB_IMAGE=madereira-web:verify
WEB=http://localhost:$WEB_PORT

dc() {
  docker compose -p madereira-verify -f deploy/docker-compose.prod.yml \
    -f .claude/skills/verify/compose.verify.yml "$@"
}

case "${1:-}" in
  up)
    dc down -v # descarta sobras de uma execução anterior
    dc up -d --build
    curl -sf --retry 30 --retry-delay 1 --retry-all-errors -o /dev/null "$WEB/"
    export API_URL=$WEB/api
    node backend/scripts/seed.mjs
    node backend/scripts/smoke.mjs
    if curl -sf -o /dev/null "$API_URL/docs"; then echo "FALHA: Swagger aberto em produção"; exit 1; fi
    echo "Stack no ar em $WEB. Login: admin / madeireira. Ao terminar: full.sh down"
    ;;
  logs) dc logs --tail 100 ;;
  down) dc down -v ;; # apaga só o volume de madereira-verify
  *) echo "Uso: full.sh up | logs | down"; exit 2 ;;
esac

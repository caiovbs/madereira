#!/usr/bin/env bash
# Sobe a stack de produção num projeto Compose próprio (madereira-verify).
# Uso: full.sh up [<imagem> <tag>] | logs | down
#   up                                          builda as imagens do código atual
#   up ghcr.io/caiovbs/madereira sha-<commit>   usa imagens prontas, locais ou publicadas
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

# Mesmo usuário e senha dos scripts, com hash e segredo novos: a API recusa os do .env.example em produção.
set -a; eval "$(echo madeireira | node backend/scripts/gerar-login.mjs admin)"; set +a
unset API_USER API_PASSWORD
export DB_PASSWORD=verify-only WEB_PORT=8088
IMAGE=${2:-madereira} TAG=${3:-verify}
export API_IMAGE=$IMAGE-api:$TAG MIGRATE_IMAGE=$IMAGE-migrate:$TAG WEB_IMAGE=$IMAGE-web:$TAG
WEB=http://localhost:$WEB_PORT

dc() {
  docker compose -p madereira-verify -f deploy/docker-compose.prod.yml \
    -f .claude/skills/verify/compose.verify.yml "$@"
}

case "${1:-}" in
  up)
    dc down -v # descarta sobras de uma execução anterior
    if [ $# -gt 1 ]; then dc up -d --no-build; else dc up -d --build; fi
    curl -sf --retry 30 --retry-delay 1 --retry-all-errors -o /dev/null "$WEB/"
    export API_URL=$WEB/api
    node backend/scripts/seed.mjs
    node backend/scripts/smoke.mjs
    if curl -sf -o /dev/null "$API_URL/docs"; then echo "FALHA: Swagger aberto em produção"; exit 1; fi
    echo "Stack no ar em $WEB. Login: admin / madeireira. Ao terminar: full.sh down"
    ;;
  logs) dc logs --tail 100 ;;
  down) dc down -v ;; # apaga só o volume de madereira-verify
  *) echo "Uso: full.sh up [<imagem> <tag>] | logs | down"; exit 2 ;;
esac

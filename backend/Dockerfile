# API (NestJS + Fastify + Prisma) em duas imagens a partir do mesmo Dockerfile:
#   runtime (padrão): só a API, sem o CLI do Prisma.
#     docker build -t madereira-api ./backend
#   migrate: roda `prisma migrate deploy` uma vez e sai (serviço `migrate` no Compose).
#     docker build --target migrate -t madereira-migrate ./backend

# Versão exata do Node (a mesma do .nvmrc): a versão só muda com um commit.
ARG NODE_VERSION=24.24.0

FROM node:${NODE_VERSION}-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# O CLI `prisma` é devDependency e também peer opcional do @prisma/client, então o lockfile o marca
# como "devOptional": só sai do node_modules com --omit=optional (não há dependência opcional de produção).
RUN npx prisma generate \
  && npm run build \
  && npm prune --omit=dev --omit=optional --omit=peer

# Enxuga o node_modules de produção:
# - @prisma/client: a API usa só o runtime "library" (engine nativa em .prisma/client). Saem os runtimes
#   WebAssembly/edge/"binary"/"client" e os de outros bancos (MySQL, SQL Server, SQLite, CockroachDB).
# - .prisma/client: saem os arquivos de edge/wasm gerados junto com o client.
# - Em todos os pacotes: source maps, tipos (.d.ts) e markdown, que não rodam em produção.
RUN cd node_modules \
  && find @prisma/client/runtime -type f \
       \( -name 'query_engine_bg.*' -o -name 'query_compiler_bg.*' -o -name 'edge*' \
          -o -name 'binary.*' -o -name 'client.*' -o -name 'wasm*' \) -delete \
  && find .prisma/client -type f \( -name '*.wasm' -o -name 'wasm*' -o -name 'edge.*' -o -name 'query_engine_bg.js' \) -delete \
  && find . -type f \( -name '*.map' -o -name '*.d.ts' -o -name '*.d.mts' -o -name '*.d.cts' -o -name '*.md' \) -delete

# Só o CLI do Prisma (na versão do lockfile) + schema e migrations.
FROM node:${NODE_VERSION}-alpine AS migrate
RUN apk add --no-cache openssl
WORKDIR /app
COPY package-lock.json /tmp/package-lock.json
RUN npm install --no-save --no-package-lock --no-audit --no-fund \
      "prisma@$(node -p "require('/tmp/package-lock.json').packages['node_modules/prisma'].version")" \
  && rm /tmp/package-lock.json \
  && npm cache clean --force \
  && find node_modules -type f \( -name '*.map' -o -name '*.d.ts' -o -name '*.d.mts' -o -name '*.d.cts' -o -name '*.md' \) -delete
COPY prisma ./prisma
USER node
CMD ["./node_modules/.bin/prisma", "migrate", "deploy"]

FROM node:${NODE_VERSION}-alpine AS runtime
# openssl: exigido pela engine do Prisma (linux-musl-openssl-3.0.x).
# (Apagar npm/yarn aqui não adianta: eles estão numa camada da imagem base, e apagar numa camada
# de cima só esconde os arquivos, sem diminuir a imagem.)
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main"]

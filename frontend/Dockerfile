# Front (React + Vite) servido pelo Caddy, que também faz proxy de /api/* para a API.
# Build: docker build -t madereira-web ./frontend

# Versão exata do Node: a mesma do .nvmrc.
ARG NODE_VERSION=24.24.0

FROM node:${NODE_VERSION}-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Mesma origem do front: o Caddy encaminha /api/* para a API (sem CORS, sem URL fixa no build).
ENV VITE_API_URL=/api
RUN npm run build

FROM caddy:2-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
EXPOSE 80

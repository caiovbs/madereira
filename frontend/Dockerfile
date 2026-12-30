# Front (React + Vite) servido pelo Nginx, que também faz proxy de /api/* para a API.
# Build: docker build -t madereira-web ./frontend

# Versão exata do Node: a mesma do .nvmrc.
ARG NODE_VERSION=24.24.0

FROM node:${NODE_VERSION}-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Mesma origem do front: o Nginx encaminha /api/* para a API (sem CORS, sem URL fixa no build).
ENV VITE_API_URL=/api
RUN npm run build
# Comprime uma vez só, no nível máximo; o Nginx entrega o .gz pronto (gzip_static).
RUN find dist -type f \( -name '*.js' -o -name '*.css' -o -name '*.svg' \) -exec gzip -9 -k {} +

# alpine-slim: a imagem oficial sem os módulos opcionais (njs, xslt, geoip, image filter), que não usamos.
FROM nginx:1.30.9-alpine-slim
COPY nginx.conf /etc/nginx/nginx.conf
COPY --from=build /app/dist /srv
USER nginx
EXPOSE 8080
# Dispensa o entrypoint da imagem, que só ajusta a configuração padrão, já substituída.
ENTRYPOINT ["nginx"]

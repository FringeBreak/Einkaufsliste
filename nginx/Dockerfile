# Build frontend once on the runner's native arch (static assets are arch-independent).
# Avoids multi-hour QEMU arm64 npm installs during multi-platform GHCR publishes.
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM nginx:1.27-alpine
RUN apk add --no-cache wget gettext
RUN rm -f /etc/nginx/conf.d/default.conf
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY nginx/docker-entrypoint.sh /docker-entrypoint-einkauf.sh
RUN chmod +x /docker-entrypoint-einkauf.sh
COPY --from=build /app/dist /usr/share/nginx/html
# Bridge-Compose mappt Host 4000 → Container 80; Host-Compose setzt WEB_PORT=4000
ENV WEB_PORT=80
EXPOSE 80 4000
ENTRYPOINT ["/docker-entrypoint-einkauf.sh"]

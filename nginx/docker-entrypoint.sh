#!/bin/sh
set -eu
export WEB_PORT="${WEB_PORT:-80}"
export API_UPSTREAM="${API_UPSTREAM:-http://einkauf-api:8000}"
envsubst '${WEB_PORT} ${API_UPSTREAM}' < /etc/nginx/templates/default.conf.template > /etc/nginx/conf.d/default.conf
exec nginx -g 'daemon off;'

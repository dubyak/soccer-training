#!/bin/sh
set -e
PORT="${PORT:-8080}"
sed -i "s/listen 8080;/listen ${PORT};/" /etc/nginx/conf.d/default.conf
ASSET=$(find /usr/share/nginx/html -type f \( -name '*.js' -o -name '*.css' \) | sort | xargs sha256sum | sha256sum | awk '{print $1}' | cut -c1-12)
if [ -z "$ASSET" ]; then
  echo "asset stamp missing" >&2
  exit 1
fi
find /usr/share/nginx/html -type f \( -name '*.js' -o -name '*.html' \) -exec sed -i "s/__ASSET__/${ASSET}/g" {} +
exec nginx -g "daemon off;"

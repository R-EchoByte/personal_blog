#!/bin/sh
set -eu
state=/opt/resohub-thingsboard/letsencrypt
webroot=/opt/1panel/apps/openresty/openresty/root
target=/opt/1panel/apps/openresty/openresty/www/sites/resohub/ssl/iot
docker run --rm \
  -v "$state:/etc/letsencrypt" \
  -v "$webroot:/var/www/acme" \
  certbot/certbot:v3.1.0@sha256:fb978b4fef92dc5c85cc0b908836714c600e717b52a3f74c93276eb63a9d0af9 \
  renew --webroot -w /var/www/acme --quiet \
  --deploy-hook 'touch /etc/letsencrypt/.resohub-renewed'
if [ -f "$state/.resohub-renewed" ]; then
  install -m 644 "$state/live/iot.resohub.top/fullchain.pem" "$target/iot.resohub.top.crt"
  install -m 600 "$state/live/iot.resohub.top/privkey.pem" "$target/iot.resohub.top.key"
  docker exec 1Panel-openresty-zLQL openresty -t
  docker exec 1Panel-openresty-zLQL openresty -s reload
  rm "$state/.resohub-renewed"
fi

#!/bin/sh
# Starts as root only to hand the volume of the secrets to `node`, and goes on as it.
set -eu
secrets="${GRAFIATRIS_SECRETS_DIR:-/app/.data/secrets}"
if [ "$(id -u)" = "0" ]; then
  mkdir -p "$secrets"
  chown -R node:node "$secrets"
  chmod 700 "$secrets"
  exec setpriv --reuid=node --regid=node --init-groups -- "$@"
fi
exec "$@"

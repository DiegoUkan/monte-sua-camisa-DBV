#!/bin/sh
# O CasaOS cria a pasta do volume como root: aqui ela passa para o usuário "node",
# e o servidor roda sem privilégios de root.
set -e

PASTA="$(dirname "${DB_PATH:-/data/treinos.db}")"

if [ "$(id -u)" = "0" ]; then
    mkdir -p "$PASTA"
    chown -R node:node "$PASTA"
    export HOME=/home/node
    exec setpriv --reuid=node --regid=node --init-groups "$@"
fi

exec "$@"

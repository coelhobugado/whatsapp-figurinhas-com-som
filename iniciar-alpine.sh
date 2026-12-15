#!/bin/sh
# Instala as dependências com apk e liga o bot no Alpine Linux.
# Uso: sh iniciar-alpine.sh [--so-preparar]
set -eu
cd "$(dirname "$0")"
if [ ! -f /etc/alpine-release ]; then
  printf 'Este inicializador é para Alpine Linux. Em outros sistemas, use iniciar-mac-linux.sh.\n' >&2
  exit 1
fi
if ! command -v bash >/dev/null 2>&1; then
  if [ "$(id -u)" -eq 0 ]; then apk add --no-cache bash
  elif command -v doas >/dev/null 2>&1; then doas apk add --no-cache bash
  elif command -v sudo >/dev/null 2>&1; then sudo apk add --no-cache bash
  else printf 'Instale o bash como root: apk add bash\n' >&2; exit 1; fi
fi
exec bash ./iniciar-mac-linux.sh "$@"

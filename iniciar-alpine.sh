#!/bin/sh
# Instala o que falta e liga o bot em sistemas que usam apk (Alpine e derivados).
# Uso: sh iniciar-alpine.sh [--so-preparar]
set -eu
cd "$(dirname "$0")"

passo() { printf '\n>> %s\n' "$1"; }
ok() { printf '   OK: %s\n' "$1"; }
erro() { printf '\n%s\n' "$1" >&2; exit 1; }
tem() { command -v "$1" >/dev/null 2>&1; }

tem apk || erro 'Este inicializador precisa do gerenciador apk.'

apk_instalar() {
  if [ "$(id -u)" -eq 0 ]; then apk add --upgrade --no-cache "$@"
  elif tem doas; then
    if [ "${APK_SEM_PROMPT:-}" = 1 ]; then doas -n apk add --upgrade --no-cache "$@"
    else doas apk add --upgrade --no-cache "$@"; fi
  elif tem sudo; then
    if [ "${APK_SEM_PROMPT:-}" = 1 ]; then sudo -n apk add --upgrade --no-cache "$@"
    else sudo apk add --upgrade --no-cache "$@"; fi
  elif [ "${APK_SEM_PROMPT:-}" = 1 ]; then return 1
  else erro 'Para instalar pacotes, rode como root ou instale doas/sudo.'; fi
}

printf '%s\n' '=============================================' '   Figurinhas com som para WhatsApp' '============================================='

passo 'Conferindo o Node.js e o npm'
versao_ok() { tem node && node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=12)?0:1)'; }
if ! versao_ok || ! tem npm; then apk_instalar nodejs npm; fi
versao_ok || erro 'Precisa de Node.js 22.12 ou mais novo. Atualize os pacotes do sistema ou instale uma versão compatível.'
tem npm || erro 'O npm não foi encontrado. Instale o pacote npm com apk.'
ok "Node.js $(node -v) e npm $(npm -v)"

passo 'Conferindo o FFmpeg'
# Se a compilação não deu certo, só tenta de novo quando as dependências forem reinstaladas
# (o bot foi atualizado), e não a cada abertura.
ffmpeg_falhou=''
[ ! -f node_modules/.alpine-ffmpeg-falhou ] || ffmpeg_falhou=1
procurar_ffmpeg() { situacao=0; pasta_ffmpeg="$(sh scripts/ffmpeg-alpine.sh --pasta)" || situacao=$?; }
if grep -q '^FFMPEG_PATH=.' .env 2>/dev/null; then
  ok 'usando o FFmpeg indicado no .env'
else
  procurar_ffmpeg
  if [ "$situacao" -eq 1 ] || { [ "$situacao" -ne 0 ] && [ -z "$ffmpeg_falhou" ]; }; then
    (apk_instalar ffmpeg) || true   # entre parênteses: sem sudo/doas, só esta parte falha
    procurar_ffmpeg
  fi
  if [ "$situacao" -eq 1 ] || { [ "$situacao" -ne 0 ] && [ -z "$ffmpeg_falhou" ]; }; then
    printf '%s\n' '   Nenhum FFmpeg instalado abre figurinha animada (!video e !foto). Vou compilar o oficial.' \
      '   Só acontece uma vez e pode levar uns 10 minutos. A senha pode ser pedida de novo no fim.' \
      '   Para pular, aperte Ctrl + C.'
    # Com um comando no trap, o Ctrl + C encerra só a compilação, e não este inicializador.
    trap : INT
    sh scripts/ffmpeg-alpine.sh || ffmpeg_falhou=1
    trap - INT
    procurar_ffmpeg
  fi
  [ "$situacao" -ne 1 ] || erro 'Não consegui instalar um FFmpeg com libwebp, libopus e libx264. Confira o erro acima.'
  export FFMPEG_PATH="$pasta_ffmpeg/ffmpeg" FFPROBE_PATH="$pasta_ffmpeg/ffprobe"
  versao_ffmpeg="$("$FFMPEG_PATH" -version | sed -n '1s/^ffmpeg version //p' | cut -d' ' -f1)"
  if [ "$situacao" -eq 0 ]; then ffmpeg_falhou=''; ok "FFmpeg $versao_ffmpeg completo ($FFMPEG_PATH)"
  else
    ok "FFmpeg $versao_ffmpeg ($FFMPEG_PATH)"
    printf '%s\n' '   As figurinhas funcionam; só !video e !foto de figurinha animada ficam de fora.' \
      '   Para tentar de novo: sh scripts/ffmpeg-alpine.sh'
  fi
fi

APK_SEM_PROMPT=1 apk_instalar yt-dlp >/dev/null 2>&1 || true
if tem yt-dlp; then ok 'yt-dlp disponível'; else printf '%s\n' '   yt-dlp opcional não instalado: alguns links podem falhar.'; fi

passo 'Instalando as dependências do bot'
# Mantém os binários opcionais do npm (como o esbuild), mas evita compilar canvas/sharp.
# As mesmas opções valem se o atualizador precisar rodar npm ci depois de iniciar o bot.
export npm_config_omit=peer npm_config_ignore_scripts=true
if [ ! -f node_modules/.alpine-install-ok ] || [ package-lock.json -nt node_modules/.alpine-install-ok ]; then
  npm ci --no-audit --no-fund --omit=peer --ignore-scripts
  touch node_modules/.alpine-install-ok
fi
if [ -n "$ffmpeg_falhou" ]; then touch node_modules/.alpine-ffmpeg-falhou; else rm -f node_modules/.alpine-ffmpeg-falhou; fi
ok 'dependências prontas'

passo 'Conferindo a configuração (.env)'
if [ ! -f .env ]; then
  cp .env.example .env
  if [ "${1:-}" != '--so-preparar' ] && [ -t 0 ]; then
    printf '%s' '   Nome que vai aparecer nas figurinhas (Enter para "Criada por Dexter"): '
    nome=''
    IFS= read -r nome || true
    if [ -n "$(printf '%s' "$nome" | tr -d ' ')" ]; then
      node -e 'const fs=require("fs");fs.writeFileSync(".env",fs.readFileSync(".env","utf8").replace(/^STICKER_PACK_NAME=.*$/m,"STICKER_PACK_NAME="+process.argv[1]))' "$nome"
    fi
  fi
  ok '.env criado (pode ser editado depois)'
else
  ok '.env já existe'
fi

if [ "${1:-}" = '--so-preparar' ]; then ok 'tudo pronto (o bot não foi ligado)'; exit 0; fi

passo 'Ligando o bot'
[ -f sessao/creds.json ] || printf '%s\n' '   Na primeira vez, abra http://localhost:3999 e escaneie o QR pelo WhatsApp do bot.'
printf '%s\n' '   Para desligar, aperte Ctrl + C.'
ABRIR_QR=true npm start --silent

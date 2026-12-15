#!/usr/bin/env bash
# Instala o que falta e liga o bot no macOS, no Linux ou no Termux (Android).
# Uso: abra o Terminal nesta pasta e rode:  bash iniciar-mac-linux.sh   (no Termux: bash iniciar-termux.sh)
# Para só preparar (sem ligar):            bash iniciar-mac-linux.sh --so-preparar
set -euo pipefail
cd "$(dirname "$0")"

passo() { printf '\n\033[36m>> %s\033[0m\n' "$1"; }
ok() { printf '   \033[32mOK: %s\033[0m\n' "$1"; }
erro() { printf '\n\033[31m%s\033[0m\n' "$1"; exit 1; }
tem() { command -v "$1" >/dev/null 2>&1; }
apk_instalar() {
  if [ "$(id -u)" -eq 0 ]; then apk add --no-cache "$@"
  elif tem doas; then doas apk add --no-cache "$@"
  elif tem sudo; then sudo apk add --no-cache "$@"
  else erro 'Para instalar pacotes no Alpine, rode como root ou instale o doas/sudo.'; fi
}

# Termux (Android): tem apt mas não tem sudo, e os pacotes se instalam com "pkg".
termux() { [ -n "${TERMUX_VERSION:-}" ] || [ -d /data/data/com.termux/files/usr ]; }

instalar() { # instalar <pacote-brew> <pacote-apt>
  if termux; then pkg install -y "$2"
  elif tem brew; then brew install "$1"
  elif tem apk; then apk_instalar "$2"
  elif tem apt-get; then sudo apt-get update && sudo apt-get install -y "$2"
  elif tem dnf; then sudo dnf install -y "$2"
  else erro "Não sei instalar $1 neste sistema. Instale manualmente e rode de novo."; fi
}

echo '============================================='
echo '   Figurinhas com som para WhatsApp'
echo '============================================='

passo 'Conferindo o Node.js'
versao_ok() { tem node && node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=12)?0:1)'; }
if ! versao_ok; then
  if termux; then pkg install -y nodejs-lts
  elif tem brew; then brew install node; else
    if tem apk; then apk_instalar nodejs npm
    else erro "Precisa do Node.js 22.12 ou mais novo. Instale a versão LTS em https://nodejs.org (ou com nvm) e rode de novo."; fi
  fi
  if ! versao_ok; then
    if tem apk; then erro 'O Node.js do Alpine ainda é antigo. Atualize o Alpine para uma versão com Node.js 22.12 ou mais novo.'; fi
    erro 'O Node.js instalado ainda é antigo. Instale a versão LTS em https://nodejs.org.'
  fi
fi
ok "Node.js $(node -v)"

passo 'Conferindo o FFmpeg'
# Lê a lista de encoders uma vez só e procura nela (sem "ffmpeg | grep -q": com pipefail, o grep fecha o cano
# antes de o ffmpeg terminar de escrever e a conferência falha mesmo com tudo instalado).
faltando=''
ffmpeg_ok() {
  faltando='ffmpeg'; tem ffmpeg || return 1
  faltando='ffprobe'; tem ffprobe || return 1
  local encoders e
  encoders="$(ffmpeg -hide_banner -encoders 2>/dev/null || true)"
  for e in libwebp_anim libwebp libopus libx264; do
    faltando="o encoder $e"
    grep -q "[[:space:]]$e[[:space:]]" <<<"$encoders" || return 1
  done
  faltando=''
}
if ! ffmpeg_ok; then instalar ffmpeg ffmpeg; fi
ffmpeg_ok || erro "Falta no FFmpeg instalado: $faltando. Instale um FFmpeg completo (com libwebp, libopus e libx264)."
ok 'FFmpeg completo'

# yt-dlp (opcional): reserva para links do Instagram e do YouTube que os baixadores simples não conseguem.
# Fica velho rápido (os sites mudam), então é atualizado a cada abertura. Falhar aqui não impede o bot.
if ! tem yt-dlp; then
  if termux; then { pkg install -y python >/dev/null 2>&1 && pip install -q -U yt-dlp >/dev/null 2>&1; } || true
  elif tem brew; then brew install yt-dlp >/dev/null 2>&1 || true
  elif tem apk; then
    if [ "$(id -u)" -eq 0 ]; then apk add --no-cache yt-dlp >/dev/null 2>&1 || true
    elif tem doas; then doas apk add --no-cache yt-dlp >/dev/null 2>&1 || true
    elif tem sudo; then sudo apk add --no-cache yt-dlp >/dev/null 2>&1 || true; fi
  elif tem pipx; then pipx install yt-dlp >/dev/null 2>&1 || true; fi
else
  if ! tem apk; then
    { yt-dlp -U || { tem brew && brew upgrade yt-dlp; } || { tem pipx && pipx upgrade yt-dlp; } || pip install -q -U yt-dlp; } >/dev/null 2>&1 || true
  fi
fi
if tem yt-dlp; then ok 'yt-dlp disponível'; elif tem apk; then echo '   Sem o yt-dlp (opcional): instale com apk add yt-dlp para melhorar links do Instagram e YouTube.'
else echo '   Sem o yt-dlp (opcional): links do Instagram e alguns do YouTube podem falhar. Para instalar: pip install -U yt-dlp'; fi

passo 'Instalando as dependências do bot'
if [ ! -d node_modules ] || [ package-lock.json -nt node_modules ]; then
  # No Termux os pacotes opcionais com código nativo (canvas, sharp) não compilam; o bot não precisa deles.
  if termux; then npm ci --no-audit --no-fund --omit=peer --ignore-scripts
  else npm ci --no-audit --no-fund; fi
  touch node_modules
fi
ok 'dependências prontas'

passo 'Conferindo a configuração (.env)'
if [ ! -f .env ]; then
  cp .env.example .env
  if [ "${1:-}" != "--so-preparar" ] && [ -t 0 ]; then
    read -r -p '   Nome que vai aparecer nas figurinhas (Enter para "Criada por Dexter"): ' nome
    if [ -n "${nome// }" ]; then
      node -e 'const fs=require("fs");fs.writeFileSync(".env",fs.readFileSync(".env","utf8").replace(/^STICKER_PACK_NAME=.*$/m,"STICKER_PACK_NAME="+process.argv[1]))' "$nome"
    fi
  fi
  ok '.env criado (dá para mudar depois editando o arquivo .env)'
else
  ok '.env já existe'
fi

if [ "${1:-}" = "--so-preparar" ]; then ok 'tudo pronto (o bot não foi ligado)'; exit 0; fi

if termux; then
  # No mesmo celular não dá para escanear o QR da própria tela: conecta pelo código, com o número do bot.
  if [ ! -f sessao/creds.json ] && ! grep -q '^PAIRING_NUMBER=[0-9+]' .env && [ -t 0 ]; then
    passo 'Como conectar o WhatsApp'
    echo '   Se o WhatsApp do bot está NESTE celular, digite o número dele (com DDD) para conectar por código.'
    read -r -p '   Número do bot (Enter para usar QR code, se o WhatsApp está em outro celular): ' numero
    numero="$(printf '%s' "$numero" | tr -cd '0-9')"
    if [ -n "$numero" ]; then
      node -e 'const fs=require("fs");let t=fs.readFileSync(".env","utf8");t=/^PAIRING_NUMBER=.*$/m.test(t)?t.replace(/^PAIRING_NUMBER=.*$/m,"PAIRING_NUMBER="+process.argv[1]):t.replace(/\n?$/,"\nPAIRING_NUMBER="+process.argv[1]+"\n");fs.writeFileSync(".env",t)' "$numero"
      ok 'vou mostrar um código para digitar no WhatsApp'
    fi
  fi
  # Sem isso o Android pausa o Termux com a tela apagada e o bot para de responder.
  if tem termux-wake-lock; then termux-wake-lock; ok 'Termux liberado para rodar com a tela apagada'; fi
  passo 'Ligando o bot'
  echo '   Para desligar o bot, aperte Ctrl + C. Deixe o Termux aberto em segundo plano.'
  npm start --silent
  exit $?
fi

passo 'Ligando o bot'
[ -f sessao/creds.json ] || echo '   Na primeira vez, o navegador vai abrir com um QR code. No celular do bot: WhatsApp > Configurações > Aparelhos conectados > Conectar um aparelho.'
echo '   Para desligar o bot, aperte Ctrl + C.'
ABRIR_QR=true npm start --silent

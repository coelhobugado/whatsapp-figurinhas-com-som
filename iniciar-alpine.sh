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
# Prefere a versão compilada por este inicializador nas próximas aberturas.
export PATH="/usr/local/bin:$PATH"
ffmpeg_ok() {
  tem ffmpeg && tem ffprobe || return 1
  encoders="$(ffmpeg -hide_banner -encoders 2>/dev/null || true)"
  for encoder in libwebp_anim libwebp libopus libx264; do
    printf '%s\n' "$encoders" | grep -q "[[:space:]]$encoder[[:space:]]" || return 1
  done
  # !video e !foto também precisam LER a figurinha animada.
  ffmpeg -hide_banner -demuxers 2>/dev/null | grep -q '[[:space:]]webp_anim[[:space:]]' || return 1
}

# Consulta a versão estável publicada. Não trata uma versão fixa como a mais recente.
ffmpeg_mais_novo=''
pagina_ffmpeg="$(node -e 'fetch("https://ffmpeg.org/download.html", { signal: AbortSignal.timeout(10000) }).then(r => { if (!r.ok) throw Error(r.status); return r.text(); }).then(t => { const found=[...t.matchAll(/ffmpeg-([0-9]+(?:\.[0-9]+)+)\.tar\.xz/g)].map(m=>m[1]); found.sort((x,y)=>{const a=x.split(".").map(Number),b=y.split(".").map(Number); for(let i=0;i<Math.max(a.length,b.length);i++)if((a[i]||0)!==(b[i]||0))return (b[i]||0)-(a[i]||0); return 0}); if(found[0])process.stdout.write(found[0]); }).catch(() => {})' 2>/dev/null || true)"
if [ -n "$pagina_ffmpeg" ]; then ffmpeg_mais_novo="$pagina_ffmpeg"; fi
versao_ffmpeg="$(ffmpeg -version 2>/dev/null | sed -n '1s/^ffmpeg version \([0-9][0-9.]*\).*/\1/p' || true)"
ffmpeg_atual() {
  ffmpeg_ok || return 1
  [ -n "$ffmpeg_mais_novo" ] || return 0
  node -e 'const a=process.argv[1].split(".").map(Number), b=process.argv[2].split(".").map(Number); for(let i=0;i<Math.max(a.length,b.length);i++){if((a[i]||0)!==(b[i]||0))process.exit((a[i]||0)>(b[i]||0)?0:1)}' "$versao_ffmpeg" "$ffmpeg_mais_novo"
}

if ! ffmpeg_atual; then
  [ -n "$ffmpeg_mais_novo" ] || erro 'Não consegui consultar a versão oficial do FFmpeg. Confira a internet e tente de novo.'
  passo "Instalando FFmpeg $ffmpeg_mais_novo com suporte a WebP animado"
  # O apk da versão estável pode continuar no FFmpeg 8; o código oficial é instalado
  # em /usr/local, sem substituir bibliotecas ou arquivos gerenciados pelo apk.
  apk_instalar build-base pkgconf curl ca-certificates gnupg xz tar libwebp-dev opus-dev x264-dev
  case "$(uname -m)" in x86_64|i?86) apk_instalar nasm ;; esac
  pasta_ffmpeg="$(mktemp -d "${TMPDIR:-/tmp}/figurinhas-ffmpeg.XXXXXX")" || erro 'Não consegui criar a pasta temporária do FFmpeg.'
  (
    cd "$pasta_ffmpeg" || exit 1
    url_ffmpeg="https://ffmpeg.org/releases/ffmpeg-$ffmpeg_mais_novo.tar.xz"
    curl --proto '=https' --proto-redir '=https' --fail --location --silent --show-error --retry 3 "$url_ffmpeg" -o ffmpeg.tar.xz || exit 1
    curl --proto '=https' --proto-redir '=https' --fail --location --silent --show-error --retry 3 "$url_ffmpeg.asc" -o ffmpeg.tar.xz.asc || exit 1
    curl --proto '=https' --proto-redir '=https' --fail --location --silent --show-error --retry 3 'https://ffmpeg.org/ffmpeg-devel.asc' -o chave.asc || exit 1
    export GNUPGHOME="$pasta_ffmpeg/gpg"
    mkdir -m 700 "$GNUPGHOME" || exit 1
    gpg --batch --import chave.asc >/dev/null 2>&1 || exit 1
    gpg --batch --status-fd 1 --verify ffmpeg.tar.xz.asc ffmpeg.tar.xz >assinatura.txt 2>/dev/null || exit 1
    grep -q '^\[GNUPG:\] VALIDSIG FCF986EA15E6E293A5644F10B4322F04D67658D8 ' assinatura.txt || exit 1
    tar -xf ffmpeg.tar.xz || exit 1
    cd "ffmpeg-$ffmpeg_mais_novo" || exit 1
    ./configure --prefix=/usr/local --enable-gpl --enable-libwebp --enable-libopus --enable-libx264 || exit 1
    make -j2 || exit 1
    [ "$(./ffmpeg -version | sed -n '1s/^ffmpeg version \([0-9][0-9.]*\).*/\1/p')" = "$ffmpeg_mais_novo" ] || exit 1
    ./ffmpeg -hide_banner -demuxers | grep -q '[[:space:]]webp_anim[[:space:]]' || exit 1
    if [ "$(id -u)" -eq 0 ]; then make install
    elif tem doas; then doas make install
    elif tem sudo; then sudo make install
    else erro 'Para instalar o FFmpeg, rode como root ou instale doas/sudo.'; fi
  ) || erro "Não consegui compilar o FFmpeg $ffmpeg_mais_novo. Confira o erro acima."
  rm -rf -- "$pasta_ffmpeg"
  [ -x /usr/local/bin/ffmpeg ] && [ -x /usr/local/bin/ffprobe ] || erro 'A instalação do FFmpeg não criou os executáveis em /usr/local/bin.'
  versao_ffmpeg="$(ffmpeg -version | sed -n '1s/^ffmpeg version \([0-9][0-9.]*\).*/\1/p')"
fi
ffmpeg_atual || erro 'O FFmpeg instalado ainda não tem a versão ou os recursos necessários.'
export FFMPEG_PATH="$(command -v ffmpeg)" FFPROBE_PATH="$(command -v ffprobe)"
ok "FFmpeg $versao_ffmpeg completo ($(command -v ffmpeg))"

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

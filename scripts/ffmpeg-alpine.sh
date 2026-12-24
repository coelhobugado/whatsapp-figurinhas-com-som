#!/bin/sh
# Compila o FFmpeg oficial em Alpine e derivados com apk, quando o do apk não lê figurinha animada.
# Uso: sh scripts/ffmpeg-alpine.sh               compila só se nenhum instalado servir
#      sh scripts/ffmpeg-alpine.sh --atualizar   compila também se houver versão oficial mais nova
#      sh scripts/ffmpeg-alpine.sh --verificar   mostra as versões, sem instalar nada
#      sh scripts/ffmpeg-alpine.sh --pasta       diz qual usar; saída 0 = completo,
#                                                3 = não lê figurinha animada, 1 = nenhum serve
set -eu

erro() { printf 'FFmpeg: %s\n' "$1" >&2; exit 1; }
tem() { command -v "$1" >/dev/null 2>&1; }
modo="${1:-}"
case "$modo" in ''|--atualizar|--verificar|--pasta) ;; *) erro 'Use sem argumentos ou com --atualizar, --verificar ou --pasta.' ;; esac
tem apk || erro 'Este instalador precisa do gerenciador apk.'
tem node || erro 'Node.js precisa estar instalado antes do FFmpeg.'

admin() {
  if [ "$(id -u)" -eq 0 ]; then "$@"
  elif tem sudo; then sudo "$@"
  elif tem doas; then doas "$@"
  else erro 'Para instalar pacotes, rode como root ou instale sudo/doas.'; fi
}

versao() {
  "$1" -version 2>/dev/null | sed -n '1s/^ffmpeg version n\{0,1\}\([0-9][0-9.]*\).*/\1/p'
}

# O mínimo para o bot ligar e fazer figurinhas.
faz_figurinha() {
  [ -x "$1/ffmpeg" ] && [ -x "$1/ffprobe" ] || return 1
  encoders="$("$1/ffmpeg" -hide_banner -encoders 2>/dev/null || true)"
  for nome in libwebp_anim libwebp libopus libx264; do
    printf '%s\n' "$encoders" | grep -q "[[:space:]]$nome[[:space:]]" || return 1
  done
}

# !video e !foto também precisam LER a figurinha animada (FFmpeg 9.0 ou mais novo).
completo() {
  faz_figurinha "$1" || return 1
  "$1/ffmpeg" -hide_banner -demuxers 2>/dev/null | grep -q '[[:space:]]webp_anim[[:space:]]'
}

# Só estas pastas: instalações pessoais podem sumir ou não estar no PATH do serviço do bot.
# Um FFmpeg completo em qualquer uma ganha de um incompleto.
bin_atual=''
situacao=1
for pasta in /usr/local/bin /usr/bin; do
  if completo "$pasta"; then bin_atual=$pasta; situacao=0; break; fi
  if [ "$situacao" -eq 1 ] && faz_figurinha "$pasta"; then bin_atual=$pasta; situacao=3; fi
done
if [ "$modo" = --pasta ]; then printf '%s' "$bin_atual"; exit "$situacao"; fi
atual=''
if [ -n "$bin_atual" ]; then atual="$(versao "$bin_atual/ffmpeg" || true)"; fi
if [ -z "$modo" ] && [ "$situacao" -eq 0 ]; then printf 'FFmpeg %s completo em %s.\n' "$atual" "$bin_atual"; exit 0; fi

# A página oficial lista as versões estáveis; escolher a maior evita depender da ordem do HTML.
mais_nova="$(node -e 'fetch("https://ffmpeg.org/download.html",{signal:AbortSignal.timeout(10000)}).then(r=>{if(!r.ok)throw Error(r.status);return r.text()}).then(t=>{const v=[...t.matchAll(/ffmpeg-([0-9]+(?:\.[0-9]+)+)\.tar\.xz/g)].map(x=>x[1]);v.sort((a,b)=>{const x=a.split(".").map(Number),y=b.split(".").map(Number);for(let i=0;i<Math.max(x.length,y.length);i++)if((x[i]||0)!==(y[i]||0))return(y[i]||0)-(x[i]||0);return 0});if(v[0])process.stdout.write(v[0])}).catch(()=>{})' 2>/dev/null || true)"

[ -n "$mais_nova" ] || erro 'Não consegui consultar a versão oficial. Confira a internet e tente de novo.'

comparar() {
  node -e 'const a=process.argv[1].split(".").map(Number),b=process.argv[2].split(".").map(Number);for(let i=0;i<Math.max(a.length,b.length);i++){if((a[i]||0)!==(b[i]||0)){process.stdout.write((a[i]||0)>(b[i]||0)?">":"<");process.exit()}}process.stdout.write("=")' "$1" "$2"
}

if [ -n "$atual" ] && [ "$situacao" -eq 0 ]; then
  case "$(comparar "$atual" "$mais_nova")" in
    '>'|'=') printf 'FFmpeg %s completo; versão estável oficial: %s.\n' "$atual" "$mais_nova"; exit 0 ;;
  esac
fi
printf 'FFmpeg instalado: %s; versão estável oficial: %s.\n' "${atual:-ausente}" "$mais_nova"
[ "$modo" != --verificar ] || exit 0

# Estes pacotes são necessários ao bot (o zlib é para ler PNG). Extras ampliam a compatibilidade
# com vídeos e áudio, mas não impedem a instalação em derivados sem esses pacotes.
admin apk add --upgrade --no-cache build-base pkgconf curl ca-certificates gnupg xz tar libwebp-dev opus-dev x264-dev zlib-dev
case "$(uname -m)" in x86_64|i?86) admin apk add --upgrade --no-cache nasm ;; esac
opcoes=''
for item in x265-dev:libx265 lame-dev:libmp3lame libvpx-dev:libvpx openssl-dev:openssl libass-dev:libass libvorbis-dev:libvorbis dav1d-dev:libdav1d aom-dev:libaom libva-dev:vaapi sdl2-dev:ffplay; do
  pacote=${item%%:*}
  opcao=${item#*:}
  if admin apk add --upgrade --no-cache "$pacote"; then
    opcoes="$opcoes --enable-$opcao"
  else
    printf 'FFmpeg: pacote opcional %s indisponível; seguindo sem ele.\n' "$pacote" >&2
  fi
done

tmp="$(mktemp -d "${TMPDIR:-/tmp}/figurinhas-ffmpeg.XXXXXXXX")" || erro 'Não consegui criar a pasta temporária.'
trap 'rm -rf -- "$tmp"' EXIT
trap 'exit 1' HUP INT TERM
cd "$tmp"
baixar() { curl --proto '=https' --proto-redir '=https' --fail --silent --show-error --location --retry 3 --connect-timeout 20 "$1" -o "$2"; }
url="https://ffmpeg.org/releases/ffmpeg-$mais_nova.tar.xz"
baixar "$url" fonte.tar.xz
baixar "$url.asc" fonte.asc
baixar 'https://ffmpeg.org/ffmpeg-devel.asc' chave.asc
export GNUPGHOME="$tmp/gpg"
mkdir -m 700 "$GNUPGHOME"
gpg --batch --import chave.asc >/dev/null 2>&1
gpg --batch --status-fd 1 --verify fonte.asc fonte.tar.xz >assinatura.txt
grep -q '^\[GNUPG:\] VALIDSIG FCF986EA15E6E293A5644F10B4322F04D67658D8 ' assinatura.txt || erro 'Assinatura oficial do FFmpeg não confirmada.'
tar -xf fonte.tar.xz
cd "ffmpeg-$mais_nova"
# A expansão de opcoes é intencional: cada item é um argumento --enable-... fixo.
# shellcheck disable=SC2086
./configure --prefix=/usr/local --disable-debug --disable-doc --enable-gpl --enable-version3 --enable-libwebp --enable-libopus --enable-libx264 $opcoes
jobs="$(getconf _NPROCESSORS_ONLN 2>/dev/null || printf 2)"
case "$jobs" in ''|*[!0-9]*) jobs=2 ;; esac
[ "$jobs" -le 4 ] || jobs=4
make -j"$jobs"

[ "$(versao ./ffmpeg)" = "$mais_nova" ] || erro 'Versão compilada diferente da versão baixada.'
completo . || erro 'A compilação não contém os recursos exigidos pelo bot.'
./ffmpeg -y -v error -f lavfi -i testsrc2=size=64x64:rate=5 -frames:v 2 -c:v libwebp_anim animado.webp
[ -s animado.webp ] || erro 'Falhou o teste de WebP animado.'
./ffmpeg -y -v error -f lavfi -i color=size=64x64 -f lavfi -i sine=frequency=440 -t 0.4 -c:v libx264 -c:a libopus teste.mkv
./ffprobe -v error -show_entries stream=codec_name teste.mkv | grep -q 'codec_name=opus' || erro 'Falhou o teste de Opus.'
./ffprobe -v error -show_entries stream=codec_name teste.mkv | grep -q 'codec_name=h264' || erro 'Falhou o teste de H.264.'

admin make install
[ -x /usr/local/bin/ffmpeg ] && [ -x /usr/local/bin/ffprobe ] || erro 'A instalação não criou ffmpeg e ffprobe em /usr/local/bin.'
[ "$(versao /usr/local/bin/ffmpeg)" = "$mais_nova" ] || erro 'A versão instalada não corresponde à versão compilada.'
completo /usr/local/bin || erro 'O FFmpeg instalado não tem os recursos exigidos.'
printf 'FFmpeg %s instalado e testado em /usr/local/bin.\n' "$mais_nova"

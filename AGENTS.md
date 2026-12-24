# AGENTS.md — guia para assistentes de IA

> Este arquivo é para **você, IA** (Claude, ChatGPT, Copilot, Cursor etc.).
> O `README.md` é para humanos. Aqui está o que você precisa saber para **mexer no projeto**
> e para **explicar ao seu usuário** como instalar, usar e alterar o bot, em linguagem simples.

---

## 1. O projeto em uma frase

Bot de WhatsApp (Node.js + TypeScript + Baileys + FFmpeg) que recebe um vídeo com a legenda `!som`
e devolve uma **figurinha animada que toca o áudio do vídeo**. Também faz figurinha comum (`!fig`).
Os dois aceitam link de TikTok/Instagram/YouTube/X no lugar do vídeo (`!som <link>`, `!fig <link>`).

Roda no computador do usuário, conectado a um número de WhatsApp como "aparelho conectado" (via QR code).

## 2. Como falar com o usuário

O usuário típico **não é programador**. Ele quer o bot funcionando e talvez mudar o nome da figurinha.

- Fale em **português do Brasil**, frases curtas, sem jargão. Diga "terminal", não "shell"; "pasta", não "diretório".
- Dê **um passo de cada vez** e peça para ele confirmar o que apareceu na tela antes do próximo.
- Mostre comandos em blocos de código prontos para copiar. Diga **onde** digitar (terminal, dentro da pasta do projeto).
- Pergunte o **sistema operacional** (Windows, macOS, Linux) antes de passar comandos de instalação.
- Quando algo der errado, peça a **mensagem exata** do terminal (sem números de telefone) e use a tabela da seção 7.
- Avise dos riscos uma vez, sem sermão: é cliente **não oficial** do WhatsApp; o número pode ser bloqueado se abusar. Recomende um **número separado**.

### Explicação pronta (adapte)

> "Esse programa fica rodando no seu computador e se conecta a um número de WhatsApp, como o WhatsApp Web.
> Quando alguém manda um vídeo para esse número com a palavra `!som`, ele transforma o vídeo em uma figurinha
> que toca o som e manda de volta. Para funcionar, o computador precisa ficar ligado com o programa aberto."

## 3. Roteiro de instalação para guiar o usuário

**Caminho mais fácil (recomende primeiro):**

- **Windows:** baixar o ZIP do GitHub (**Code › Download ZIP**), extrair e dar dois cliques em `INICIAR-WINDOWS.bat`.
  Ele instala Node.js e FFmpeg pelo `winget` se faltarem (sem winget, ou se ele falhar, baixa as versões portáteis de nodejs.org,
  gyan.dev e do GitHub do yt-dlp para `%LOCALAPPDATA%igurinhas-com-som`, confere o SHA-256 e põe no PATH do usuário), roda `npm ci`, cria o `.env` (perguntando o nome das figurinhas)
  e liga o bot abrindo o QR no navegador. Se o Windows mostrar "O Windows protegeu o computador":
  **Mais informações › Executar assim mesmo**. Se disser que não achou o FFmpeg logo após instalar: fechar e abrir de novo.
- **macOS/Linux:** `bash iniciar-mac-linux.sh` na pasta do projeto (usa Homebrew/apt quando possível).
- **Alpine e derivados com `apk`:** `sh iniciar-alpine.sh` na pasta do projeto (independente do inicializador macOS/Linux e de Bash; detecta `apk` sem conferir nome ou versão do sistema). Atualiza os pacotes necessários com `apk add --upgrade`; usa o FFmpeg do `apk` se ele tiver o leitor `webp_anim` (9.0+); senão, `scripts/ffmpeg-alpine.sh` baixa o código oficial assinado, compila (uns 10 min, uma vez só, `Ctrl + C` pula) e instala em `/usr/local`. Se falhar, o bot abre com o FFmpeg do `apk`, sem `!video`/`!foto` de figurinha animada, e só tenta de novo quando o `npm ci` rodar outra vez (marca em `node_modules/.alpine-ffmpeg-falhou`). Respeita `FFMPEG_PATH` do `.env`. Tenta atualizar `yt-dlp` sem pedir senha em cada abertura. Instala npm com `--omit=peer --ignore-scripts` para evitar a compilação de `canvas`/`sharp`; repete a instalação se uma tentativa falhou.
- Os três inicializadores aceitam um modo de teste que prepara tudo sem ligar o bot: `scripts/iniciar.ps1 -SoPreparar` / `bash iniciar-mac-linux.sh --so-preparar` / `sh iniciar-alpine.sh --so-preparar`.

**Caminho manual (se o fácil falhar):**

1. **Instalar Node.js 22.12 ou mais novo** — https://nodejs.org (versão LTS). Conferir: `node -v`.
2. **Instalar FFmpeg** (precisa ter `libwebp`, `libopus`, `libx264`; o bot confere ao iniciar):
   - Windows: `winget install Gyan.FFmpeg` (depois **fechar e abrir o terminal** de novo)
   - macOS: `brew install ffmpeg`
   - Linux: `sudo apt install ffmpeg`
   - Conferir: `ffmpeg -version`
3. **Entrar na pasta do projeto** no terminal (`cd caminho/whatsapp-figurinhas-com-som`).
4. `npm install`
5. Criar o arquivo de configuração: `cp .env.example .env` (Windows: `copy .env.example .env`).
6. `npm start`
7. Vai aparecer um **QR code** no terminal (ou abrir http://localhost:3999). No celular do número do bot:
   **Configurações › Aparelhos conectados › Conectar um aparelho** e escanear.
8. Apareceu `Bot conectado.` → pronto. Testar mandando um vídeo com a legenda `!som` para o número do bot.

Para desligar: `Ctrl + C` no terminal. Nas próximas vezes basta `npm start` (a sessão fica salva em `sessao/`).

**Atualização:** o bot se atualiza sozinho ao abrir (antes de conectar) e depois a cada 6 horas, só para **versões publicadas**
(git `--ff-only` até a tag `v1.2.3` mais nova, ou o `.tar.gz` anexado à release mais nova, guardando a tag em `.versao`) e reabre pelo
inicializador. Commit no `main` não chega a ninguém sozinho. **Publicar uma versão:** ajustar `version` no `package.json`, criar a tag
`vX.Y.Z` e dar push nela; o workflow `release.yml` testa, monta o `.zip`/`.tar.gz` e cria a release. Tag com hífen (`v0.2.0-beta.1`)
vira pré-lançamento e os bots não se atualizam para ela.

**Termux (Android):** `bash iniciar-termux.sh` instala com `npm ci --omit=peer --ignore-scripts` (canvas e sharp não compilam lá) e
conecta por código (`PAIRING_NUMBER`), porque não dá para escanear o QR na própria tela. O CI roda os testes dentro do Termux. Para desligar: digitar `atualizar off` na janela do bot, mandar `!atualizar off` pelo
WhatsApp (só o número do bot ou `ADMIN_NUMBERS`), ou `AUTO_UPDATE=false` no `.env`. Quem instalou antes dessa função precisa
atualizar à mão uma vez (baixar o ZIP de novo mantendo `sessao/` e `.env`, ou `git pull`).

## 4. Comandos do bot (o que o usuário final digita no WhatsApp)

| Comando | Apelidos | Faz |
|---|---|---|
| `!som` | `!fs`, `!figsom` | Figurinha animada **com som** (vídeo, GIF, vídeo como documento, ou link) |
| `!fig` | `!figurinha`, `!f`, `!s` | Figurinha comum, sem som (foto, vídeo, GIF, ou link) |
| `!img+som` | — | Respondendo a uma foto: usa a foto como visual e o áudio do link (até 30 s por padrão) |
| `!vid+som` | — | Respondendo a um vídeo: usa o vídeo como visual e o áudio do link (10 s por padrão; intervalo escolhido até 30 s) |
| `!video` | `!vídeo`, `!mp4`, `!v` | **Respondendo a uma figurinha**: vira MP4 (com o som se for figurinha com som; animada sem som vira GIF; de imagem, vídeo parado de 5 s). `preto` muda o fundo |
| `!foto` | `!img`, `!imagem`, `!toimg` | Respondendo a uma figurinha: vira foto JPEG (primeiro quadro). `preto` muda o fundo |
| `!roubar` | `!renomear`, `!take`, `!rename`, `!steal` | Respondendo a uma figurinha: `!roubar Pacote \| Autor` devolve a mesma figurinha com outro nome (mantém emojis e som). Sem figurinha citada ou sem nome, responde `STEAL_HELP` explicando como se faz (`parseStealArgs` em `src/commands.ts`, `handleSteal` em `src/bot.ts`) |
| `!som` com áudio da conversa | — | A foto ou vídeo é mandada **respondendo ao áudio** (`findQuotedAudio`), ou em dois passos: responder ao áudio com `!som` e, em até 10 min, `!som` na foto (`chosenAudio` em `src/bot.ts`). Usa o mesmo caminho do `!img+som` (`handleLinkedAudio`). Áudio de ouvir uma vez é ignorado |
| `!texto` | `!txt` | Figurinha comum com texto: `!texto baixo` ou `!texto cima \| baixo`. Em `!som`, `!fig`, `!img+som` e `!vid+som`, o texto vai entre aspas (`parseStickerText`). Vale também respondendo a figurinha parada |
| `!salvar` | `!guardar`, `!save` | Respondendo a uma figurinha: guarda na coleção da conversa; `!<nome>` manda de novo (comando interno `salva`). `!colecao` (`!salvas`) lista; `!apagar <nome>`: quem salvou, adms ou dono |
| `!ajuda` | `!menu`, `!help`, `!comandos` | Menu curto (`helpText` em `src/commands.ts`): uma linha a mais para adms (`!painel`) e para o dono (`!dono`). Tópicos: `!ajuda link/imgsom/trecho/video/limites/roubar/painel/dono`. Comando quase certo (`!fgi`) recebe "Quis dizer !fig?" (`suggestCommand`) |
| `!dono` | `!owner` | **Só dono**: painel numa enquete (`sendOwnerHub`) com conexão, fila, grupos, privado e atalhos |
| `!atualizar` | `!update` | **Só dono** (número do bot ou `ADMIN_NUMBERS`): atualiza agora; `off`/`on` desliga/liga a automática |
| `!erros` | `!erro`, `!logs` | **Só dono**: últimos erros; `!erros <ref>` mostra o detalhe técnico de um |
| `!painel`, `!silenciar`, `!ativar`, `!soadm`, `!auto`, `!pacote` | `!config`; `!bloquear`/`!mutar`; `!liberar`/`!desmutar`; `!autofig`; `!nomepacote` | **Adms do grupo** (dentro dele; `isGroupAdmin` confere a lista de adms, o bot não precisa ser adm) e o dono (também do privado: `!auto 3 on`). `handleGroupAdminCommand` em `src/bot.ts` |
| `!entrar`, `!grupos`, `!sair`, `!privado` | `!join`, `!leave` | **Só dono**: entrar por link (`groupAcceptInvite`), lista numerada de todos os grupos (`groupFetchAllParticipating`; os números valem para a última lista), sair (pede `sim`), `!grupos novos silenciados`, `!grupos dono responde`/`calado` (dono atendido ou não nos grupos silenciados), `!privado off`. `handleOwnerGroupCommand` |

- Funciona mandando a mídia **com a legenda** ou **respondendo** a uma mídia/link com o comando.
- `inteiro` depois do comando (`!som inteiro`) mantém a imagem toda com bordas transparentes; o padrão corta o centro.
- **Trecho:** `!som 0:42 <link>` começa no 0:42 e usa 10 s; `!som 0:42-1:05` usa só esse pedaço (até 30 s com som, 10 s sem som). Vale para link e para vídeo
  enviado. Formatos: `42`, `42s`, `0:42`, `1:02:03`. Link do YouTube com `?t=42` já começa ali. Por link, só o trecho é baixado
  quando o vídeo é grande (funciona com vídeos de horas). Código: `parseClip` em `src/commands.ts`, `startSeconds`/`maxSeconds`
  em `src/convert.ts`, `fetchClip` em `src/link-download.ts`.
- Limites: **com som até 30 s** e 1 MB (vídeo enviado sai inteiro até 30 s; link sem fim de trecho sai com 10 s — `clipLength` em `src/commands.ts`); sem som até 10 s e 500 KB; vídeo enviado de até **16 MB**.
- Reações do bot: 🕒 na fila · ⏳ processando · 🔊 saiu com som · ✅ saiu sem som · ❌ erro.
- Todo erro volta como uma frase curta + `(erro CÓDIGO · ref abc123)`. Para o usuário dono entender o que houve:
  `!erros abc123` no WhatsApp, `erros abc123` na janela do bot, ou a linha com essa `ref` em `dados/erros.jsonl`.
  A tabela de códigos está no README (seção "Fila, anti-flood e quedas").

## 5. Configuração (`.env`) — mudanças que o usuário mais pede

| Pedido do usuário | O que mudar no `.env` |
|---|---|
| "Quero mudar o nome que aparece na figurinha" | `STICKER_PACK_NAME=Meu Nome` (e opcional `STICKER_PUBLISHER=`) |
| "Só eu / só meus amigos podem usar" | `ALLOWED_NUMBERS=5511999998888,5521988887777` (só dígitos, com 55 + DDD; número brasileiro sem o 55 ou com/sem o 9 também é reconhecido, via `phoneVariants` em `src/commands.ts`). Com `DEBUG=true`, o log mostra por que alguém foi recusado |
| "A porta 3999 está ocupada" | `QR_PORT=4000` |
| "O FFmpeg não é encontrado" | `FFMPEG_PATH=` e `FFPROBE_PATH=` com o caminho completo do executável |
| "Quero ver o que está acontecendo" | `DEBUG=true` |
| "Fila enche rápido" | `MAX_PENDING=40` (e, num computador bom, `MAX_PARALLEL=3`) |
| "Quero que responda o que chegou com ele desligado há mais tempo" | `MAX_MESSAGE_AGE_MINUTES=600` |
| "Quero que ligue junto com o Windows" | Dois cliques em `LIGAR-COM-O-WINDOWS.bat` (de novo desfaz) |
| "Quero fazer figurinha de arquivo que está no computador" | `LOCAL_INBOX=true`, abrir o bot de novo e abrir http://localhost:3998 (arrastar os arquivos) |
| "Quero abrir a página em outros aparelhos do meu Wi-Fi" | `LOCAL_INBOX_LAN_CIDR=192.168.0.0/24` (ajustar à rede). O estúdio pede a senha mostrada ao digitar `entrada` em qualquer aparelho, inclusive localhost |
| "Não quero que ele se atualize sozinho" | `AUTO_UPDATE=false` (ou digitar `atualizar off` na janela do bot) |
| "Só quero o bot em alguns grupos" / "Uso no meu número e ele responde em tudo" | Pelo WhatsApp, no privado do bot: `!grupos novos silenciados`, `!silenciar todos`, `!ativar <n>` nos certos e `!privado off`. Por grupo, os adms usam `!silenciar`, `!soadm on`, `!auto on` |
| "Quero usar o !atualizar do meu número" | `ADMIN_NUMBERS=5511999998888` (mesmo formato do `ALLOWED_NUMBERS`) |

Depois de mudar o `.env`, é preciso **parar (`Ctrl + C`) e rodar `npm start` de novo**.
Vazio em `ALLOWED_NUMBERS` = **qualquer pessoa** pode usar. O próprio número do bot sempre pode.

## 6. Mapa do código (para quando for alterar)

| Arquivo | Responsabilidade |
|---|---|
| `src/bot.ts` | Ponto de entrada. Lê `.env`, conecta no WhatsApp, recebe mensagens, fila, mensagens de erro amigáveis, reconexão |
| `src/commands.ts` | Lista de comandos/apelidos (`ALIASES`), texto do `!ajuda` (`HELP_TEXT`), achar mídia/link na mensagem ou na citada |
| `src/convert.ts` | Vídeo → WebP animado 512×512 (≤ 500 KB sem som; ≤ 1 MB e até 30 s com som) + áudio Ogg/Opus. Escada de qualidade `LADDER` e estimativa por amostras |
| `src/ffmpeg.ts` | Roda FFmpeg/ffprobe sem shell, `checkTools()`, `ConversionError` (mensagem para usuário) vs `ToolError` (só log) |
| `src/sound-sticker.ts` | Monta e envia a figurinha com som (`wrapSoundSticker`, com os campos do Baileys 7.2.2+), calcula o `streamingSidecar` |
| `src/sticker-text.ts` + `src/letras.json` | Texto na figurinha: quebra as linhas e desenha a camada RGBA em JS puro (o `drawtext` falta em vários FFmpeg). `letras.json` é o contorno da fonte Archivo (OFL, `src/letras-LICENCA.txt`); não tem emoji |
| `src/collection.ts` | Coleção de figurinhas por conversa em `dados/colecao/` (arquivos `.webp`/`.ogg` + `indice.json`, sem telefone nem id do grupo). Até 60 e 50 MB por conversa, 1 GB no total |
| `src/webp.ts` | Lê WebP e grava o nome do pacote (EXIF) |
| `src/link-download.ts` | Pega o vídeo de links do TikTok/Instagram/YouTube/X para `!som`/`!fig`, com fontes de reserva (+ `yt-dlp` opcional). No X, a 1ª fonte é o endereço público de incorporar posts (`cdn.syndication.twimg.com`, sem biblioteca); post privado ou sensível só pelo `yt-dlp`, e com login nem ele. Bibliotecas que falam com a plataforma (exceção: a fonte de reserva `tiktok-api-dl v2` usa o site SSSTik) e FFmpeg limitado a HTTPS. Busca só o trecho pedido (`fetchClip`) quando o vídeo é grande |
| `src/queue.ts` | `FairQueue`: vários pedidos em paralelo, vez da conversa menos atendida, nunca dois da mesma pessoa juntos, limites por pessoa/conversa/total, tempo máximo |
| `src/limits.ts` | Anti-flood: `RateLimiter` (por pessoa/grupo) e `Pacer` (ritmo de envio, sem perder mensagens) |
| `src/errors.ts` | `classifyError` (erro → código curto + mensagem), `ErrorLog` (`dados/erros.jsonl`, `!erros`). Erros de usuário: `ConversionError`/`LinkError` com `code` |
| `src/terminal.ts` | Janela do bot, minimalista: `header` (limpa a tela), `log.online/ok/fail/warn/info/update/debug` (uma linha "HH:MM símbolo texto  detalhe"), `log.block` (status, erros), prompt `›` (`attachPrompt`). Cores só em terminal de verdade e sem `NO_COLOR`; sem emoji (o cmd antigo não mostra). Use `log.*` em vez de `console.log`. Cada uso aparece como "+55 ... (Nome) usou !som" (em grupo, com o nome do grupo) — números só na janela, nunca em `dados/` |
| `src/sticker-export.ts` | `!video`/`!foto`: figurinha → MP4/JPEG com fundo branco ou preto. Animada precisa do leitor `webp_anim` do FFmpeg (`animatedWebpSupported`); sem ele, erro `FFMPEG-ANTIGO`. Animação em loop até o fim do áudio via vídeo intermediário (o WebP animado não aceita `-stream_loop`) |
| `src/sound-sticker.ts` (receber) | `stickerAudio()`: o áudio de uma figurinha com som recebida (`stickerMessage.audioMessage`, depois de `normalizeMessageContent`; também lê o campo antigo `soundStickerAudio` de pedidos salvos até a 0.7.1). Na RESPOSTA, o WhatsApp cita só a imagem: o som vem de `SoundMemory` (`dados/figurinhas-com-som.json`, pelo id da figurinha; guarda só chaves de download, as 1000 mais recentes) |
| `src/catch-up.ts` | `CatchUp`: acompanha as mensagens que chegam (`append`) ao conectar depois de um tempo desligado, para a janela avisar "pondo em dia..." quando demora e "em dia" quando termina. Só mostra; não muda o que o bot responde |
| `src/session.ts` | `openSession`: a sessão do WhatsApp em `sessao/`, com as chaves também na memória. Não grava em disco o segredo de cada mensagem (o Baileys 7.2 criaria um arquivo por mensagem, para sempre) e põe de lado, como `.corrompido`, arquivo cortado por queda de energia |
| `src/pending.ts` | Pedidos salvos em `dados/pedidos.json` para retomar depois de queda/atualização (abandona após 2 quedas: `TRAVOU`) |
| `scripts/ligar-com-windows.ps1` + `LIGAR-COM-O-WINDOWS.bat` | Atalho na pasta Inicializar do Windows (alterna ligado/desligado) |
| `src/qr-page.ts` | Página do QR, local por padrão; com `LOCAL_INBOX_LAN_CIDR`, acessível só na faixa Wi-Fi configurada durante a vinculação e com senha nos outros aparelhos |
| `src/web-studio.ts` + `src/studio-page.ts` + `src/studio-waiting-page.ts` | Estúdio opcional (`WEB_STUDIO=true` junto com `LOCAL_INBOX=true`) na porta 3998, acessível só em 127.0.0.1 por padrão. `LOCAL_INBOX_LAN_CIDR` permite a faixa Wi-Fi escolhida. Antes da conexão mostra o link do QR somente se `waitingForQr()` em `src/qr-page.ts` indicar QR pendente; durante reconexão mostra apenas que está conectando. Depois exige senha em qualquer aparelho, inclusive localhost. A página carrega o trecho e mostra o MP4 para conferência (com FFmpeg anterior ao 9.0, que não lê WebP animado, `showSticker` mostra a própria figurinha e o som); a figurinha é feita do arquivo original. Só envia ao próprio número, a `LOCAL_INBOX_TO`/`ADMIN_NUMBERS` ou a grupos ativos, com validação no servidor. `src/local-inbox.ts` protege as rotas com `checkCaller` e cookie de sessão. |
| `src/local-inbox.ts` + `src/inbox-page.ts` + `src/inbox-auth-page.ts` | "Mandar figurinhas do computador" (`LOCAL_INBOX=true`, porta `LOCAL_INBOX_PORT`): página em `/` para arrastar arquivos (mesma origem local, sem senha: `samePage`) e, para extensões/scripts com a senha de `dados/entrada-local.token`, `POST /figurinha` (WebP + som em base64) e `POST /arquivo` (arquivo cru). Só 127.0.0.1 por padrão; `LOCAL_INBOX_LAN_CIDR` libera a faixa IPv4 indicada, com conferência do IP de origem, Host e Origin, e exige senha em todos os pedidos dos outros aparelhos. No bot: `sendInboxSticker`/`sendInboxFile` mandam para `LOCAL_INBOX_TO`/1º `ADMIN_NUMBERS`; som de fora passa por `normalizeStickerAudio`, figurinha parada com som por `stillToAnimated` (`src/convert.ts`). "entrada" na janela mostra endereço e senha |
| `src/group-settings.ts` | ONDE e COMO o bot responde (`ALLOWED_NUMBERS` é QUEM): estado de cada grupo (ativo/silenciado), só adms, auto-figurinha e pacote, em `dados/grupos.json`; `NEW_GROUPS` e `PRIVATE_CHATS` no `.env`. Na 1ª vez, `adopt` deixa ativos os grupos em que o bot já está. Quem decide calar é `silenceReason` em `src/bot.ts`; o dono é atendido em tudo, menos com figurinha/menu num grupo silenciado (`silencesOwner`; `OWNER_IN_SILENCED_GROUPS=true` ou `!grupos dono responde` muda isso). Pausa por flood: `FloodGuard` em `src/limits.ts` |
| `src/poll-menu.ts` | Enquetes como botões: o WhatsApp não aceita mais botões de conta comum. `PollMenus.register` guarda a chave secreta de cada enquete (gerada pelo bot), `readVote` decifra o voto com `decryptPollVote` tentando os ids (número e @lid) do bot e de quem votou. Enquete vale 10 min; "tirar o voto" é ignorado; depois de cada ação o bot manda o painel de novo. Toda enquete precisa de 2+ opções (com 1 o WhatsApp não entrega e não avisa). Votos chegam em `messages.upsert` como `pollUpdateMessage` e vão para `handlePollVote` em `src/bot.ts`. O `!painel` dado num grupo vai para o PRIVADO de quem pediu (`sendPanelPrivately`; 1 a cada 30 s por pessoa; se falhar, vai no grupo), e o voto confere adm no grupo do painel (`isGroupAdminIn`). Um painel vivo por conversa e tipo: `livePanels` apaga o anterior |
| `src/wa-version.ts` | Versão do WhatsApp Web informada ao conectar: pergunta a atual a web.whatsapp.com (`whatsAppVersion`, guarda 6 h); se falhar, usa `FALLBACK_WA_VERSION` (**atualize a cada lançamento**). Versão velha dá erro 405 |
| `src/updater.ts` | Atualização automática: `checkForUpdate()` (git ou pacote do GitHub), `installTarball`, `saveEnvSetting`. Nunca toca `.env`, `sessao/`, `saida/`, `node_modules/` |
| `scripts/iniciar-bot.mjs` | O que o `npm start` roda: abre `src/bot.ts` e o reabre quando ele sai com 75 (atualizou) ou 76 (atualizou e precisa de `npm ci`). JS puro, só módulos do Node |
| `scripts/bot-termux.mjs` | Entrada auxiliar do Termux: carrega `.env`, registra `tsx` e abre o bot sem flags do Node, pois `process.execPath` pode apontar para o `linker64` do Android |
| `src/cli.ts` | `npm run converter -- video.mp4 [--trecho 0:42-0:47]` — testa a conversão sem WhatsApp, grava em `saida/` |
| `INICIAR-WINDOWS.bat` + `scripts/iniciar.ps1` | Instalador/inicializador de 1 clique no Windows (winget ou download portátil sem administrador, npm ci, .env, abre o QR) |
| `iniciar-mac-linux.sh` | O mesmo para macOS/Linux |
| `iniciar-alpine.sh` + `scripts/ffmpeg-alpine.sh` | Inicializador independente para Alpine e derivados: detecta `apk`, instala Node.js/npm/FFmpeg, prepara `.env` e liga o bot. O auxiliar compila o FFmpeg oficial só quando nenhum instalado lê figurinha animada (`--atualizar` força a versão mais nova, `--verificar` só mostra, `--pasta` diz ao inicializador qual usar) |
| `site/` + `.github/workflows/site.yml` | Página de apresentação (pt-BR, `es/`, `en/`), HTML puro sem etapa de montagem. Publicada à mão no GitHub Pages; fica fora do pacote da versão (`.gitattributes`). Mudou comando ou limite? Atualize os três idiomas |
| `scripts/bench.ts` | `npm run bench -- video.mp4` — mede tempo de cada etapa |
| `test/*.test.ts` | Testes (`node --test`), usam FFmpeg de verdade |

### Receitas comuns

- **Novo apelido de comando**: adicionar em `ALIASES` em `src/commands.ts` e, se fizer sentido, no `HELP_TEXT`.
- **Novo comando**: adicionar ao tipo `Command` e a `ALIASES` (`src/commands.ts`), tratar em `handle()` em `src/bot.ts`, atualizar `HELP_TEXT`, o `README.md` e um teste em `test/commands.test.ts`.
- **Mudar um texto que o bot responde**: as mensagens de erro ficam em `classifyError` (`src/errors.ts`) e nas
  `ConversionError`/`LinkError`; as outras em `src/bot.ts` (`trySoundSticker`, `handle`, `onMessage`, `refusalNotice`) e `HELP_TEXT` em `src/commands.ts`.
- **Novo tipo de erro**: lançar `ConversionError(mensagem, 'CODIGO')` (ou `LinkError`) se a mensagem for para o usuário;
  para erros de sistema, ensinar `classifyError` a reconhecê-lo. Pôr o código na tabela do README e um caso em `test/resiliencia.test.ts`.
- **Mudar limites de figurinha** (10 s, 16 MB, 500 KB): constantes no topo de `src/convert.ts`. A figurinha **com som** tem limites próprios, medidos em teste: `MAX_SOUND_SECONDS` (30; **não aumente**: desde dez/2026 o WhatsApp corta o som em ~30 s, issue #24) e `MAX_SOUND_BYTES` (1 MB; **não aumente**: medido em dez/2026, de 1,07 MB para cima o som toca mas a imagem não aparece). Os limites 512 px / 500 KB / 100 KB da figurinha sem som vêm do WhatsApp — **não aumente**, a figurinha passa a ser recusada.
- **Testar conversão sem WhatsApp**: `npm run converter -- video.mp4 [--inteiro]`.

## 7. Problemas comuns → o que dizer ao usuário

| Mensagem / sintoma | Causa | Solução para passar ao usuário |
|---|---|---|
| `O FFmpeg instalado não tem o encoder "..."` | FFmpeg incompleto | Instalar o build completo (Windows: `winget install Gyan.FFmpeg` ou "full" do gyan.dev) |
| `"ffmpeg" não foi encontrado` | Não instalado ou fora do PATH | Instalar; no Windows fechar e reabrir o terminal; ou usar `FFMPEG_PATH` no `.env` |
| `node` não reconhecido / erro de versão | Node ausente ou < 22.12 | Instalar Node LTS em nodejs.org |
| QR não aparece | Terminal não desenha | Abrir http://localhost:3999 |
| Logo depois de ficar horas desligado, o bot não responde por uns minutos ("pondo em dia as mensagens...") | O WhatsApp entrega o que chegou com ele desligado e o Baileys decifra uma por vez, antes das novas (fila `messageMutex`) | Esperar o "em dia com as mensagens"; os pedidos feitos nesse tempo são respondidos depois. No código: `CatchUp` em `src/catch-up.ts`; as chaves ficam em memória (`src/session.ts`) para isso andar mais rápido |
| Bot não responde | Número não liberado, ou mensagem antiga (> 3 h, `MAX_MESSAGE_AGE_MINUTES`) | Conferir `ALLOWED_NUMBERS`; rodar com `DEBUG=true` |
| `Outra cópia do bot abriu esta mesma sessão` | Dois bots abertos | Fechar o outro terminal |
| `O celular desconectou o bot` | Sessão removida no celular | Apagar a pasta `sessao/` e escanear de novo |
| `O WhatsApp recusou a conexão (403)` | Número possivelmente bloqueado | Não há conserto no código; usar outro número |
| `O WhatsApp recusou a versão do bot (405)` | Versão do WhatsApp Web velha | O bot pergunta a atual e tenta de novo sozinho; se repetir (`WHATSAPP-VERSAO`), conferir a internet e abrir de novo. No código: subir `FALLBACK_WA_VERSION` em `src/wa-version.ts` |
| Figurinha com som longa sai travada (5–6 fps) | Para caber em 1 MB, os degraus de `LADDER` tiram quadros: num vídeo com bastante movimento, ~10 fps em 10 s, 7 em 20 s, 5 em 30 s (sobe até dois degraus quando sobra espaço, `ROOM_TO_CLIMB`; os 2 últimos degraus são reserva para não dar `LIMITE-1MB`). Converter para webm ou baixar a resolução antes não muda nada | Usar um trecho menor (`!som 0:00-0:10`); o bot já sugere isso (`choppyNotice` em `src/commands.ts`) |
| Figurinha chegou sem som | Vídeo sem áudio, áudio mudo, ou WhatsApp recusou o formato | O bot já explica o motivo na conversa; é comportamento esperado |
| `!som <link>` / `!fig <link>` falha | Sites mudam e quebram os baixadores. No Instagram a `instagram-url-direct` leva 401 e só o `yt-dlp` em dia baixa | Tentar de novo; instalar ou atualizar o `yt-dlp` (`yt-dlp -U` ou `pip install -U yt-dlp`; os instaladores atualizam a cada abertura; `YTDLP_PATH`); atualizar dependências |
| `Atualização automática: há arquivos do bot modificados…` | Instalação pelo git com arquivos mudados | `git checkout .` para descartar, ou desligar a atualização e atualizar à mão |
| `Não consegui instalar as dependências novas` | `npm ci` falhou 4 vezes depois de atualizar | Conferir a internet e abrir o bot pelo inicializador, que instala de novo (ou `npm install` na pasta) |
| Usuário recebeu `erro XYZ · ref abc123` | Qualquer falha num pedido | `!erros abc123` mostra o detalhe técnico; tabela de códigos no README |
| `O bot caiu 5 vezes em 10 minutos` | Erro que se repete ao abrir | Ler o erro na tela e em `dados/erros.jsonl`; corrigir e abrir de novo |

## 8. Regras para a IA ao alterar o código

**Nunca:**
- Ler, mostrar, copiar ou subir o conteúdo de `sessao/` — ela **é o login da conta do WhatsApp**. Também tem números de telefone de terceiros.
- Publicar ou commitar `dados/`: `pedidos.json` tem o conteúdo das mensagens pendentes. (O `erros.jsonl` não tem telefones, mas fica junto.)
- Pôr número de telefone ou conteúdo de mensagem no registro de erros (`ErrorContext`).
- Mostrar ou publicar o `.env` real do usuário. Use o `.env.example` como referência.
- Commitar `sessao/`, `.env`, `saida/`, `dados/` (já estão no `.gitignore` — mantenha assim).
- Mudar o formato da figurinha com som em `src/sound-sticker.ts` sem rodar os testes: os bytes enviados precisam continuar **iguais aos que já funcionaram em celulares de verdade** (há teste para isso). Se mudar de propósito, testar em Android e iPhone.
- Remover o fallback "manda sem som e explica o motivo". O usuário final nunca deve ficar sem resposta.
- Adicionar serviço externo de conversão: a conversão é local por princípio (privacidade).
- Fazer o atualizador (`src/updater.ts`) tocar em `.env`, `sessao/`, `saida/` ou `node_modules/`, ou baixar de outro lugar que não o GitHub do projeto.
- Usar dependências npm em `scripts/iniciar-bot.mjs`: ele roda enquanto o `npm ci` troca o `node_modules`.

**Sempre:**
- Manter textos para o usuário final em português, curtos e amigáveis.
- Usar `ConversionError` para erros cuja mensagem vai para o usuário e `ToolError`/`Error` para erros só de log.
- Rodar `npm run check` (tipos + testes; precisa de FFmpeg instalado) depois de alterar código.
- Atualizar `README.md`, `.env.example` e `HELP_TEXT` quando mudar comandos ou configuração.
- Seguir o estilo existente: TypeScript `strict`, ESM com imports terminando em `.js`, sem dependências novas sem necessidade.

## 9. Comandos de desenvolvimento

```bash
npm start                                  # roda o bot
npm run converter -- video.mp4 [--inteiro] [--trecho 0:42-0:47] # converte sem WhatsApp (saída em saida/)
npm run bench -- video.mp4                 # mede desempenho
npm run typecheck                          # só tipos
npm test                                   # só testes
npm run check                              # tipos + testes (o mesmo da CI)
```

Requisitos: Node ≥ 22.12, FFmpeg + ffprobe com libwebp, libopus, libx264. CI: `.github/workflows/test.yml` (Ubuntu com `npm run check`; Termux e Alpine com o inicializador e `npm test`; o Alpine roda duas vezes: sem conseguir compilar o FFmpeg, e compilando).

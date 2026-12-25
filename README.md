<p align="center">
  <a href="#instalação"><img src="docs/banner.svg" alt="Figurinhas com som: bot de WhatsApp que transforma vídeo em figurinha animada com áudio" width="100%"></a>
</p>

<h1 align="center">Figurinhas com som para WhatsApp 🔊</h1>

<p align="center">
  <b>Bot de WhatsApp que transforma qualquer vídeo em figurinha animada com som.</b><br>
  Até de um <b>link do YouTube, TikTok, Instagram ou X</b>, começando no <b>segundo exato</b> que você quiser.<br>
  <i>WhatsApp sound sticker bot: turn any video (or YouTube/TikTok/Instagram/X link) into an animated sticker with audio. <a href="#english">English below</a> · <a href="https://coelhobugado.github.io/whatsapp-figurinhas-com-som/en/">Website</a> · <a href="https://coelhobugado.github.io/whatsapp-figurinhas-com-som/es/">Español</a>.</i>
</p>

<p align="center">
  <a href="https://github.com/coelhobugado/whatsapp-figurinhas-com-som/releases/latest/download/whatsapp-figurinhas-com-som.zip"><b>⬇️ Baixar o bot (ZIP)</b></a> ·
  <a href="https://coelhobugado.github.io/whatsapp-figurinhas-com-som/"><b>🌐 Site</b></a> ·
  <a href="#instalação">Como instalar</a> ·
  <a href="#termux-android">Termux (Android)</a> ·
  <a href="https://github.com/coelhobugado/whatsapp-figurinhas-com-som/discussions">Dúvidas</a>
</p>

<p align="center">
  <a href="https://github.com/coelhobugado/whatsapp-figurinhas-com-som/actions/workflows/test.yml"><img src="https://github.com/coelhobugado/whatsapp-figurinhas-com-som/actions/workflows/test.yml/badge.svg" alt="testes"></a>
  <a href="https://github.com/coelhobugado/whatsapp-figurinhas-com-som/releases/latest"><img src="https://img.shields.io/github/v/release/coelhobugado/whatsapp-figurinhas-com-som?label=vers%C3%A3o" alt="versão"></a>
  <a href="https://github.com/coelhobugado/whatsapp-figurinhas-com-som/releases"><img src="https://img.shields.io/github/downloads/coelhobugado/whatsapp-figurinhas-com-som/total?label=downloads" alt="downloads"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licen%C3%A7a-MIT-green" alt="Licença MIT"></a>
  <img src="https://img.shields.io/badge/node-%E2%89%A522.12-339933?logo=node.js&logoColor=white" alt="Node.js 22.12+">
  <img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/FFmpeg-007808?logo=ffmpeg&logoColor=white" alt="FFmpeg">
</p>

---

https://github.com/user-attachments/assets/82f4b32d-e5ba-4efd-a42c-bea1914410c9

<p align="center">
  <sub>🔊 <b>Aperte o play com o som ligado.</b> A figurinha e o som são de verdade, gerados pelo bot em 3,6 s com <code>!som 1:10-1:14</code>; a conversa em volta é uma ilustração.<br>
  Cena do curta <a href="https://commons.wikimedia.org/wiki/File:Caminandes-_Llama_Drama_-_Short_Movie.ogv">Caminandes: Llama Drama</a> © Blender Foundation, <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>.</sub>
</p>

## O que é

Mande um vídeo, ou só o link dele, com `!som`, e receba de volta uma **figurinha animada que toca o áudio**:

```
você:  !som 0:42 https://youtube.com/watch?v=…
bot:   ⏳ … 🔊  [figurinha animada do trecho 0:42–0:52, com som]
```

O bot roda no seu computador ou servidor, conectado a um número de WhatsApp como um "aparelho conectado". Qualquer pessoa (ou só quem você liberar) manda o vídeo ou o link para esse número e recebe a figurinha com áudio de volta, no privado ou em grupos.

> **E o WhatsApp oficial?** O WhatsApp já anunciou a criação de figurinhas com som a partir de um vídeo da galeria, mas ela ainda pode não ter chegado a todas as contas. O bot não depende disso e faz o que o app não faz: figurinha direto de **link** (sem baixar o vídeo), escolha do **trecho exato** de vídeos longos e uso **em grupo**, sem ninguém sair da conversa.

## Recursos

- 🔊 **Figurinha com som**: a partir de vídeo de celular, GIF ou vídeo mandado como documento.
- 🖼️🔗 **Misture mídia e áudio**: responda a uma foto com `!img+som <link>` ou a um vídeo com `!vid+som <link>`; a mídia vira o visual e o link fornece o áudio.
- 🎙️ **Áudio da conversa vira som**: responda a um áudio mandando uma foto com `!som`, e a figurinha sai com aquele áudio.
- 💾 **Coleção do grupo**: `!salvar risada` guarda uma figurinha; depois qualquer pessoa do grupo manda `!risada`.
- 💬 **Texto na figurinha**: `!texto em cima | embaixo`, no estilo de meme.
- 🔗 **Direto do link**: YouTube, TikTok, Instagram ou X (Twitter), sem baixar nada no celular.
- ⏱️ **Trecho exato**: `!som 0:42` ou `!som 0:42-0:47`, até de vídeos de horas (só o pedaço é baixado). Link do YouTube com tempo (`?t=42`) já começa no ponto certo.
- 🖱️ **Instalação de 1 clique** no Windows: instala o que falta e abre o QR no navegador.
- 📱 **Roda no celular**: funciona no [Termux](#termux-android) (Android), conectando por código, sem precisar de computador nem de QR.
- 🔄 **Atualiza sozinho**: confere a cada 6 horas se saiu [versão nova](https://github.com/coelhobugado/whatsapp-figurinhas-com-som/releases), instala e reabre. Dá para desligar digitando `atualizar off` na janela do bot (ou `!atualizar off` pelo WhatsApp, para quem cuida do bot).
- ⚡ **Rápido**: ~3–8 s por figurinha, mesmo com vídeo 1080p pesado ([veja como](#como-ficou-rápido)).
- 🖼️ **Sem bordas pretas**: preenche o quadrado 512×512 cortando o centro, ou `inteiro` para manter a imagem toda com fundo transparente.
- 🏷️ **Nome do pacote personalizado** ("Criada por …") gravado na figurinha.
- 🛟 **Nunca deixa ninguém sem resposta**: se o som falhar, manda a versão sem som e explica o motivo. Todo erro volta numa frase curta com um código (ex.: `erro REDE · ref a1b2c3`) que quem cuida do bot consulta com `!erros`.
- 🧵 **Fila justa para grupos**: faz várias figurinhas ao mesmo tempo, reveza entre as conversas (um grupo agitado não trava o privado de ninguém) e mostra a espera com a reação 🕒, sem mensagens de "você é o 3º".
- 👥 **Painel de grupos**: quem cuida do bot põe o bot num grupo pelo link (`!entrar`), vê todos os grupos numa lista e silencia, ativa ou sai de qualquer um pelo privado do bot. Os adms de cada grupo têm o próprio painel: silenciar, "só adms", **auto-figurinha** e nome do pacote do grupo. Veja [Grupos e privado](#grupos-e-privado).
- 🛡️ **Anti-flood**: limite de pedidos por pessoa e por grupo, e ritmo seguro de envio para o número não ser bloqueado.
- ♻️ **Aguenta quedas**: se a internet cair, reconecta sozinho e responde o que chegou enquanto estava fora (até 3 h). Se o bot cair, reabre sozinho e retoma os pedidos que ficaram pela metade.
- 🔒 **Privado**: a conversão é local, com FFmpeg, e os vídeos não passam por serviços de conversão. Links são baixados da própria plataforma (no TikTok, uma das fontes de reserva usa o site SSSTik).
- 💻 **Do computador para o WhatsApp**: arraste fotos, GIFs e vídeos numa página do próprio computador e as figurinhas (com som) chegam no seu WhatsApp ([veja como](#mandar-figurinhas-do-computador)).
- 🙂 Também faz figurinhas comuns (sem som) de foto, vídeo e GIF.

## Comandos

| Comando | O que faz |
|---|---|
| `!som` (ou `!fs`) | Figurinha animada **com som**, do vídeo inteiro (até 30 s). Mande o vídeo com essa legenda ou responda a um vídeo com `!som`. |
| `!som <link>` | O mesmo, a partir de um link de **YouTube, TikTok, Instagram ou X**. |
| `!som 0:42 <link>` | Começa no **0:42** e usa 10 s. `!som 0:42-1:05` usa só esse pedaço, de **até 30 s**. Também vale com vídeo enviado. |
| `!img+som <link>` | **Responda a uma foto**: ela vira o visual da figurinha, e o link fornece o áudio (até 30 s por padrão). |
| `!vid+som <link>` | **Responda a um vídeo**: ele vira o visual da figurinha, e o link fornece o áudio (10 s por padrão). |
| `!fig` (ou `!f`, `!s`) | Figurinha comum, sem som, de foto, vídeo, GIF ou link (aceita o trecho também). |
| `!som` **respondendo a um áudio** | O áudio da conversa vira o som da figurinha. Mande uma foto ou vídeo da galeria com a legenda `!som` **como resposta ao áudio**. Se a foto já está na conversa: responda ao áudio com `!som` e, em até 10 minutos, responda à foto com `!som`. `!som 0:05-0:12` escolhe o pedaço do áudio (até 30 s). |
| `!texto Bom dia` | Figurinha comum **com texto** embaixo; `!texto em cima \| embaixo` escreve nos dois lugares. Na legenda ou respondendo a foto, vídeo, GIF, link ou figurinha parada. Com som: `!som "Bom dia"`, com o texto entre aspas (vale também no `!fig`). Emoji não entra no texto. |
| `!salvar risada` | **Responda a uma figurinha**: ela entra na coleção da conversa, com o som. Depois, qualquer pessoa dali manda `!risada` e o bot envia. `!colecao` lista todas; `!apagar risada` apaga (quem salvou, os adms do grupo ou o dono). |
| `!video` (ou `!mp4`, `!v`) | **Responda a uma figurinha** com `!video` e ela vira vídeo: com o som, se for figurinha com som (a animação repete até o som acabar); animada sem som vira GIF; de imagem vira vídeo parado de 5 s. |
| `!foto` (ou `!img`) | Responda a uma figurinha com `!foto` e ela vira foto (da animada, o primeiro quadro). |
| `!roubar Pacote \| Autor` (ou `!renomear`) | Responda a uma figurinha e ela volta com **o seu nome de pacote** (e autor, opcional). Figurinha com som continua com som. Usou errado? O bot explica como faz. |
| `!menu` (ou `!ajuda`) | Menu curto com os comandos. Os detalhes ficam em tópicos: `!ajuda audio`, `!ajuda texto`, `!ajuda salvar`, `!ajuda link`, `!ajuda imgsom`, `!ajuda trecho`, `!ajuda video`, `!ajuda limites`. Digitou errado (`!fgi`)? O bot pergunta "Quis dizer !fig?". |
| `!atualizar` | **Só para quem cuida do bot** (não aparece para os outros). Confere se há versão nova e instala agora. `!atualizar off` / `on` desliga ou liga a [atualização automática](#atualização-automática). |
| `!painel`, `!silenciar`, `!ativar`, `!soadm`, `!auto`, `!pacote` | **Para os adms do grupo** (e quem cuida do bot): como o bot está no grupo, calar ou religar, só adms usam, auto-figurinha, nome do pacote. Veja [Grupos e privado](#grupos-e-privado). |
| `!entrar`, `!grupos`, `!sair`, `!privado` | **Só para quem cuida do bot**: entrar num grupo pelo link, ver todos os grupos numerados e mexer em qualquer um (`!silenciar 3`, `!sair 3`), ligar ou desligar as conversas privadas. |

- Formatos de tempo aceitos: `42`, `42s`, `0:42`, `1:02:03`. No YouTube, o link de "Compartilhar › Começar em" (`?t=42`) já define o início.
- Nos comandos `!img+som` e `!vid+som`, envie o link na mesma mensagem em que usar o comando, respondendo à foto ou ao vídeo. Sem trecho, `!img+som` usa até 30 s e `!vid+som` usa 10 s, desde o início (ou do `?t=` do link do YouTube). Ao escolher um intervalo, ambos usam até 30 s. Exemplo: `!img+som 0:42-0:52 https://youtube.com/watch?v=…`.
- Se não conseguir baixar/preparar o áudio, o link não tiver áudio, estiver mudo ou o WhatsApp recusar a figurinha com som, o bot ainda manda a mídia respondida como figurinha sem som e explica o motivo.
- Também dá para **responder** a uma mensagem que tenha o link ou o vídeo com o comando.
- `!som inteiro` / `!fig inteiro`: mantém a imagem toda (bordas transparentes) em vez de cortar.
- Reações do bot: 🕒 na fila · ⏳ processando · 🔊 saiu com som · ✅ saiu sem som · ❌ erro.
- Limites: figurinha **com som de até 30 segundos**. Vídeo enviado com `!som` sai inteiro (até 30 s); de link, sem dizer o fim do trecho, saem 10 s. Sem som, até 10 segundos; vídeo enviado de até **16 MB** (por link, vídeos maiores funcionam: só o trecho é baixado).

## Instalação

### Jeito fácil (1 clique)

**Windows**

1. **[Baixe o ZIP da versão mais nova](https://github.com/coelhobugado/whatsapp-figurinhas-com-som/releases/latest/download/whatsapp-figurinhas-com-som.zip)** e extraia a pasta.
2. Dê dois cliques em **`INICIAR-WINDOWS.bat`**.
   - Se o Windows avisar "O Windows protegeu o computador", clique em **Mais informações › Executar assim mesmo**.
3. Ele instala sozinho o que faltar (Node.js e FFmpeg, pelo `winget`; se o Windows não tiver o winget, baixa dos sites oficiais sem pedir administrador), pergunta o nome que vai aparecer nas figurinhas e liga o bot.
4. O navegador abre com um **QR code**. No celular do bot: **WhatsApp › Configurações › Aparelhos conectados › Conectar um aparelho** e escaneie.

Nas próximas vezes, é só dar dois cliques no mesmo arquivo. Para desligar, feche a janela preta.

**macOS / Linux**

[Baixe o ZIP](https://github.com/coelhobugado/whatsapp-figurinhas-com-som/releases/latest/download/whatsapp-figurinhas-com-som.zip) (ou `git clone`), abra o Terminal na pasta e rode:

```bash
bash iniciar-mac-linux.sh
```

Ele confere Node.js e FFmpeg (instala pelo Homebrew ou `apt` quando dá), instala as dependências, cria o `.env` e liga o bot.

**Alpine e derivados com `apk`**

Na pasta do projeto, rode:

```sh
sh iniciar-alpine.sh
```

O script funciona em sistemas que usam `apk`, sem conferir nome ou versão da distribuição. Ele instala ou atualiza Node.js e npm pelo `apk`. Para o FFmpeg, usa o do `apk` quando ele já abre figurinha animada (FFmpeg 9.0 ou mais novo). Se for mais antigo, como no Alpine 3.23 e no 3.24, o auxiliar `scripts/ffmpeg-alpine.sh` baixa o código oficial, confere a assinatura, compila, testa e instala em `/usr/local`. **Isso acontece uma vez só e pode levar uns 10 minutos**; a senha pode ser pedida de novo no fim. Para pular, aperte `Ctrl + C`. Se pular ou der errado, o bot abre assim mesmo com o FFmpeg do `apk`: só o `!video` e o `!foto` de figurinha animada ficam de fora. Para tentar de novo, rode `sh scripts/ffmpeg-alpine.sh`; para trocar por uma versão oficial mais nova, `sh scripts/ffmpeg-alpine.sh --atualizar`. Com `FFMPEG_PATH` preenchido no `.env`, o inicializador usa o seu e não instala nenhum. Instala as dependências npm sem os pacotes *peer* que tentam compilar `canvas`/`sharp` no Alpine. Uma instalação anterior que falhou é refeita automaticamente, sem apagar a pasta manualmente. Ele tenta instalar ou atualizar o `yt-dlp` opcional a cada abertura, sem pedir senha se não tiver permissão. O repositório que oferece FFmpeg e `yt-dlp` (o *community*) precisa estar habilitado. Para preparar sem ligar o bot: `sh iniciar-alpine.sh --so-preparar`. É necessário Node.js 22.12 ou mais novo; se os pacotes disponíveis forem antigos, atualize os pacotes ou instale uma versão compatível do Node.js.

<a id="termux-android"></a>

**Termux (Android, sem computador)**

1. Instale o **Termux** pelo [F-Droid](https://f-droid.org/packages/com.termux/) ou pelo [GitHub](https://github.com/termux/termux-app/releases) (a versão da Play Store é antiga e não funciona).
2. Abra o Termux e cole:

   ```bash
   pkg update -y && pkg install -y git
   git clone https://github.com/coelhobugado/whatsapp-figurinhas-com-som.git
   cd whatsapp-figurinhas-com-som && bash iniciar-termux.sh
   ```

3. Ele instala o Node.js e o FFmpeg, pergunta o **número do bot** e mostra um **código de 8 caracteres**.
4. No WhatsApp: **Configurações › Aparelhos conectados › Conectar um aparelho › Conectar com número de telefone** e digite o código. (Escanear QR não serve aqui: não dá para apontar a câmera para a própria tela.)

Nas próximas vezes: `cd whatsapp-figurinhas-com-som && bash iniciar-termux.sh`. Deixe o Termux aberto em segundo plano; o script já pede ao Android para não pausá-lo com a tela apagada (`termux-wake-lock`). No celular o bot faz uma figurinha por vez e cada uma leva mais tempo que num computador (10–20 s).

> Se o bot usa o **seu próprio número**, teste o som mandando a figurinha para outra pessoa ou grupo e ouvindo em **outro aparelho**. Há um relato em aberto ([#6](https://github.com/coelhobugado/whatsapp-figurinhas-com-som/issues/6)) de som que não toca no Termux; se acontecer com você, conte lá o resultado desse teste.

### Jeito manual (para desenvolvedores)

**Requisitos**

- [Node.js](https://nodejs.org) 22.12 ou mais novo
- [FFmpeg](https://ffmpeg.org) e ffprobe no PATH, com `libwebp`, `libopus` e `libx264` (o bot confere ao iniciar):
  - **Windows**: `winget install Gyan.FFmpeg` (ou o build "full" do [gyan.dev](https://www.gyan.dev/ffmpeg/builds/))
  - **Linux**: `sudo apt install ffmpeg`
  - **macOS**: `brew install ffmpeg`
- Um número de WhatsApp para o bot (de preferência separado do seu).

**Rodando**

```bash
git clone https://github.com/coelhobugado/whatsapp-figurinhas-com-som.git
cd whatsapp-figurinhas-com-som
npm install
cp .env.example .env      # no Windows: copy .env.example .env
npm start
```

Na primeira vez aparece um **QR** no terminal e como imagem em **http://localhost:3999**. No celular do bot: **Configurações › Aparelhos conectados › Conectar um aparelho** e escaneie. Por padrão, a página do QR só abre no próprio aparelho e fecha após a conexão. Com `LOCAL_INBOX_LAN_CIDR`, também abre na faixa Wi-Fi configurada durante a vinculação. A sessão fica salva em `sessao/`; nas próximas vezes o bot conecta sozinho.

### Estúdio web

Para ligar o estúdio, coloque `LOCAL_INBOX=true` e `WEB_STUDIO=true` no `.env`, reinicie o bot e abra **http://localhost:3998/estudio**. Antes da conexão, a página de espera mostra o link do QR apenas quando existe um QR para escanear. Enquanto o bot reconecta com uma sessão salva ou espera a internet voltar, ela mostra “Conectando ao WhatsApp”. A página atualiza sozinha e abre o estúdio quando conectar. Depois, o estúdio pede a senha mostrada ao digitar `entrada` na janela do bot, inclusive em `localhost`. A página de arquivos continua em **http://localhost:3998** e dispensa senha apenas no próprio aparelho. O estúdio fica desligado por padrão e, sem configurar a faixa Wi-Fi abaixo, só abre no próprio aparelho.

Para abrir no navegador de outros aparelhos do seu Wi-Fi, defina também `LOCAL_INBOX_LAN_CIDR=192.168.0.0/24` (ajuste a faixa à sua rede) e digite `entrada` na janela do bot: ela mostra o endereço do estúdio e a senha. Durante a vinculação, o QR fica na porta 3999 do celular e também pede essa senha fora do próprio celular; fecha após conectar. Uma faixa inválida é ignorada e a página continua local. No próprio celular, também é possível usar `PAIRING_NUMBER` para vincular por código.

**Senha e sessão:** o bot cria a senha na primeira inicialização e a guarda em `dados/entrada-local.token`. Para vê-la, digite `entrada` no terminal onde o bot está rodando; o `.env` não contém essa senha. Digite-a no modal do estúdio. O navegador recebe apenas um cookie de sessão, válido enquanto aquela execução do bot estiver aberta; a senha não é gravada no navegador. Fechar uma aba ou atualizar a página mantém a sessão. Fechar o navegador normalmente encerra a sessão; navegadores configurados para restaurar a sessão anterior podem restaurá-la também. Reiniciar o bot invalida o cookie mesmo se o navegador restaurar as abas. Não compartilhe o arquivo da senha nem a pasta `dados/`.

Cole um vídeo do YouTube, TikTok, Instagram ou X. Escolha o início e, se quiser, o fim do trecho; sem fim informado, são usados 10 segundos. Clique em **Carregar vídeo** para assistir ao trecho, depois em **Preparar prévia** para conferir a figurinha com o som. A figurinha é feita do arquivo original baixado, sem usar o MP4 menor da página como fonte. Só **Enviar figurinha** manda o resultado: para o próprio número do bot, para um número configurado em `LOCAL_INBOX_TO`/`ADMIN_NUMBERS` ou para um grupo ativo. A prévia vence após cinco minutos e não é enviada automaticamente.

Pronto: mande um vídeo com a legenda `!som` para o número do bot.

## Atualização automática

O bot só se atualiza para **versões publicadas** na [página de versões](https://github.com/coelhobugado/whatsapp-figurinhas-com-som/releases), nunca para um commit qualquer: o que chega até você passou pelos testes e foi lançado de propósito.

Toda vez que você abre o bot, antes de conectar no WhatsApp, ele confere se saiu versão nova no GitHub. Se saiu, instala, reabre sozinho e já começa na versão nova. Depois, com ele ligado, confere de novo a cada 6 horas: se sair versão nova, termina os pedidos em andamento, instala e reabre. Quando as dependências mudam, ele roda o `npm ci` sozinho. Tudo aparece na mesma janela do cmd/terminal:

```
Conferindo se há versão nova do bot...
Versão nova encontrada (v0.1.0 → v0.2.0). Terminando os pedidos em andamento...
Bot atualizado para v0.2.0.
Reabrindo o bot com a versão nova...
Conferindo se há versão nova do bot...
O bot já está na versão mais nova (v0.2.0).
Bot conectado.
```

A sessão do WhatsApp (`sessao/`) e o `.env` nunca são tocados.

- **Baixou pelo ZIP**: ele baixa o pacote da versão nova (o `.tar.gz` anexado à release) e copia por cima. Se você mudou arquivos do código, desligue a atualização, senão as mudanças são substituídas.
- **Baixou com `git clone`**: ele avança até a tag da versão mais nova (`git merge --ff-only`). Commits do `main` que ainda não viraram versão ficam de fora. Se você mudou arquivos do projeto ou tem commits que não estão no GitHub, ele não mexe em nada e só avisa no terminal.

Dá para controlar de dois jeitos:

- **Na janela do bot** (o cmd/terminal onde ele está rodando): digite o comando e aperte Enter.
- **Pelo WhatsApp**, só quem cuida do bot: o **próprio número do bot** (mandando no "conversar comigo mesmo" do celular do bot) e os números em `ADMIN_NUMBERS`. Para os outros usuários o comando não funciona e nem aparece no `!ajuda`.

| Na janela do bot | No WhatsApp | O que faz |
|---|---|---|
| `atualizar` | `!atualizar` | Confere e instala agora, mesmo com a automática desligada. |
| `atualizar off` | `!atualizar off` | Desliga a atualização automática (grava `AUTO_UPDATE=false` no `.env`). |
| `atualizar on` | `!atualizar on` | Liga de novo. |

Com a automática desligada, o bot continua conferindo e só **avisa na janela** quando sai versão nova ("digite atualizar aqui e aperte Enter").

> Quem instalou antes desta função precisa atualizar à mão **uma vez** (baixar o ZIP de novo, mantendo `sessao/` e `.env`, ou `git pull`). Depois disso ele se atualiza sozinho.

## A janela do bot

Ao abrir (e depois de cada atualização) a janela é limpa e mostra só o essencial, uma linha por acontecimento, com quem usou:

```
FIGURINHAS COM SOM  v9d39d37
──────────────────────────────────────────────
16:48  ● bot iniciado · ouvindo comandos
16:48  · +55 11 98765-4321 (Maria) usou !ajuda
16:49  ✓ +55 11 98765-4321 (Maria) usou !som  com som · 7,5 s
16:50  ✗ Amigos · +55 11 91234-5678 (Ana) usou !fig  TRECHO · ref 086009 · O vídeo tem só 0:18.
›
```

No `›` dá para digitar: `status` (conexão, fila, versão, contagem), `atualizar`, `atualizar off`/`on`, `erros`, `erros <ref>`, `grupos` (todos os grupos do bot), `grupos novos ativos`/`silenciados`, `privado on`/`off`, `entrada`, `limpar`, `ajuda` e `sair`. Os números de quem usou aparecem só na janela; o registro de erros em `dados/` não guarda telefones.

### Mandar figurinhas do computador

Tem uma foto, um GIF ou um vídeo **no computador** e quer a figurinha no WhatsApp, sem passar o arquivo para o celular? Ponha `LOCAL_INBOX=true` no `.env`, abra o bot de novo e abra **http://localhost:3998** no navegador. É só **arrastar os arquivos** para a página: o bot faz as figurinhas e manda no WhatsApp de quem cuida dele (o 1º número do `ADMIN_NUMBERS`, ou o próprio número do bot).

- **Foto** vira figurinha parada; **GIF e vídeo** viram animada, **com som** quando o vídeo tem (até 30 s; o resto é cortado). A caixa "Imagem inteira" mantém a imagem toda com bordas, em vez de cortar o centro.
- **Figurinha `.webp` pronta** vai como está. Para ela ir **com som**, solte junto o arquivo de som de **mesmo nome** (`gato.webp` + `gato.ogg`; também MP3, M4A, WAV). Figurinha parada com som vira animada com a duração do som, porque a figurinha com som do WhatsApp é sempre animada.
- Por padrão, a página só abre **neste computador** (`127.0.0.1`); `LOCAL_INBOX_LAN_CIDR` permite os aparelhos da faixa Wi-Fi escolhida. Sites de outra origem são recusados. Os arquivos não saem do computador, a não ser para o WhatsApp.
- Digite `entrada` na janela do bot para ver o endereço.

**Para programadores:** extensões do navegador e scripts também podem usar a entrada, com a senha que o bot cria na primeira vez (`dados/entrada-local.token`; `entrada` na janela mostra). Mande `Authorization: Bearer <senha>`:
- `POST /figurinha` com JSON `{ "webp": "<base64>", "audio": "<base64, opcional>", "pacote": "opcional", "autor": "opcional" }` para figurinha pronta;
- `POST /arquivo` com o próprio arquivo no corpo (cabeçalho `x-nome` com o nome; `?ajuste=inteiro` opcional) para foto, GIF ou vídeo;
- `GET /estado` confere a senha e se o bot está conectado. Só aceita Origin de extensão (`chrome-extension://`, `moz-extension://`) ou nenhum.

Os limites são os do WhatsApp: até 512×512, 1 MB com som, 500 KB animada sem som, 100 KB parada (a parada maior é comprimida de novo); arquivo de até 16 MB.

## Grupos e privado

O `ALLOWED_NUMBERS` escolhe **quem** pode usar o bot. Aqui você escolhe **onde** e **como**, tudo pelo WhatsApp, sem editar arquivo.

### Painéis com enquete (tocar em vez de digitar)

O WhatsApp não deixa mais conta comum mandar botões, então os painéis são **enquetes**: o bot manda uma enquete e cada toque numa opção é um clique. Depois de cada ação ele manda o painel de novo, já atualizado. Fica sempre **um painel só**: ao mandar um novo, o bot apaga o anterior. Cada enquete vale por 10 minutos (depois disso, peça o painel de novo); votos de quem não pode mexer são ignorados, e a cada voto o bot confere de novo se a pessoa ainda é adm do grupo. Os comandos de texto continuam funcionando.

### Painel do dono (no privado do bot)

Quem cuida do bot (o número do bot e o `ADMIN_NUMBERS`) manda, de preferência no privado do bot:

| Comando | O que faz |
|---|---|
| `!entrar https://chat.whatsapp.com/...` | O bot entra no grupo pelo link e manda um "oi" curto lá. Se o grupo pede aprovação, ele pede para entrar. |
| `!dono` | Painel de quem cuida do bot: conexão, fila, versão, grupos, privado e atualização, com atalhos para ver os grupos, procurar atualização, ver erros e ligar/desligar o privado. |
| `!grupos` | Lista **todos os grupos** em que o bot está, numerados, com 🔊 ativo, 🔇 silenciado ou ⏸️ pausado, e o que cada um ligou (👑 só adms, 🤖 auto, 🏷️ pacote). Em seguida, uma enquete para abrir o painel de um grupo (com um grupo só, o painel dele já vem). |
| `!painel 3` | O painel do grupo 3 da lista. |
| `!silenciar 3` / `!ativar 3` | Cala ou religa o bot no grupo 3 (ele continua no grupo). `!silenciar todos` / `!ativar todos` vale para todos (no privado ou de dentro de qualquer grupo). |
| `!soadm 3 on`, `!auto 3 on`, `!pacote 3 Nome \| Autor` | O mesmo que os adms fazem dentro do grupo, mas de longe. |
| `!sair 3` | Sai do grupo 3 (pede confirmação: `!sair 3 sim`). Dentro de um grupo, `!sair sim`. |
| `!grupos novos silenciados` / `ativos` | Como começam os grupos em que o bot entrar daqui para frente. Silenciados: ele entra calado e você ativa os que quiser. |
| `!privado off` / `on` | Desliga ou liga as conversas privadas (com `off`, ele só funciona em grupos). |
| `!grupos dono responde` / `calado` | Nos grupos silenciados, o bot atende você ou fica calado para você também (o padrão). Também no `!dono`. |

Os números seguem a **última lista** que você viu no `!grupos`. Rodando o bot no **seu próprio número**? Use `!grupos novos silenciados`, `!silenciar todos`, `!ativar` só nos grupos certos e `!privado off`: assim ninguém dispara o bot nas suas outras conversas.

### Painel dos adms (dentro do grupo)

Os administradores de cada grupo cuidam do bot no próprio grupo (o bot **não** precisa ser adm):

| Comando | O que faz |
|---|---|
| `!painel` | O bot manda o painel do grupo **no seu privado** (no grupo fica só "📩 Mandei no seu privado"): uma enquete que mostra como o bot está (ativo ou silenciado, quem usa, auto-figurinha, pacote), e tocar numa opção liga ou desliga. Lá só você vê e vota; se não der para mandar no privado, ele vem no grupo. |
| `!silenciar` / `!ativar` | O bot para de responder no grupo, ou volta (também tira a pausa de flood). |
| `!soadm on` / `off` | Só os adms do grupo usam o bot ali. Quem não é adm recebe um aviso uma vez e depois é ignorado. |
| `!auto on` / `off` | **Auto-figurinha**: toda foto, GIF ou vídeo de até 15 s mandado no grupo vira figurinha (sem som), sem ninguém pedir. Nunca as de visualização única. |
| `!pacote Nome \| Autor` | Nome do pacote das figurinhas feitas no grupo. `!pacote padrão` volta ao nome normal. |

Os adms veem a linha do `!painel` no `!menu` (e os comandos de texto em `!ajuda painel`); os outros participantes não.

### Como fica guardado

- As escolhas de cada grupo ficam em `dados/grupos.json` (só ids de grupo e as escolhas, nenhum telefone). Na primeira vez com esta versão, os grupos em que o bot já está continuam **ativos**, como antes.
- As figurinhas do `!salvar` ficam em `dados/colecao/`, separadas por conversa, só no computador do bot: até 60 (ou 50 MB) por conversa e 1 GB no total. Se o espaço acabar, quem cuida do bot pode apagar essa pasta com o bot fechado. Uma conversa não vê a coleção da outra.
- As regras gerais ficam no `.env`: `NEW_GROUPS` (grupos novos) e `PRIVATE_CHATS` (conversas privadas). Os comandos gravam lá sozinhos.
- **Quem cuida do bot é sempre atendido**, em qualquer conversa, menos nos grupos silenciados: lá o bot fica calado para ele também, e só `!ativar` e `!painel` funcionam. Quem prefere continuar sendo atendido nesses grupos manda `!grupos dono responde` (e `!grupos dono calado` para voltar); a escolha fica salva no `.env`.
- Na janela do bot, `grupos`, `grupos novos ...` e `privado on`/`off` também funcionam.

## Fila, anti-flood e quedas

**Fila.** O bot faz até 3 figurinhas ao mesmo tempo (1, 2 ou 3, conforme os núcleos do computador; ajuste em `MAX_PARALLEL`). A vez é sempre da conversa menos atendida: se um grupo manda 6 pedidos e alguém manda 1 no privado, o do privado passa na frente do resto do grupo. Quem está esperando recebe a reação 🕒, que vira ⏳ quando começa.

| Limite | Valor | Ao passar |
|---|---|---|
| Pedidos de uma pessoa na fila | 2 | "Você já tem pedidos na fila" |
| Pedidos de uma conversa na fila | 6 | "Já tem muitos pedidos desta conversa" |
| Pedidos na fila no total | 20 (`MAX_PENDING`) | "Estou com muitos pedidos agora" |
| Comandos por pessoa por minuto | 6 | "Calma, espere um minuto" |
| Comandos por grupo por minuto | 20 | "Muitos pedidos neste grupo" |
| Mensagens enviadas pelo bot por minuto | 60 (`MAX_MESSAGES_PER_MINUTE`) | as mensagens esperam a vez, nada se perde |

Cada aviso de limite sai no máximo uma vez a cada 2 minutos por pessoa ou grupo, para o próprio aviso não virar flood. Quem cuida do bot não entra nos limites por pessoa e por grupo.

**Pausa por flood.** Quem passa do limite de novo dentro de 10 minutos fica **pausado** por 10 minutos (`FLOOD_PAUSE_MINUTES`): uma pessoa, ou o grupo inteiro. O bot avisa uma vez ("vou ignorar seus pedidos até 14:20") e depois só ignora. Ninguém é bloqueado no WhatsApp. A pausa de um grupo aparece no `!grupos`, e `!ativar` tira antes da hora.

**Quedas.**

- **Internet caiu:** reconecta sozinho (tenta de novo em 1 s, 2 s, 4 s… até 1 min entre tentativas, sem parar). Ao voltar, responde os pedidos mandados enquanto estava fora, de até 3 horas atrás (`MAX_MESSAGE_AGE_MINUTES`), com um "desculpe a demora".
- **O bot caiu** (erro inesperado, falta de memória): o inicializador reabre em 2 s, 4 s, 8 s… Se cair 5 vezes em 10 minutos, para e deixa o erro na tela.
- **Som das figurinhas:** quando alguém responde a uma figurinha com som, o WhatsApp manda só a imagem. Por isso o bot lembra o som das figurinhas que ele fez ou viu passar (em `dados/figurinhas-com-som.json`, só as chaves de download, das 1000 mais recentes) para o `!video` e o `!roubar` saírem com som.
- **Pedidos pela metade:** ficam salvos em `dados/pedidos.json` e são retomados quando o bot volta (de queda, atualização ou do computador desligado). Um pedido que derrubou o bot duas vezes é abandonado, com aviso, para não entrar num ciclo de quedas.
- **Computador reiniciou:** no Windows, dê dois cliques em **`LIGAR-COM-O-WINDOWS.bat`** e o bot liga sozinho (minimizado) ao entrar no Windows. Dois cliques de novo desfazem. No Linux, use um serviço (systemd) ou o `pm2`.

**Erros.** Toda falha vira uma resposta curta com o motivo, um código e uma referência:

> Não consegui baixar o arquivo do WhatsApp (ele pode ter expirado). Reenvie e tente de novo.
> _(erro WA-DOWNLOAD · ref 3f9a1c)_

Quem cuida do bot manda `!erros` para ver os últimos erros, ou `!erros 3f9a1c` para os detalhes técnicos de um (também dá para digitar `erros` na janela do bot). Tudo fica em `dados/erros.jsonl`, sem números de telefone nem conteúdo de mensagens.

| Código | O que houve |
|---|---|
| `TAMANHO`, `RESOLUCAO`, `TRECHO` | Arquivo grande demais, resolução acima de 4K, trecho fora do vídeo |
| `ARQUIVO-ILEGIVEL`, `ARQUIVO-VAZIO`, `SEM-VIDEO`, `SEM-IMAGEM` | Arquivo corrompido ou sem a mídia esperada |
| `LIMITE-1MB`, `LIMITE-500KB`, `LIMITE-100KB`, `ANIMACAO` | Não coube no limite do WhatsApp, ou o vídeo é parado demais |
| `AUDIO`, `SOM-RECUSADO` | Não deu para extrair o áudio do vídeo/link, ou o WhatsApp recusou a versão com som. Nos comandos `!img+som`/`!vid+som`, a mídia sai sem som como alternativa. |
| `TEXTO` | O texto não coube na figurinha |
| `COLECAO` | Não deu para salvar ou achar a figurinha da coleção (nome repetido, coleção cheia, arquivos apagados) |
| `LINK-BAIXAR`, `LINK-FOTOS`, `LINK-INVALIDO` | Problema com o link (privado, removido, post só de fotos). No Instagram, quase sempre é o `yt-dlp` faltando ou velho (veja Solução de problemas) |
| `LINK-BLOQUEADO` | O YouTube entregou o vídeo cortado e o `yt-dlp` não está instalado (veja Solução de problemas) |
| `WA-DOWNLOAD` | Não conseguiu baixar a mídia do WhatsApp |
| `ENVIO`, `ENVIO-REDE` | A figurinha ficou pronta, mas o envio falhou |
| `REDE` | A internet falhou no meio |
| `DEMOROU`, `FFMPEG-TEMPO` | Passou do tempo máximo |
| `FFMPEG`, `FFMPEG-FALTA` | O conversor falhou, ou o FFmpeg não está instalado |
| `DISCO-CHEIO`, `MEMORIA` | Falta espaço ou memória no computador do bot |
| `TRAVOU` | O pedido derrubou o bot duas vezes e foi abandonado |
| `FIGURINHA-VIDEO`, `FIGURINHA-FOTO` | O `!video`/`!foto` não conseguiu converter a figurinha |
| `FFMPEG-ANTIGO` | Figurinha animada, mas o FFmpeg instalado é antigo e não lê WebP animado (precisa do FFmpeg 9.0 ou mais novo, com o leitor `webp_anim`). Afeta só o `!video` e o `!foto`; as figurinhas continuam saindo |
| `SESSAO-DESCONECTADA`, `SESSAO-DUPLICADA`, `NUMERO-BLOQUEADO` | Problemas de conexão que reabrir não resolve |
| `WHATSAPP-VERSAO` | O WhatsApp recusou a versão do bot (erro 405) três vezes seguidas. O bot pergunta a versão atual ao WhatsApp a cada conexão; se isso falhar, confira a internet e abra o bot de novo (ele procura atualização ao abrir) |
| `INTERNO` | Erro não previsto: veja os detalhes com `!erros <ref>` |

## Configuração (`.env`)

| Variável | Padrão | Para quê |
|---|---|---|
| `ALLOWED_NUMBERS` | vazio (todos) | Números que podem usar o bot (só dígitos, com DDI e DDD, separados por vírgula). Ex.: `5511999998888`. Número brasileiro sem o 55, ou com/sem o 9 da frente, também é reconhecido. |
| `ADMIN_NUMBERS` | vazio | Números de quem cuida do bot e pode usar o `!atualizar` (mesmo formato do `ALLOWED_NUMBERS`). O próprio número do bot sempre pode. |
| `NEW_GROUPS` | `ativos` | Como começam os grupos em que o bot entrar: `ativos` (já respondendo) ou `silenciados` (calado até alguém mandar `!ativar`). `!grupos novos ...` grava aqui. |
| `FLOOD_PAUSE_MINUTES` | `10` | Pausa de quem passa do limite de novo pouco depois (pessoa ou grupo). `0` = sem pausa. |
| `PRIVATE_CHATS` | `true` | `false` = não responde em conversas privadas, só em grupos (`!privado off`). |
| `OWNER_IN_SILENCED_GROUPS` | `false` | `true` = quem cuida do bot continua sendo atendido nos grupos silenciados. Com `false`, lá o bot fica calado para ele também (só `!ativar` e `!painel` funcionam). `!grupos dono responde`/`calado` grava aqui. |
| `AUTO_UPDATE` | `true` | `false` desliga a [atualização automática](#atualização-automática). O `!atualizar off`/`on` muda esse valor. |
| `PAIRING_NUMBER` | vazio (QR code) | Número do bot, para conectar por **código** em vez de QR. Necessário quando o bot roda no mesmo celular do WhatsApp ([Termux](#termux-android)). |
| `STICKER_PACK_NAME` | `Criada por Dexter` | Nome que aparece ao tocar na figurinha. |
| `STICKER_PUBLISHER` | vazio | Autor mostrado ao lado do nome. |
| `AUTH_DIR` | `./sessao` | Onde a sessão do WhatsApp é salva. |
| `QR_PORT` | `3999` | Porta da página local do QR. |
| `LOCAL_INBOX` | `false` | `true` liga a página para [mandar figurinhas do computador](#mandar-figurinhas-do-computador). |
| `WEB_STUDIO` | `false` | `true`, junto com `LOCAL_INBOX=true`, liga o estúdio em `http://localhost:3998/estudio`, com senha em qualquer aparelho. |
| `LOCAL_INBOX_PORT` | `3998` | Porta dessa página (`127.0.0.1` por padrão). |
| `LOCAL_INBOX_LAN_CIDR` | vazio | Opcional: libera o estúdio e a página do QR para a faixa IPv4 indicada, por exemplo `192.168.0.0/24`. Outros aparelhos precisam da senha mostrada em `entrada`. |
| `LOCAL_INBOX_TO` | vazio | Número que recebe as figurinhas feitas por ela. Vazio: o 1º do `ADMIN_NUMBERS`, ou o próprio número do bot. |
| `MAX_PENDING` | `20` | Pedidos na fila no total (fazendo + esperando). |
| `MAX_PARALLEL` | automático | Figurinhas ao mesmo tempo (1, 2 ou 3 conforme os núcleos; 1 no Termux). |
| `MAX_MESSAGE_AGE_MINUTES` | `180` | Ao voltar de uma queda, responde pedidos de até tantos minutos atrás. |
| `MAX_MESSAGES_PER_MINUTE` | `60` | Ritmo máximo de mensagens enviadas pelo bot. |
| `DATA_DIR` | `./dados` | Pedidos pendentes e registro de erros (não compartilhe). |
| `FFMPEG_PATH`, `FFPROBE_PATH` | PATH | Caminho do FFmpeg, se não estiver no PATH. |
| `YTDLP_PATH` | PATH | `yt-dlp`, usado como reserva quando as bibliotecas JS falham ou o YouTube entrega o vídeo cortado. Necessário para links do Instagram e recomendado para os do YouTube. |
| `DEBUG` | `false` | Mostra cada mensagem recebida e o tempo de cada etapa (sem conteúdo nem números). |
| `LOG_LEVEL` | `silent` | Logs internos do Baileys. |

## Como funciona

```mermaid
flowchart LR
  A[Vídeo + !som] --> B[Baixa a mídia]
  B --> C[Decodifica 1x<br/>512 px · 15 qps]
  B --> D[Extrai o áudio<br/>Ogg/Opus]
  C --> E[Estima o tamanho<br/>com amostras]
  E --> F[Codifica o WebP<br/>≤ 1 MB com som]
  F --> G[Upload figurinha]
  D --> H[Upload áudio<br/>+ sidecar]
  G --> I[Mensagem de<br/>figurinha com som]
  H --> I
```

### Como ficou rápido

O que mais pesa é codificar o WebP animado (2–5 s por tentativa num vídeo pesado), e vídeo de celular raramente cabe em 500 KB na primeira qualidade. Em vez de tentar qualidade por qualidade, o bot:

1. **Decodifica o vídeo uma única vez** para um intermediário de 512 px a 15 quadros/s (só os primeiros 10 s), enquanto extrai o áudio em paralelo.
2. **Estima o tamanho** de cada degrau de qualidade com amostras de ~1,5 s (começo, meio e fim), em duas rodadas de amostras paralelas.
3. **Codifica uma vez**, direto no melhor degrau que deve caber. Se a estimativa errar, desce um degrau.

Os degraus vão de 15 até 4 quadros/s. Se a figurinha sai bem abaixo do limite (a estimativa errou para baixo), o bot tenta até dois degraus melhores. Num vídeo real com bastante movimento, a figurinha com som sai com uns 10 quadros/s em 10 s, 7 em 20 s e 5 em 30 s; numa animação, 15, 10 e 6. Quanto mais longa, mais quadros saem para caber em 1 MB (o tamanho do arquivo enviado não muda isso). Quando ela sai travada só por ser longa, o bot avisa e sugere um trecho menor (`!som 0:00-0:10`).

| Vídeo de teste | Ingênuo (tentativa por tentativa) | Este bot |
|---|---|---|
| 1080×1920, 12 s, muito movimento | ~22 s | **~7 s** |
| 720×1280, 4 s | — | **~3,5 s** |

Meça no seu computador com `npm run bench -- seu-video.mp4`.

O áudio sai em **Ogg/Opus mono 48 kHz**, o formato das mensagens de voz, que toca em todos os aparelhos. Leva um fade de 20 ms no começo e 120 ms no fim para não estalar quando a figurinha repete. Áudio totalmente mudo é detectado.

### A figurinha com som no protocolo

A figurinha e o áudio sobem como mídias separadas. O áudio recebe um `streamingSidecar` (HMAC-SHA256 de cada bloco de 64 KiB do arquivo cifrado, truncado em 10 bytes). A mensagem vai assim:

```
Message
 └─ 134 FutureProofMessage
      └─ 1 Message
           └─ 26 StickerMessage (WebP animado)
                └─ 26 AudioMessage (Ogg/Opus + streamingSidecar)
```

O [Baileys](https://github.com/WhiskeySockets/Baileys) conhece esses campos (`audioStickerMessage` e `stickerMessage.audioMessage`) desde a versão 7.2.2. O bot monta a mensagem e calcula o `streamingSidecar`, que o Baileys não calcula; um teste confere que os bytes enviados não mudam. Detalhes em [`src/sound-sticker.ts`](src/sound-sticker.ts).

## Estrutura

| Arquivo | Papel |
|---|---|
| [`src/bot.ts`](src/bot.ts) | Conexão, comandos, fila, mensagens de erro |
| [`src/convert.ts`](src/convert.ts) | Vídeo → WebP animado + áudio, com a estimativa de tamanho |
| [`src/sound-sticker.ts`](src/sound-sticker.ts) | Monta e envia a figurinha com som |
| [`src/sticker-text.ts`](src/sticker-text.ts) | Desenha o texto da figurinha, sem depender das fontes do sistema |
| [`src/collection.ts`](src/collection.ts) | Coleção de figurinhas de cada conversa (`!salvar`) |
| [`src/webp.ts`](src/webp.ts) | Lê o WebP e grava o nome do pacote (EXIF) |
| [`src/link-download.ts`](src/link-download.ts) | Baixa vídeos de TikTok/Instagram/YouTube/X pelo link, com fontes de reserva |
| [`src/commands.ts`](src/commands.ts) | Comandos e localização da mídia (inclusive citada) |
| [`src/queue.ts`](src/queue.ts) | Fila justa entre conversas, em paralelo, com limites e tempo máximo |
| [`src/limits.ts`](src/limits.ts) | Anti-flood: limite por pessoa/grupo e ritmo de envio |
| [`src/errors.ts`](src/errors.ts) | Reconhece cada erro, dá o código curto e guarda o registro (`!erros`) |
| [`src/pending.ts`](src/pending.ts) | Pedidos salvos em disco para retomar depois de uma queda |
| [`src/sticker-export.ts`](src/sticker-export.ts) | Figurinha → vídeo (`!video`) ou foto (`!foto`) |
| [`src/terminal.ts`](src/terminal.ts) | Visual da janela do bot: abertura, horário e etiquetas coloridas (OK, FIG, AVISO, ERRO…) |
| [`src/qr-page.ts`](src/qr-page.ts) | Página local com o QR de vinculação |
| [`src/local-inbox.ts`](src/local-inbox.ts) + [`src/inbox-page.ts`](src/inbox-page.ts) | Entrada de arquivos local, na porta 3998 |
| [`src/web-studio.ts`](src/web-studio.ts) + [`src/studio-page.ts`](src/studio-page.ts) | Estúdio opcional de links, prévia e envio para destinos autorizados |
| [`src/updater.ts`](src/updater.ts) | Atualização automática (git ou pacote do GitHub) |
| [`scripts/iniciar-bot.mjs`](scripts/iniciar-bot.mjs) + [`scripts/bot-termux.mjs`](scripts/bot-termux.mjs) | Inicializador do `npm start`: reabre o bot depois de atualizar; no Termux, abre o arquivo auxiliar sem flags do Node |

```bash
npm run converter -- video.mp4 [--inteiro] [--trecho 0:42-0:47] [--texto "cima | baixo"]   # gera saida/video.webp e saida/video.ogg, sem WhatsApp
npm run bench -- video.mp4                   # mede o tempo de cada etapa
npm run check                                # tipos + testes (os testes usam o FFmpeg)
```

## Perguntas frequentes

**Qual o tamanho máximo de uma figurinha com som?**
O bot faz figurinhas com som de até **30 segundos** e 1 MB. Os dois limites vêm do WhatsApp: desde dezembro de 2026 ele para o som em ~30 segundos (antes tocava até 60), e a imagem só aparece até ~1 MB: de 1,07 MB para cima toca o som e a figurinha fica em branco. No celular, figurinha com som de até ~10 segundos fica repetindo; acima disso toca uma vez só (teste de outro usuário, issue #24). Figurinha sem som segue o limite oficial: 10 segundos e 500 KB.

**Como fazer figurinha com som no WhatsApp?**
Rode este bot, mande um vídeo (ou um link do YouTube, TikTok, Instagram ou X) para o número dele com `!som` e use a figurinha que voltar: dá para reencaminhá-la para outras conversas.

Para usar uma foto ou vídeo como visual e o áudio de outro link, responda à mídia com `!img+som <link>` ou `!vid+som <link>`. Sem trecho, `!img+som` usa até 30 segundos e `!vid+som` usa 10 segundos; um intervalo escolhido pode ter até 30 segundos.

**O WhatsApp já não faz isso sozinho?**
Está começando: desde novembro de 2026 o WhatsApp libera aos poucos, para algumas pessoas, a criação de figurinha com som a partir de um vídeo da galeria. O bot funciona para todo mundo agora e faz o que o app não faz: figurinha direto de link, escolha do trecho exato de vídeos longos e uso em grupo.

**Como faço figurinha de um momento específico de um vídeo do YouTube?**
Mande `!som 1:23 <link>` (começa em 1:23 e usa 10 s) ou `!som 1:23-1:45 <link>` (só esse pedaço, de até 30 s). Ou, no YouTube, use **Compartilhar › Começar em** e mande o link com `!som`. Só o trecho é baixado, então funciona até com vídeos de horas.

**Como uso uma foto ou vídeo com o áudio de um link?**
Responda à foto com `!img+som <link>` ou ao vídeo com `!vid+som <link>`. Sem trecho, a foto usa até 30 segundos e o vídeo usa 10 segundos, desde o início (ou desde o `?t=` do YouTube). Para escolher o trecho de áudio, inclua o tempo: `!img+som 0:42-0:52 <link>`; ambos aceitam até 30 segundos. Se o áudio não puder ser usado, o bot manda a mídia sem som e informa o motivo.

**Funciona em grupo?**
Sim. Qualquer participante pode mandar `!som` com um vídeo ou respondendo a um vídeo do grupo (respeitando `ALLOWED_NUMBERS`, se configurado). Os adms do grupo podem calar o bot ali (`!silenciar`), deixar só os adms usarem (`!soadm on`) ou ligar a auto-figurinha (`!auto on`). Veja [Grupos e privado](#grupos-e-privado).

**Por que a figurinha chegou sem som?**
O bot responde com o motivo: o vídeo não tinha áudio, o áudio era mudo, ou o WhatsApp recusou a versão com som. Nesse caso ele manda a versão sem som para você não ficar sem nada.

**Posso usar no meu número pessoal?**
Pode, mas é mais seguro usar um número separado. Se usar o seu, os comandos que você digitar em qualquer conversa também serão atendidos.

**Precisa deixar o computador ligado?**
Sim, o bot precisa estar rodando para responder. Se ficar fora do ar por pouco tempo, ele responde ao voltar o que chegou nas últimas 3 horas. No Windows, o `LIGAR-COM-O-WINDOWS.bat` faz ele ligar sozinho com o computador. Para ficar 24 h, rode num servidor ou VPS (Node.js + FFmpeg).

## Solução de problemas

| Sintoma | O que fazer |
|---|---|
| "O FFmpeg instalado não tem o encoder…" | Instale um build completo do FFmpeg (veja Requisitos). |
| QR não aparece | Abra http://localhost:3999 no próprio computador. |
| `erro LINK-BLOQUEADO`, links do YouTube falhando, ou `LINK-BAIXAR` em post público do Instagram | O YouTube e o Instagram bloqueiam baixadores simples. Instale o **yt-dlp**, que o bot usa como reserva: Windows `winget install yt-dlp.yt-dlp`, macOS `brew install yt-dlp`, Linux/Termux `pip install -U yt-dlp`. Se já tem, atualize: `yt-dlp -U` (ou `pip install -U yt-dlp` se veio pelo pip). Os instaladores de 1 clique já instalam e atualizam a cada abertura. No Alpine e derivados, `sh iniciar-alpine.sh` tenta atualizar o pacote pelo `apk` sem interromper o bot se não tiver permissão; para atualizar manualmente, use `apk add --upgrade yt-dlp` com permissão de administrador. |
| Não dá para escanear o QR (o bot está no mesmo celular) | Ponha o número do bot em `PAIRING_NUMBER` no `.env`, apague a pasta `sessao/` e abra de novo: aparece um código para digitar no WhatsApp. |
| Termux: `npm ci` falha compilando `canvas` ou `sharp` | Rode `bash iniciar-termux.sh` (ele instala sem esses pacotes opcionais), ou `npm ci --omit=peer --ignore-scripts`. |
| Termux: o bot para com a tela apagada | Rode `termux-wake-lock` e tire o Termux da economia de bateria nas configurações do Android. |
| O `INICIAR-WINDOWS.bat` diz que não achou o FFmpeg logo depois de instalar | Feche a janela e abra o arquivo de novo (o Windows só enxerga programas novos numa janela nova). |
| "Não entendi o tempo…" | Use `!som 0:42` ou `!som 0:42-0:47` (minutos:segundos). |
| Bot demora a responder logo depois de ficar muito tempo desligado | Ao conectar, o WhatsApp entrega tudo o que chegou nesse tempo e o bot lê uma mensagem por vez antes das novas; com muitos grupos, no celular, leva alguns minutos. A janela mostra "pondo em dia as mensagens..." e avisa quando termina. Os pedidos feitos nesse meio-tempo são respondidos em seguida. |
| Bot não responde | Rode com `DEBUG=true` e veja se as mensagens chegam; confira `ALLOWED_NUMBERS` e se o grupo não está silenciado ou pausado (`!painel` no grupo, `!grupos` no privado do bot). |
| Alguém recebeu "erro XYZ · ref abc123" | Mande `!erros abc123` ao bot (ou digite `erros abc123` na janela) para ver o detalhe técnico. |
| "O bot caiu 5 vezes em 10 minutos" | Leia o erro na tela (ou em `dados/erros.jsonl`), resolva e abra o bot de novo. |
| "Outra cópia do bot abriu esta mesma sessão" | Só pode haver um bot rodando por sessão. Feche o outro. |
| "O celular desconectou o bot" | Apague a pasta `sessao/` e escaneie o QR de novo. |
| "Atualização automática: há arquivos do bot modificados…" | Você mudou arquivos do projeto (instalação pelo git). Desfaça com `git checkout .` ou atualize à mão. |
| "Não consegui instalar as dependências novas" | O bot tenta 4 vezes e, se não der, fecha. Confira a internet e abra o bot de novo: ele instala o que faltou. |

## Avisos

- **Formato não oficial.** A estrutura da figurinha com som vem de engenharia reversa do aplicativo; uma atualização do WhatsApp pode fazê-la chegar sem som. O bot então manda a versão sem som.
- **Cliente não oficial.** O [Baileys](https://github.com/WhiskeySockets/Baileys) conecta como "aparelho conectado". Automação no WhatsApp pode levar ao bloqueio do número, principalmente com muitas mensagens ou respostas a desconhecidos. Use com moderação e por sua conta e risco. Este projeto não tem relação com o WhatsApp nem com a Meta.
- A pasta `sessao/` equivale a estar logado na conta. Ela está no `.gitignore`: **nunca publique**.

---

<a id="english"></a>

## English

**WhatsApp sound sticker bot.** Send a video with the caption `!som` and get back an **animated sticker that plays the video's audio**. Built with Node.js, TypeScript, [Baileys](https://github.com/WhiskeySockets/Baileys) and FFmpeg.

- Turns phone videos, GIFs, videos sent as documents and **YouTube/TikTok/Instagram/X links** into WhatsApp **stickers with sound** (audio stickers).
- Pick the exact moment: `!som 0:42 <link>` or `!som 0:42-0:47 <link>`; only that clip is downloaded, so it works with hour-long videos. YouTube `?t=` links start at that time.
- Use a **voice message from the chat** as the sound: send a photo captioned `!som` as a reply to the audio.
- Per-group collection: reply to a sticker with `!salvar name`, then anyone in the chat sends `!name`. Meme captions with `!texto top | bottom`.
- One-click setup on Windows (`INICIAR-WINDOWS.bat` installs Node.js and FFmpeg via winget, or downloads the portable builds from the official sites when winget is missing, and opens the QR code in the browser); `iniciar-mac-linux.sh` for macOS/Linux.
- Fast: ~3–8 s per sticker. The video is decoded once, the WebP quality level is picked by sampling, and the audio is extracted in parallel.
- Fills the 512×512 square (center crop) or keeps the whole frame with transparent borders (`!som inteiro`).
- Custom sticker pack name, per-user fair queue, friendly error messages, silent-audio detection, graceful fallback to a regular sticker.
- Runs on a phone: Termux (Android) is supported via `bash iniciar-termux.sh`, linking with a pairing code instead of a QR code (`PAIRING_NUMBER`).
- Group panel: the owner makes the bot join by invite link (`!entrar`), lists every group (`!grupos`) and mutes, unmutes or leaves any of them from the bot's private chat (`!silenciar 3`, `!sair 3`). Group admins get their own panel: `!painel`, `!silenciar`/`!ativar`, admins-only mode (`!soadm on`), **auto-sticker** (`!auto on`) and a per-group pack name (`!pacote`). Repeated flooding pauses a person or group for 10 minutes; nobody is blocked on WhatsApp.
- Self-updating: checks every 6 hours for a new [published release](https://github.com/coelhobugado/whatsapp-figurinhas-com-som/releases) (fast-forward to the release tag for clones, release tarball for ZIP installs), then restarts itself. The bot owner can turn it off with `!atualizar off` (or `AUTO_UPDATE=false`).
- Conversion runs locally; no third-party conversion service. Links are fetched from the platforms themselves (one TikTok fallback uses SSSTik).

**Quick start:** install Node.js 22.12+ and FFmpeg (with libwebp, libopus, libx264), then:

```bash
npm install && cp .env.example .env && npm start
```

Scan the QR code in the terminal or at http://localhost:3999 from **Settings › Linked devices** on the bot's phone. Optionally, set `LOCAL_INBOX=true` and `WEB_STUDIO=true` to open the link studio at http://localhost:3998/estudio on the same computer. Commands: `!som` (sticker with sound), `!fig` (regular sticker), `!ajuda` (help).

**How the sound sticker is sent:** the WebP and an Ogg/Opus voice-note-style audio are uploaded separately. The audio gets a `streamingSidecar`, and the message is wrapped as `Message.134 (FutureProofMessage) › Message.26 (StickerMessage) › StickerMessage.26 (AudioMessage)`. Baileys has supported these fields since 7.2.2; the bot builds the message itself so it can add the sidecar. The format was reverse engineered and may break with WhatsApp updates; this project is not affiliated with WhatsApp or Meta. Use at your own risk.

## Créditos

O formato da figurinha com som foi estudado a partir do [r-daneel-whatsapp](https://github.com/FelipePalombo/r-daneel-whatsapp), de Felipe Palombo. O código deste bot foi escrito do zero.

## Licença

[MIT](LICENSE) © 2026 Gabriel Fonseca Silva

Os arquivos de exemplo `docs/exemplo-lhama.webp` e `docs/exemplo-lhama.mp4`, e a figurinha e o som do vídeo de demonstração no topo deste README, são um trecho de 4 s do curta [Caminandes: Llama Drama](https://commons.wikimedia.org/wiki/File:Caminandes-_Llama_Drama_-_Short_Movie.ogv) (Pablo Vazquez, Beorn Leonard e Francesco Siddi; música e som de Jan Morgenstern), © Blender Foundation, sob [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Eles continuam sob essa licença, não sob a MIT.

As letras do `!texto` (`src/letras.json`) vêm da fonte [Archivo](https://github.com/Omnibus-Type/Archivo), © The Archivo Project Authors, sob a [SIL Open Font License 1.1](src/letras-LICENCA.txt).

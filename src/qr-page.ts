/**
 * Página de QR protegida por chave que vira estúdio web após conectar o WhatsApp.
 * Mais fácil de escanear do que o QR desenhado com caracteres no terminal.
 */
import { createServer, type Server } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { spawn } from 'node:child_process';
import QRCode from 'qrcode';
import { log } from './terminal.js';
import { handleStudioRequest, studioPage, type StudioOptions } from './web-studio.js';

type State = { qr?: string; connected: boolean };
const state: State = { connected: false };
let server: Server | undefined;
let studio: StudioOptions | undefined;
const accessToken = randomBytes(24).toString('base64url');
function allowed(token: string | null): boolean {
  const supplied = Buffer.from(token ?? '');
  const expected = Buffer.from(accessToken);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}
function lanIp(): string {
  return Object.values(networkInterfaces()).flat().find(address =>
    address?.family === 'IPv4' && !address.internal)?.address ?? 'localhost';
}

export function qrPageUrl(port: number): string {
  return `http://${lanIp()}:${port}/?chave=${accessToken}`;
}

const PAGE = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0b1215"><title>Vincular WhatsApp</title>
<style>
  :root{color-scheme:dark;--bg:#0b1215;--panel:#152026;--line:#304047;--text:#f1f6f4;--muted:#a8b9bb;--green:#39d99a}
  *{box-sizing:border-box}body{margin:0;min-height:100vh;background:var(--bg);color:var(--text);font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}.topbar{border-bottom:1px solid #26353b;background:#0d161a}.topbar-inner{width:min(1020px,100% - 40px);min-height:72px;margin:auto;display:flex;align-items:center;justify-content:space-between;gap:16px}.brand{display:flex;align-items:center;gap:12px;font-weight:760;letter-spacing:-.025em}.brand-mark{width:38px;height:38px;border-radius:12px;background:var(--green);color:#092619;display:grid;place-items:center;box-shadow:0 0 0 5px #39d99a13}.brand-mark svg{width:23px;height:23px}.connection{display:inline-flex;align-items:center;gap:9px;border:1px solid #536148;border-radius:999px;padding:8px 13px;color:#f2e0aa;background:#302d1a;font-size:13px;font-weight:700;white-space:nowrap}.dot{width:7px;height:7px;border-radius:50%;background:#edc56a;box-shadow:0 0 0 4px #edc56a22}
  main{width:min(1020px,100% - 40px);margin:0 auto;padding:50px 0 55px}.intro{text-align:center;margin-bottom:29px}.intro h1{font-size:clamp(30px,4vw,43px);line-height:1.12;letter-spacing:-.045em;margin:0 0 9px}.intro p{color:var(--muted);margin:0}.panel{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:center;gap:38px;padding:34px;background:var(--panel);border:1px solid var(--line);border-radius:20px;box-shadow:0 22px 60px #00000024}.qr-wrap{text-align:center}.qr-frame{display:grid;place-items:center;width:min(100%,360px);aspect-ratio:1;margin:auto;padding:16px;border:1px solid #426657;border-radius:18px;background:#e9f2ed;box-shadow:0 0 0 7px #39d99a0c}.qr-frame svg{display:block;width:100%;height:100%;background:#fff;border-radius:8px}.qr-frame span{color:#284336;font-size:14px;font-weight:650}.qr-note{color:var(--muted);font-size:13px;margin:15px 0 0}.instructions h2{font-size:23px;letter-spacing:-.025em;margin:0 0 8px}.instructions>p{color:var(--muted);margin:0 0 25px}.steps{list-style:none;margin:0;padding:0;display:grid;gap:19px}.steps li{display:flex;align-items:flex-start;gap:12px}.number{flex:none;display:grid;place-items:center;width:27px;height:27px;border-radius:9px;background:#1e493b;color:#8df0bb;font-size:13px;font-weight:800}.steps b{font-weight:650}.footer{color:#83979a;font-size:12px;text-align:center;margin:24px 0 0}
  @media(max-width:700px){main{padding:30px 0 44px}.panel{grid-template-columns:1fr;gap:29px}.instructions h2{font-size:20px}.instructions>p{margin-bottom:18px}}
  @media(max-width:480px){.topbar-inner,main{width:min(100% - 28px,440px)}.topbar-inner{min-height:64px}.brand{font-size:14px}.brand-mark{width:34px;height:34px}.connection{padding:7px 10px;font-size:11px}.intro{margin-bottom:22px}.intro h1{font-size:31px}.panel{padding:19px;border-radius:15px;gap:24px}.steps{gap:15px}.qr-frame{width:min(100%,330px);padding:12px}.qr-note{font-size:12px}}
</style></head><body><header class="topbar"><div class="topbar-inner"><div class="brand"><span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M5 5.5A2.5 2.5 0 0 1 7.5 3h9A2.5 2.5 0 0 1 19 5.5v9a2.5 2.5 0 0 1-2.5 2.5H12l-4.5 4v-4A2.5 2.5 0 0 1 5 14.5v-9Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="m10 8 5 3.5-5 3V8Z" fill="currentColor"/></svg></span>Figurinhas com som</div><span class="connection"><span class="dot"></span><span id="connection">Aguardando conexão</span></span></div></header>
<main><div class="intro"><h1>Vincular WhatsApp</h1><p>Conecte o número do bot para abrir o estúdio de figurinhas.</p></div><div class="panel"><div class="qr-wrap"><div class="qr-frame" id="qr"><span>Aguardando QR…</span></div><p class="qr-note">O QR é atualizado automaticamente enquanto você vincula a conta.</p></div><div class="instructions"><h2>Conecte pelo celular</h2><p>Use o WhatsApp do número que vai enviar as figurinhas.</p><ol class="steps"><li><span class="number">1</span><span>Abra o <b>WhatsApp</b> no celular.</span></li><li><span class="number">2</span><span>Entre em <b>Configurações › Aparelhos conectados</b>.</span></li><li><span class="number">3</span><span>Toque em <b>Conectar um aparelho</b> e escaneie o QR.</span></li></ol></div></div><p class="footer">Após conectar, esta mesma página abre o estúdio. Guarde o link com chave em segurança.</p></main><script>
async function tick(){
  try{
    const r=await fetch('/estado?chave='+encodeURIComponent(new URLSearchParams(location.search).get('chave')||''),{cache:'no-store'}); const s=await r.json();
    const box=document.getElementById('qr');
    if(s.connected){document.getElementById('connection').textContent='Conectado';location.reload();return;}
    if(s.svg&&box.dataset.qr!==s.qr){box.innerHTML=s.svg;box.dataset.qr=s.qr;document.getElementById('connection').textContent='Aguardando leitura';}
  }catch{document.getElementById('connection').textContent='Sem resposta do bot';}
  setTimeout(tick,1500);
}
tick();
</script></body></html>`;

let opened = false;
/** Abre a página no navegador padrão (uma vez só). Usado pelo instalador de 1 clique. */
function openInBrowser(url: string): void {
  if (opened) return;
  opened = true;
  const [cmd, args]: [string, string[]] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref(); } catch { /* sem navegador: o QR continua no terminal */ }
}

export function startQrPage(port: number, options: { open?: boolean } = {}): void {
  if (options.open) setTimeout(() => openInBrowser(`http://localhost:${port}/?chave=${accessToken}`), 800);
  if (server) return;
  server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (!allowed(url.searchParams.get('chave'))) {
      res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
      res.end('Abra o link com chave mostrado na janela do bot.');
      return;
    }
    if (url.pathname === '/estado') {
      const svg = state.qr ? await QRCode.toString(state.qr, { type: 'svg', margin: 1, errorCorrectionLevel: 'L' }) : undefined;
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ connected: state.connected && (!studio || studio.online()), qr: state.qr, svg }));
      return;
    }
    if (studio && state.connected && studio.online() && url.pathname === '/') {
      studioPage(res);
      return;
    }
    if (studio && await handleStudioRequest(req, res, studio, url)) return;
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY' });
    res.end(PAGE);
  });
  server.listen(port, '0.0.0.0');
  server.on('listening', () => log.info('painel web protegido', qrPageUrl(port)));
  server.on('error', error => log.warn(`a página do QR (porta ${port}) não abriu`, `${error.message} · use o QR da janela ou mude QR_PORT no .env`));
}

export function setQrStudio(options: StudioOptions): void { studio = options; }

export function setQr(qr: string): void { state.qr = qr; state.connected = false; }

/** Marca como conectado; a página continua ativa para mostrar o estúdio. */
export function markConnected(): void {
  state.connected = true;
  state.qr = undefined;

}

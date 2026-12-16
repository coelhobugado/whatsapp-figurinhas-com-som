import type { ServerResponse } from 'node:http';

/** Tela de conexão; só oferece o QR quando ele está disponível. */
export function studioWaitingPage(res: ServerResponse, qrUrl?: string): void {
  res.writeHead(503, {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
  });
  res.end(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="5">
<title>Aguardando WhatsApp · Estúdio de figurinhas</title>
<style>
  :root{color-scheme:dark;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
  *{box-sizing:border-box}
  body{min-height:100dvh;margin:0;display:grid;place-items:center;padding:24px;background:radial-gradient(circle at 50% 0%,#16372e 0,#0b1215 48%);color:#f1f6f4}
  main{width:min(100%,480px);padding:clamp(25px,5vw,42px);border:1px solid #334941;border-radius:24px;background:#152026;box-shadow:0 28px 85px #0007}
  .icon{width:64px;height:64px;display:grid;place-items:center;border-radius:19px;background:#1c4938;color:#6af0b3}
  .icon svg{width:34px;height:34px}
  .tag{display:inline-block;margin:24px 0 10px;color:#82e9ba;font-size:12px;font-weight:800;letter-spacing:.12em;text-transform:uppercase}
  h1{margin:0;font-size:clamp(28px,5vw,38px);line-height:1.12;letter-spacing:-.04em}
  p{color:#b3c6c3;line-height:1.6}
  ol{padding-left:22px;color:#e4f0eb;line-height:1.7}
  li+li{margin-top:7px}
  a{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:11px 20px;border-radius:12px;background:#39d99a;color:#09281c;font-weight:800;text-decoration:none}
  a:hover{background:#65e9b2}a:focus-visible{outline:3px solid #a7ffce;outline-offset:3px}
  .note{margin:21px 0 0;color:#96aba7;font-size:13px}
</style></head><body><main>
<div class="icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><rect x="4" y="10" width="16" height="11" rx="3" stroke="currentColor" stroke-width="1.8"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></div>
<span class="tag">Estúdio protegido</span>
${qrUrl ? `<h1>Conecte o WhatsApp para continuar</h1>
<p>Há um QR esperando para vincular o bot.</p>
<ol><li>Abra a página do QR no computador. Se ela pedir senha, use a mesma mostrada pelo comando <strong>entrada</strong> no terminal do bot.</li><li>No WhatsApp do número do bot, vá em <strong>Configurações › Aparelhos conectados › Conectar um aparelho</strong> e escaneie o código.</li></ol>
<a href="${qrUrl}">Abrir página do QR</a>
<p class="note">Se você usa o Termux no mesmo celular do WhatsApp, conecte por código com PAIRING_NUMBER.</p>`
    : `<h1>Conectando ao WhatsApp…</h1>
<p>O estúdio abre sozinho em instantes quando a conexão voltar. Você pode deixar esta página aberta.</p>`}
<p class="note">A conexão é verificada automaticamente a cada 5 segundos.</p>
</main></body></html>`);
}

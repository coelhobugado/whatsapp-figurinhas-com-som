/**
 * Página "Mandar arquivos" da entrada local (http://localhost:3998): arraste fotos, GIFs, vídeos ou figurinhas
 * do computador e o bot manda as figurinhas (com som, quando tem) no WhatsApp de quem cuida dele.
 * Só abre neste computador. A página fala com o próprio servidor (mesma origem), sem senha.
 */
export const INBOX_PAGE = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Mandar figurinhas</title>
<style>
  :root{--bg:#f4f4f2;--card:#fff;--text:#1d1d1b;--muted:#6b6b66;--line:#d9d9d4;--accent:#1a7f37;--bad:#b42318}
  @media (prefers-color-scheme:dark){:root{--bg:#111b21;--card:#1f2c33;--text:#e9edef;--muted:#8696a0;--line:#2a3942;--accent:#25d366;--bad:#f97066}}
  body{margin:0;background:var(--bg);color:var(--text);font:16px/1.5 system-ui,sans-serif}
  main{max-width:560px;margin:0 auto;padding:24px 16px}
  h1{font-size:22px;margin:0 0 4px} p{margin:0 0 12px;color:var(--muted)}
  #zona{border:2px dashed var(--line);border-radius:14px;background:var(--card);padding:32px 16px;text-align:center;cursor:pointer;transition:.15s}
  #zona.sobre{border-color:var(--accent);transform:scale(1.01)}
  #zona b{display:block;font-size:18px;margin-bottom:4px;color:var(--text)}
  label{display:flex;gap:8px;align-items:center;margin:12px 0;color:var(--muted)}
  ul{list-style:none;padding:0;margin:16px 0 0}
  li{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:8px 12px;margin-bottom:8px;display:flex;justify-content:space-between;gap:12px}
  li span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .ok{color:var(--accent)} .erro{color:var(--bad)} .estado{font-size:14px;margin-bottom:16px}
  small{color:var(--muted)}
</style></head><body><main>
<h1>📲 Mandar figurinhas</h1>
<!-- STUDIO_LINK -->
<p>Arraste arquivos do computador. O bot transforma em figurinha e manda no seu WhatsApp.</p>
<div class="estado" id="estado">Conferindo o bot…</div>
<div id="zona" tabindex="0"><b>Solte os arquivos aqui</b>ou clique para escolher<br>
<small>Foto, GIF, vídeo (até 30 s com som) ou figurinha .webp. Para figurinha com som,<br>solte a .webp junto com o som de mesmo nome (.ogg, .mp3...).</small></div>
<input type="file" id="arquivos" multiple hidden accept="image/*,video/*,audio/*,.webp">
<label><input type="checkbox" id="inteiro"> Imagem inteira (com bordas), em vez de cortar o centro</label>
<ul id="lista"></ul>
<script>
const SOM = /\\.(ogg|opus|mp3|m4a|aac|wav)$/i;
const base = n => n.replace(/\\.[^.]+$/, '').toLowerCase();
const lista = document.getElementById('lista'), zona = document.getElementById('zona'), input = document.getElementById('arquivos');
let fila = Promise.resolve();

async function estado() {
  const box = document.getElementById('estado');
  try {
    const s = await authFetch('/estado').then(r => r.json());
    box.innerHTML = s.online ? '<span class="ok">● Bot conectado</span>' : '<span class="erro">● O bot ainda não conectou ao WhatsApp</span>';
  } catch { box.innerHTML = '<span class="erro">● O bot está fechado</span>'; }
}

function linha(nome) {
  const li = document.createElement('li');
  li.innerHTML = '<span></span><span>na fila…</span>';
  li.firstChild.textContent = nome;
  lista.prepend(li);
  return text => { li.lastChild.textContent = text; li.lastChild.className = text.startsWith('✅') ? 'ok' : text.startsWith('⚠') ? 'erro' : ''; };
}

function base64(file) {
  return new Promise((ok, falha) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = falha; r.readAsDataURL(file); });
}

async function enviar(trabalho) {
  const mostrar = linha(trabalho.nome);
  mostrar('fazendo…');
  try {
    const r = await trabalho.fazer();
    const corpo = await r.json().catch(() => ({}));
    if (!r.ok || !corpo.ok) throw new Error(corpo.erro || 'O bot não respondeu.');
    mostrar('✅ ' + (corpo.comSom ? 'mandada com som' : 'mandada') + (corpo.aviso ? ' · ' + corpo.aviso : ''));
  } catch (e) { mostrar('⚠️ ' + e.message); }
}

function receber(arquivos) {
  const todos = [...arquivos];
  const sons = new Map(todos.filter(f => SOM.test(f.name)).map(f => [base(f.name), f]));
  const usados = new Set();
  for (const f of todos) {
    if (SOM.test(f.name)) continue;
    const som = /\\.webp$/i.test(f.name) ? sons.get(base(f.name)) : undefined;
    if (som) {
      usados.add(som);
      fila = fila.then(() => enviar({ nome: f.name + ' + ' + som.name, fazer: async () => authFetch('/figurinha', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ webp: await base64(f), audio: await base64(som) }) }) }));
    } else {
      const inteiro = document.getElementById('inteiro').checked;
      fila = fila.then(() => enviar({ nome: f.name, fazer: () => authFetch('/arquivo?ajuste=' + (inteiro ? 'inteiro' : 'cortar'), {
        method: 'POST', headers: { 'content-type': f.type || 'application/octet-stream', 'x-nome': encodeURIComponent(f.name) }, body: f }) }));
    }
  }
  for (const s of sons.values()) if (!usados.has(s)) linha(s.name)('⚠️ som sozinho não vira figurinha: solte junto com a .webp de mesmo nome');
}

zona.onclick = () => input.click();
zona.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') input.click(); };
input.onchange = () => { receber(input.files); input.value = ''; };
zona.ondragover = e => { e.preventDefault(); zona.classList.add('sobre'); };
zona.ondragleave = () => zona.classList.remove('sobre');
zona.ondrop = e => { e.preventDefault(); e.stopPropagation(); zona.classList.remove('sobre'); receber(e.dataTransfer.files); };
document.ondragover = e => e.preventDefault();
document.ondrop = e => { e.preventDefault(); receber(e.dataTransfer.files); };
estado(); setInterval(estado, 10000);
</script></main></body></html>`;

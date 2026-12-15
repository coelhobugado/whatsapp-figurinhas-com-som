/** O estúdio pede senha em qualquer aparelho; a página de arquivos só dispensa senha no próprio aparelho. */
export const INBOX_AUTH_SCRIPT = `<script>
const authLocal = (location.hostname === 'localhost' || location.hostname === '127.0.0.1') && location.pathname !== '/estudio';
try { localStorage.removeItem('figurinhas-entrada-token'); } catch {} // apaga senhas guardadas por versões anteriores
let inboxToken = '';
let authError = '';
function askToken() {
  return new Promise((resolve, reject) => {
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-labelledby', 'auth-title');
    dialog.innerHTML = '<form method="dialog" style="display:grid;gap:18px"><div style="width:48px;height:48px;border-radius:15px;background:#193f32;color:#57e6a9;display:grid;place-items:center;font-size:26px" aria-hidden="true">◆</div><div><h2 id="auth-title" style="margin:0 0 8px;font-size:24px;letter-spacing:-.03em">Entrar no estúdio</h2><p style="margin:0;color:#a8b9bb;line-height:1.5">Digite a senha mostrada ao escrever <strong style="color:#f1f6f4">entrada</strong> na janela do bot.</p></div><label style="display:grid;gap:8px;font-size:14px;font-weight:650">Senha da entrada<input name="token" type="password" autocomplete="off" required style="width:100%;height:48px;padding:0 14px;border-radius:11px;border:1px solid #496168;background:#0e181c;color:#f1f6f4;font:inherit;outline:none"></label><p id="auth-error" role="alert" style="min-height:20px;margin:0;color:#ff9b91;font-size:14px"></p><div style="display:flex;justify-content:flex-end;gap:10px"><button type="button" data-cancel style="padding:11px 16px;border:0;border-radius:10px;background:#25353b;color:#f1f6f4;font:inherit;cursor:pointer">Cancelar</button><button type="submit" style="padding:11px 20px;border:0;border-radius:10px;background:#39d99a;color:#08251a;font:inherit;font-weight:750;cursor:pointer">Entrar</button></div></form>';
    Object.assign(dialog.style, { width:'min(420px, calc(100vw - 32px))', maxWidth:'none', padding:'28px', border:'1px solid #38514d', borderRadius:'20px', background:'#152026', color:'#f1f6f4', boxShadow:'0 28px 90px #0009', fontFamily:'system-ui,sans-serif' });
    const style = document.createElement('style');
    style.textContent = 'dialog::backdrop{background:#050b0de8;backdrop-filter:blur(7px)}dialog input:focus{border-color:#39d99a!important;box-shadow:0 0 0 3px #39d99a30}dialog button:focus-visible{outline:3px solid #9ef6c9;outline-offset:3px}';
    document.head.append(style);
    document.body.append(dialog);
    dialog.querySelector('#auth-error').textContent = authError;
    dialog.querySelector('[data-cancel]').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => { dialog.remove(); style.remove(); reject(new Error('Entrada cancelada.')); }, { once:true });
    dialog.querySelector('form').addEventListener('submit', event => {
      event.preventDefault();
      const token = dialog.querySelector('input').value.trim();
      if (!token) return;
      dialog.remove(); style.remove();
      resolve(token);
    });
    dialog.showModal();
    dialog.querySelector('input').focus();
  });
}
async function authFetch(url, options = {}) {
  if (authLocal) return fetch(url, options);
  if (location.pathname !== '/estudio') {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!inboxToken) inboxToken = await askToken();
      const headers = new Headers(options.headers);
      headers.set('authorization', 'Bearer ' + inboxToken);
      const response = await fetch(url, { ...options, headers });
      if (response.status !== 401) return response;
      inboxToken = '';
      authError = 'Senha incorreta. Confira a senha na janela do bot.';
    }
    throw new Error('Senha da entrada incorreta.');
  }
  let response = await fetch(url, options);
  if (response.status !== 401) return response;
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await askToken();
    const headers = new Headers();
    headers.set('authorization', 'Bearer ' + token);
    const login = await fetch('/estudio/login', { method:'POST', headers });
    if (login.ok) {
      response = await fetch(url, options);
      if (response.status !== 401) return response;
    }
    authError = 'Senha incorreta. Confira a senha na janela do bot.';
  }
  throw new Error('Senha da entrada incorreta.');
}
const studioReady = location.pathname === '/estudio' ? new Promise(resolve => {
  window.addEventListener('DOMContentLoaded', async () => {
    const page = [...document.body.children];
    for (const element of page) element.style.visibility = 'hidden';
    try {
      await authFetch('/estudio/estado');
      for (const element of page) element.style.visibility = '';
      resolve();
    } catch {
      document.body.innerHTML = '<main style="max-width:420px;margin:12vh auto;padding:24px;font:16px system-ui"><h1>Senha necessária</h1><p>Digite a senha mostrada ao escrever entrada na janela do bot.</p><button type="button" onclick="location.reload()">Tentar de novo</button></main>';
    }
  }, { once: true });
}) : Promise.resolve();
</script>`;

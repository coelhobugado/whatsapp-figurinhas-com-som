/** Páginas locais continuam sem senha; no Wi-Fi, cada navegador pede a senha da entrada uma vez. */
export const INBOX_AUTH_SCRIPT = `<script>
const authLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
const authKey = 'figurinhas-entrada-token';
async function authFetch(url, options = {}) {
  if (authLocal) return fetch(url, options);
  for (let attempt = 0; attempt < 2; attempt++) {
    let token = localStorage.getItem(authKey);
    if (!token) token = window.prompt('Digite a senha da entrada mostrada ao digitar "entrada" no bot:')?.trim();
    if (!token) throw new Error('Informe a senha da entrada para usar esta página.');
    const headers = new Headers(options.headers);
    headers.set('authorization', 'Bearer ' + token);
    const response = await fetch(url, { ...options, headers });
    if (response.status !== 401) {
      localStorage.setItem(authKey, token);
      return response;
    }
    localStorage.removeItem(authKey);
    window.alert('Senha incorreta. Confira a senha ao digitar "entrada" na janela do bot.');
  }
  throw new Error('Senha da entrada incorreta.');
}
</script>`;

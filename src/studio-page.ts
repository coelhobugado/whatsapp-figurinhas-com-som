/** Página de criação: a figurinha só é enviada depois que a pessoa aprova a prévia. */
export const STUDIO_PAGE = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Estúdio de figurinhas</title>
<style>
  :root{color-scheme:dark;--bg:#0b1215;--card:#152026;--line:#304047;--text:#f1f6f4;--muted:#a8b9bb;--green:#39d99a;--bad:#ff9b91}
  *{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}input,select,button{font:inherit}
  .topbar{border-bottom:1px solid #26353b;background:#0d161a}.topbar-inner{width:min(1160px,100% - 40px);min-height:72px;margin:auto;display:flex;align-items:center;justify-content:space-between;gap:16px}.brand{display:flex;align-items:center;gap:12px;font-weight:760;letter-spacing:-.025em}.brand-mark{width:38px;height:38px;border-radius:12px;background:var(--green);color:#092619;display:grid;place-items:center;box-shadow:0 0 0 5px #39d99a13}.brand-mark svg{width:23px;height:23px}.connected{display:inline-flex;align-items:center;gap:9px;border:1px solid #326a55;border-radius:999px;padding:8px 13px;color:#b7f4d4;background:#123126;font-size:13px;font-weight:700;white-space:nowrap}.dot{width:7px;height:7px;border-radius:50%;background:var(--green);box-shadow:0 0 0 4px #39d99a22}
  main{width:min(1160px,100% - 40px);margin:auto;padding:34px 0 55px}h1{font-size:clamp(29px,3.5vw,43px);letter-spacing:-.045em;line-height:1.12;margin:0 0 9px}.lead{color:var(--muted);margin:0 0 27px;max-width:620px}.workspace{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,.9fr);gap:20px;align-items:start}
  .card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:24px;box-shadow:0 20px 50px #00000018}.card h2{display:flex;align-items:center;gap:10px;font-size:19px;letter-spacing:-.02em;margin:0 0 21px}.step{flex:none;display:grid;place-items:center;width:27px;height:27px;border-radius:9px;background:#1e493b;color:#8df0bb;font-size:13px;font-weight:800}
  label{display:block;margin:0 0 16px;font-weight:650;font-size:14px}label small{font-weight:400;color:var(--muted)}input,select{display:block;width:100%;height:47px;margin-top:7px;padding:0 13px;background:#10191e;color:var(--text);border:1px solid #3a4d54;border-radius:11px;outline:none;min-width:0}input::placeholder{color:#81979a}input:focus,select:focus{border-color:var(--green);box-shadow:0 0 0 3px #39d99a26}
  .row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.buttons{display:flex;gap:10px;flex-wrap:wrap}.button{border:0;border-radius:11px;min-height:47px;padding:11px 19px;background:var(--green);color:#08251a;font-weight:800;cursor:pointer;transition:transform .15s,background .15s,opacity .15s}.button:hover{background:#63e7b0;transform:translateY(-1px)}.button:disabled{opacity:.5;cursor:wait;transform:none}.button:focus-visible{outline:3px solid #9ef6c9;outline-offset:3px}.secondary{background:#25353b;color:var(--text)}.secondary:hover{background:#30454c}
  .form-actions{display:grid;grid-template-columns:1fr 1fr;gap:10px}.form-actions .button{width:100%}#status{min-height:23px;margin-top:13px;color:#b9eccc;font-size:14px}#status.error{color:var(--bad)}.preview-box{min-height:330px;display:grid;place-items:center;background:#0e181c;border:1px solid #2c3b41;border-radius:13px;overflow:hidden}.empty{text-align:center;padding:30px;max-width:280px}.empty-symbol{display:grid;place-items:center;width:62px;height:62px;margin:0 auto 15px;border-radius:17px;background:#1b3030;color:var(--green)}.empty-symbol svg{width:32px;height:32px}.empty strong{display:block;font-size:17px}.empty p{color:var(--muted);font-size:14px;margin:7px 0 0}
  #preview-content[hidden],#send-panel[hidden],#empty[hidden]{display:none}#preview-content{width:100%;text-align:center;padding:16px}#preview-content [hidden]{display:none}#som{display:block;width:min(100%,370px);margin:12px auto 0}#video,#figurinha{display:block;width:min(100%,370px);aspect-ratio:1;margin:auto;background:#090e10;border-radius:11px;object-fit:contain}#detalhe{margin:13px auto 0;color:var(--muted);font-size:13px;max-width:400px;overflow-wrap:anywhere}
  #send-panel{grid-column:1/-1}.send-grid{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:16px;align-items:end}.send-grid label{margin:0}.send-actions{display:flex;gap:10px}.send-actions .button{white-space:nowrap}.send-note{color:var(--muted);font-size:13px;margin:15px 0 0}#send-status{min-height:20px;margin-top:10px;color:#b9eccc;font-size:14px}#send-status.error{color:var(--bad)}.hint{color:var(--muted);font-size:13px;margin:0 0 20px}.footer{color:#83979a;font-size:12px;margin-top:25px;text-align:center}
  @media(max-width:850px){.workspace{grid-template-columns:1fr}#send-panel{grid-column:auto}.send-grid{grid-template-columns:1fr}.send-actions .button:first-child{flex:1}}
  @media(max-width:560px){.topbar-inner,main{width:min(100% - 28px,440px)}.topbar-inner{min-height:64px}.brand{font-size:14px}.brand-mark{width:34px;height:34px}.connected{padding:7px 10px;font-size:11px}main{padding:26px 0 40px}h1{font-size:31px}.card{padding:18px;border-radius:15px}.row{grid-template-columns:1fr;gap:0}.form-actions{grid-template-columns:1fr}.preview-box{min-height:290px}.send-actions{flex-direction:column}.send-actions .button{width:100%}}
  @media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}.button{transition:none}}
</style></head><body><header class="topbar"><div class="topbar-inner"><div class="brand"><span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M5 5.5A2.5 2.5 0 0 1 7.5 3h9A2.5 2.5 0 0 1 19 5.5v9a2.5 2.5 0 0 1-2.5 2.5H12l-4.5 4v-4A2.5 2.5 0 0 1 5 14.5v-9Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="m10 8 5 3.5-5 3V8Z" fill="currentColor"/></svg></span>Figurinhas com som</div><span class="connected"><span class="dot"></span>WhatsApp conectado</span></div></header>
<main><p><a href="/">← Mandar arquivo do computador</a></p><h1>Estúdio de figurinhas</h1><p class="lead">Escolha um vídeo, confira o resultado e envie para a conversa certa.</p><div class="workspace">
<section class="card" aria-labelledby="form-title"><h2 id="form-title"><span class="step">1</span>Crie sua figurinha</h2>
<label for="link">Link do vídeo<input id="link" type="url" inputmode="url" placeholder="Cole um link do YouTube, TikTok, Instagram ou X…" autocomplete="off" spellcheck="false"></label>
<div class="row"><label for="inicio">Início do trecho<input id="inicio" placeholder="0:42 ou 42s"></label><label for="fim">Fim <small>(opcional)</small><input id="fim" placeholder="1:05"></label></div>
<div class="row"><label for="modo">Tipo de figurinha<select id="modo"><option value="som">Com som</option><option value="fig">Sem som</option></select></label><label for="ajuste">Enquadramento<select id="ajuste"><option value="cortar">Preencher o quadrado</option><option value="inteiro">Mostrar imagem inteira</option></select></label></div>
<p class="hint">YouTube, TikTok, Instagram e X. Sem fim informado: 10 s. Com som: até 30 s.</p><div class="form-actions"><button class="button" id="carregar" type="button">Carregar vídeo</button><button class="button secondary" id="preparar" type="button" disabled>Preparar prévia</button></div><div id="status" role="status" aria-live="polite"></div></section>
<section class="card" id="preview" aria-labelledby="preview-title"><h2 id="preview-title"><span class="step">2</span><span id="preview-heading">Confira o trecho</span></h2><div class="preview-box"><div class="empty" id="empty"><div class="empty-symbol" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><rect x="3" y="4" width="18" height="16" rx="3" stroke="currentColor" stroke-width="1.8"/><path d="m10 8 6 4-6 4V8Z" fill="currentColor"/></svg></div><strong>Seu vídeo aparece aqui</strong><p>Escolha o início e o fim, depois clique em Carregar vídeo.</p></div><div id="preview-content" hidden><video id="video" controls playsinline preload="metadata" aria-label="Vídeo ou figurinha para conferência"></video><img id="figurinha" alt="Figurinha pronta para conferência" hidden><audio id="som" controls preload="metadata" aria-label="Som da figurinha" hidden></audio><p id="detalhe"></p></div></div></section>
<section class="card" id="send-panel" aria-labelledby="send-title" hidden><h2 id="send-title"><span class="step">3</span>Escolha onde enviar</h2><div class="send-grid"><div><label for="destino">Conversa ou grupo autorizado<select id="destino"><option value="">Escolha um destino</option><option value="own">Meu próprio WhatsApp</option></select></label></div><div class="send-actions"><button class="button secondary" id="descartar" type="button">Descartar</button><button class="button" id="enviar" type="button">Enviar figurinha</button></div></div><div id="send-status" role="status" aria-live="polite"></div><p class="send-note">A figurinha só será enviada depois que você clicar em “Enviar figurinha”.</p></section>
</div><div class="footer">Sua prévia fica disponível por 5 minutos e não é enviada automaticamente.</div></main>
<script>
const byId = id => document.getElementById(id);
const status = (message, error=false) => { for(const id of ['status','send-status']){byId(id).textContent=message;byId(id).className=error?'error':'';} };
let loaded = null, current = null, mediaUrls = [];
function blobUrl(blob){const url=URL.createObjectURL(blob);mediaUrls.push(url);return url;}
function clearVideo(){for(const id of ['video','som']){const media=byId(id);media.pause();media.removeAttribute('src');media.load();}byId('som').onplay=null;byId('figurinha').removeAttribute('src');for(const url of mediaUrls)URL.revokeObjectURL(url);mediaUrls=[];byId('video').hidden=false;byId('figurinha').hidden=true;byId('som').hidden=true;}
function reset(){loaded=null;current=null;byId('preparar').disabled=true;byId('empty').hidden=false;byId('preview-content').hidden=true;byId('send-panel').hidden=true;byId('preview-heading').textContent='Confira o trecho';clearVideo();}
function formData(){return {link:byId('link').value.trim(),start:byId('inicio').value.trim(),end:byId('fim').value.trim(),mode:byId('modo').value,fit:byId('ajuste').value};}
for(const id of ['link','inicio','fim','modo','ajuste']) byId(id).addEventListener('input',()=>{reset();status('');});
async function request(path, payload){
  const response=await authFetch(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
  const body=await response.json().catch(()=>({}));
  if(!response.ok||!body.ok) throw new Error(body.erro||'O bot não respondeu. Tente de novo.');
  return body;
}
async function getMedia(path,type){
  const response=await authFetch(path,{cache:'no-store'});
  if(!response.ok||!(response.headers.get('content-type')||'').includes(type))
    throw new Error('Não consegui abrir a prévia. Tente carregar o vídeo novamente.');
  const blob=await response.blob();
  if(!blob.size)throw new Error('O vídeo veio vazio. Tente carregar o trecho de novo.');
  return blob;
}
// Sem a prévia em MP4 (FFmpeg antigo no computador do bot): o navegador abre a própria figurinha, com o som embaixo.
async function showSticker(base,withSound){
  const sticker=await getMedia(base+'/figurinha','image/webp');
  const sound=withSound?await getMedia(base+'/som','audio/ogg'):null;
  clearVideo();
  const image=byId('figurinha'),audio=byId('som');
  image.src=blobUrl(sticker);
  await image.decode().catch(()=>{throw new Error('O navegador não conseguiu abrir a figurinha. Tente outro navegador.');});
  if(sound){
    audio.src=blobUrl(sound);
    // Um endereço novo faz a animação recomeçar junto com o som.
    audio.onplay=()=>{if(audio.currentTime<0.1)image.src=blobUrl(sticker);};
  }
  byId('video').hidden=true;image.hidden=false;audio.hidden=!sound;
  byId('empty').hidden=true;byId('preview-content').hidden=false;
}
async function showVideo(path){
  const blob=await getMedia(path,'video/mp4');
  clearVideo();const mediaUrl=blobUrl(blob);
  const video=byId('video');
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{cleanup();reject(new Error('O navegador demorou para abrir o vídeo. Tente carregar de novo.'));},15000);
    const cleanup=()=>{clearTimeout(timer);video.removeEventListener('loadedmetadata',ready);video.removeEventListener('error',failed);};
    const ready=()=>{cleanup();resolve();};
    const failed=()=>{cleanup();reject(new Error('O navegador não conseguiu reproduzir a prévia. Tente outro link ou trecho.'));};
    video.addEventListener('loadedmetadata',ready,{once:true});video.addEventListener('error',failed,{once:true});
    video.src=mediaUrl;video.load();
  });
  byId('empty').hidden=true;byId('preview-content').hidden=false;
}
async function destinations(){
  try{
    const response=await authFetch('/estudio/destinos');
    const data=await response.json();
    if(!response.ok||!data.ok) return;
    const select=byId('destino');
    for(const target of data.destinos){const option=document.createElement('option');option.value=target.id;option.textContent=target.name;select.append(option);}
  }catch{}
}
byId('carregar').onclick=async()=>{
  reset();const button=byId('carregar');button.disabled=true;status('Baixando o trecho e preparando o vídeo…');
  try{
    const data=await request('/estudio/carregar',formData());
    await showVideo('/estudio/carregado/'+data.id+'/video');
    loaded=data.id;byId('preparar').disabled=false;
    byId('detalhe').textContent=(data.title?data.title+' · ':'')+Math.round(data.durationMs/1000)+' s de vídeo'+(data.notice?' · '+data.notice:'');
    status('Vídeo carregado. Confira o trecho e depois prepare a figurinha.');
    byId('preview').scrollIntoView({behavior:'smooth'});
  }catch(error){reset();status(error.message,true);}finally{button.disabled=false;}
};
byId('preparar').onclick=async()=>{
  if(!loaded){status('Carregue o vídeo primeiro.',true);return;}
  current=null;byId('send-panel').hidden=true;const button=byId('preparar');button.disabled=true;status('Convertendo o trecho em figurinha…');
  try{
    const data=await request('/estudio/preparar',{...formData(),loadedId:loaded});
    const base='/estudio/previa/'+data.id;
    if(data.withVideo)await showVideo(base+'/video');else await showSticker(base,data.withSound);
    current=data.id;byId('send-panel').hidden=false;byId('preview-heading').textContent='Confira a figurinha';
    byId('detalhe').textContent=(data.title?data.title+' · ':'')+Math.round(data.durationMs/1000)+' s · '+(data.withSound?'com som':'sem som')+(data.notice?' · '+data.notice:'');
    status('Figurinha pronta. Dê play antes de enviar.');
    byId('preview').scrollIntoView({behavior:'smooth'});
  }catch(error){status(error.message,true);}finally{button.disabled=false;}
};
byId('descartar').onclick=()=>{reset();status('Prévia descartada.');};
byId('enviar').onclick=async()=>{
  if(!current)return;
  const value=byId('destino').value;
  if(!value){status('Escolha uma conversa ou grupo antes de enviar.',true);byId('destino').focus();return;}
  const kind=value.startsWith('group:')?'group':value.startsWith('number:')?'number':'own';
  const target=kind==='own'?undefined:value.slice(value.indexOf(':')+1);
  const button=byId('enviar');button.disabled=true;status('Enviando pelo WhatsApp…');
  try{const result=await request('/estudio/enviar',{id:current,kind,target});reset();status('Figurinha enviada '+(result.withSound?'com som':'sem som')+(result.notice?' · '+result.notice:''));byId('status').scrollIntoView({behavior:'smooth',block:'center'});}
  catch(error){status(error.message,true);}finally{button.disabled=false;}
};
studioReady.then(destinations);
</script></main></body></html>`;

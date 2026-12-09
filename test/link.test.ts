import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCommand } from '../src/commands.js';
import { findLink, isTruncated, linkFailMessage, pickXVideo, xStatusId, xSyndicationToken, youtubeId } from '../src/link-download.js';

test('acha links de TikTok, Instagram e YouTube no meio do texto', () => {
  assert.deepEqual(findLink('!som https://vm.tiktok.com/ZMabc123/'), { url: 'https://vm.tiktok.com/ZMabc123/', platform: 'tiktok' });
  assert.deepEqual(findLink('olha https://www.tiktok.com/@user/video/123?lang=pt.'), { url: 'https://www.tiktok.com/@user/video/123?lang=pt', platform: 'tiktok' });
  assert.equal(findLink('!fig https://www.instagram.com/reel/ABC_def-1/?igsh=x')?.platform, 'instagram');
  assert.equal(findLink('https://instagram.com/p/ABC/')?.platform, 'instagram');
  // "Compartilhar › Copiar link" no app gera /share/<código>, que redireciona para o post (o yt-dlp segue sozinho).
  assert.deepEqual(findLink('!som https://www.instagram.com/share/BBkKyGemBh'), { url: 'https://www.instagram.com/share/BBkKyGemBh', platform: 'instagram' });
  assert.equal(findLink('https://www.instagram.com/share/reel/BBkKyGemBh')?.platform, 'instagram');
  assert.equal(findLink('https://youtu.be/jNQXAC9IVRw?si=a')?.platform, 'youtube');
  assert.equal(findLink('https://www.youtube.com/shorts/jNQXAC9IVRw')?.platform, 'youtube');
  assert.equal(findLink('https://m.youtube.com/watch?v=jNQXAC9IVRw&t=3')?.platform, 'youtube');
});

test('ignora links de outros sites e perfis', () => {
  assert.equal(findLink('https://example.com/video.mp4'), undefined);
  assert.equal(findLink('https://www.instagram.com/nasa/'), undefined);
  assert.equal(findLink('!som'), undefined);
});

test('pega o primeiro link quando há vários', () => {
  assert.equal(findLink('https://youtu.be/jNQXAC9IVRw e https://vm.tiktok.com/x/')?.platform, 'youtube');
});

test('extrai o id do YouTube', () => {
  assert.equal(youtubeId('https://youtu.be/jNQXAC9IVRw?si=a'), 'jNQXAC9IVRw');
  assert.equal(youtubeId('https://www.youtube.com/watch?feature=x&v=jNQXAC9IVRw'), 'jNQXAC9IVRw');
  assert.equal(youtubeId('https://www.youtube.com/shorts/jNQXAC9IVRw'), 'jNQXAC9IVRw');
});

test('!som e !fig aceitam link; !baixar não existe', () => {
  assert.equal(parseCommand('!som https://youtu.be/x'), 'som');
  assert.equal(parseCommand('!fig https://youtu.be/x'), 'figurinha');
  assert.equal(parseCommand('!baixar https://youtu.be/x'), undefined);
});

test('tempo de início que vem no link do YouTube', async () => {
  const { youtubeStart } = await import('../src/link-download.js');
  assert.equal(youtubeStart('https://youtu.be/jNQXAC9IVRw?t=42'), 42);
  assert.equal(youtubeStart('https://www.youtube.com/watch?v=jNQXAC9IVRw&t=1m5s'), 65);
  assert.equal(youtubeStart('https://www.youtube.com/watch?v=jNQXAC9IVRw&t=90s'), 90);
  assert.equal(youtubeStart('https://www.youtube.com/embed/jNQXAC9IVRw?start=12'), 12);
  assert.equal(youtubeStart('https://youtu.be/jNQXAC9IVRw?si=abc'), undefined);
});

test('nota quando o download veio cortado (bloqueio do YouTube)', () => {
  // Caso real: 105 KB de um vídeo que deveria ter ~5 MB.
  assert.equal(isTruncated(105_140, 5_262_783), true);
  assert.equal(isTruncated(4_900_000, 5_262_783), false);
  // A taxa de bits é uma média: arquivo um pouco menor que o esperado é normal.
  assert.equal(isTruncated(3_000_000, 5_262_783), false);
  // Sem tamanho esperado (TikTok, Instagram) ou sem content-length, não dá para dizer.
  assert.equal(isTruncated(105_140, undefined), false);
  assert.equal(isTruncated(0, 5_262_783), false);
});

test('falha no Instagram aponta para o yt-dlp, não para o post', () => {
  // O Instagram recusa a consulta anônima (401) até em post público: quem resolve é o yt-dlp, instalado e atualizado.
  const semYtDlp = linkFailMessage('instagram', false);
  assert.match(semYtDlp, /instalando o yt-dlp/);
  assert.doesNotMatch(semYtDlp, /conta privada/);
  assert.match(linkFailMessage('instagram', true), /atualizando o yt-dlp/);
  assert.match(linkFailMessage('tiktok', false), /Confira se o link está certo/);
});

test('acha links de post do X (x.com e twitter.com)', () => {
  assert.deepEqual(findLink('!som https://x.com/fulano/status/1790637656616943991?s=46'),
    { url: 'https://x.com/fulano/status/1790637656616943991?s=46', platform: 'x' });
  assert.equal(findLink('olha https://twitter.com/fulano/status/123456789.')?.url, 'https://twitter.com/fulano/status/123456789');
  assert.equal(findLink('https://mobile.twitter.com/a_b/status/1')?.platform, 'x');
  assert.equal(findLink('https://x.com/i/web/status/1790637656616943991')?.platform, 'x');
  assert.equal(findLink('https://x.com/fulano/status/1/video/1')?.platform, 'x');
  // Perfil, outro site terminado em x.com: não é post.
  assert.equal(findLink('https://x.com/fulano'), undefined);
  assert.equal(findLink('https://fox.com/a/status/1'), undefined);
  assert.equal(xStatusId('https://x.com/fulano/status/1790637656616943991/video/1'), '1790637656616943991');
});

test('X: senha do widget de incorporar e escolha da qualidade', () => {
  assert.match(xSyndicationToken('1790637656616943991'), /^[a-z0-9]+$/);
  const variant = (bitrate: number, name: string) => ({ bitrate, content_type: 'video/mp4', url: `https://video.twimg.com/${name}.mp4` });
  const urls = pickXVideo([
    { type: 'photo' },
    { type: 'video', video_info: { variants: [
      { content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/lista.m3u8' },
      variant(288_000, '270p'), variant(10_368_000, '1080p'), variant(2_176_000, '720p'), variant(832_000, '360p'),
    ] } },
  ]);
  // 720p primeiro (cabe e fica nítido), depois as menores e, por último, a de 1080p.
  assert.deepEqual(urls.map(u => u.split('/').pop()), ['720p.mp4', '360p.mp4', '270p.mp4', '1080p.mp4']);
  assert.deepEqual(pickXVideo([{ type: 'photo' }]), []);
});

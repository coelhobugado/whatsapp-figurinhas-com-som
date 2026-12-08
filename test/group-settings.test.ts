import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { WAMessage } from '@whiskeysockets/baileys';
import { commandScope, GroupSettings, parseGroupState, parseOwnerInSilenced, parseInviteCode, parseTarget } from '../src/group-settings.js';
import { FloodGuard } from '../src/limits.js';
import {
  ADMIN_HELP_TEXT, AUTO_MAX_VIDEO_SECONDS, autoStickerMedia, GROUP_ADMIN_HELP_TEXT, HELP_TEXT, helpText, parseCommand, parseOnOff, parseUpdateAction,
  suggestCommand,
} from '../src/commands.js';

const A = '120363000000000001@g.us', B = '120363000000000002@g.us', C = '120363000000000003@g.us';
const PRIVATE = '5511999998888@s.whatsapp.net';

async function tempDir(t: { after: (fn: () => Promise<void>) => void }): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'bot-teste-grupos-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('grupos: na primeira vez, os grupos em que o bot já está continuam ativos', async t => {
  const dir = await tempDir(t);
  const groups = new GroupSettings(dir, { newGroups: 'silenciados' });
  assert.equal(groups.get(A).state, 'ativo', 'antes de registrar, tudo responde como antes');
  groups.adopt([A, B]);
  assert.equal(groups.get(A).state, 'ativo');
  assert.equal(groups.get(B).state, 'ativo');
  // Depois disso, grupo novo segue a regra dos grupos novos.
  assert.equal(groups.ensure(C), true);
  assert.equal(groups.get(C).state, 'silenciado');
  assert.equal(groups.ensure(C), false, 'já conhecido');
  assert.ok(groups.answersIn(A) && !groups.answersIn(C) && groups.answersIn(PRIVATE));
});

test('grupos: guarda as escolhas em dados/grupos.json e lê de volta (sem telefone nenhum)', async t => {
  const dir = await tempDir(t);
  const groups = new GroupSettings(dir);
  groups.adopt([A]);
  groups.update(A, { adminsOnly: true, auto: true, pack: 'Turma', publisher: 'Ana' });
  groups.update(B, { state: 'silenciado' });
  const reopened = new GroupSettings(dir);
  assert.deepEqual(reopened.get(A), { state: 'ativo', adminsOnly: true, auto: true, pack: 'Turma', publisher: 'Ana' });
  assert.equal(reopened.get(B).state, 'silenciado');
  assert.equal(reopened.silencedCount, 1);
  // Desligar tira a chave do arquivo (fica limpo); esquecer remove o grupo.
  reopened.update(A, { auto: false, pack: undefined, publisher: undefined });
  assert.deepEqual(reopened.get(A), { state: 'ativo', adminsOnly: true });
  reopened.forget(B);
  const file = await readFile(join(dir, 'grupos.json'), 'utf8');
  assert.ok(!file.includes(B));
  assert.ok(!/\d{12,13}@s\.whatsapp\.net/.test(file));
});

test('privado e resumo', () => {
  const groups = new GroupSettings(undefined, { privateChats: 'false', newGroups: 'silenciado' });
  assert.equal(groups.answersIn(PRIVATE), false);
  assert.equal(groups.isDefault, false);
  groups.adopt([]);
  groups.update(A, { state: 'silenciado' });
  assert.equal(groups.summary(), '1 grupo(s) silenciado(s) · grupos novos: silenciados · privado: não');
  assert.ok(new GroupSettings(undefined).isDefault);
});

test('link de convite, número da lista e estado', () => {
  assert.equal(parseInviteCode('!entrar https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrSt12'), 'AbCdEfGhIjKlMnOpQrSt12');
  assert.equal(parseInviteCode('entra aqui: chat.whatsapp.com/invite/AbCdEfGhIjKlMnOpQrSt12 valeu'), 'AbCdEfGhIjKlMnOpQrSt12');
  assert.equal(parseInviteCode('!entrar AbCdEfGhIjKlMnOpQrSt12'), 'AbCdEfGhIjKlMnOpQrSt12');
  assert.equal(parseInviteCode('!entrar'), undefined);
  assert.equal(parseInviteCode('!entrar https://youtu.be/xyz'), undefined);
  assert.deepEqual(parseTarget('!silenciar 3'), { target: 3, rest: '' });
  assert.deepEqual(parseTarget('!auto 2 on'), { target: 2, rest: 'on' });
  assert.deepEqual(parseTarget('!pacote 1 Turma | Ana'), { target: 1, rest: 'Turma | Ana' });
  assert.deepEqual(parseTarget('!ativar todos'), { target: 'todos', rest: '' });
  assert.deepEqual(parseTarget('!soadm on'), { rest: 'on' });
  assert.deepEqual(parseTarget('!sair 0'), { rest: '0' }, 'a lista começa no 1');
  assert.equal(parseGroupState('silenciados'), 'silenciado');
  assert.equal(parseGroupState('Ativos'), 'ativo');
  assert.equal(parseGroupState('talvez'), undefined);
});

test('grupos: num grupo silenciado o bot cala para o dono também, a não ser que ele escolha ser atendido', () => {
  const GROUP = '120363000000000009@g.us';
  const settings = new GroupSettings(undefined);
  assert.equal(settings.ownerInSilenced, false, 'padrão: silenciado é calado para todos');
  assert.equal(settings.silencesOwner(GROUP, 'som'), false, 'grupo ativo: atende');
  settings.update(GROUP, { state: 'silenciado' });
  for (const command of ['som', 'figurinha', 'video', 'foto', 'imgSom', 'vidSom', 'roubar', 'ajuda']) assert.equal(settings.silencesOwner(GROUP, command), true, command);
  for (const command of ['ativar', 'painel', 'silenciar', 'grupos', 'dono', 'atualizar', 'erros']) assert.equal(settings.silencesOwner(GROUP, command), false, `${command} continua, para religar`);
  assert.equal(settings.silencesOwner('5562911112222@s.whatsapp.net', 'som'), false, 'o privado não é afetado');
  settings.ownerInSilenced = true;
  assert.equal(settings.silencesOwner(GROUP, 'som'), false, '"!grupos dono responde"');
  assert.equal(new GroupSettings(undefined, { ownerInSilenced: 'true' }).ownerInSilenced, true, 'vem do .env');
  assert.equal(parseOwnerInSilenced('responde'), true);
  assert.equal(parseOwnerInSilenced('Calado'), false);
  assert.equal(parseOwnerInSilenced('talvez'), undefined);
});

test('grupos: "!silenciar todos" do dono dentro de um grupo vale para todos (issue #15)', () => {
  const scope = (inGroup: boolean, owner: boolean, text: string) =>
    commandScope({ inGroup, owner, command: text.slice(1).split(' ')[0]!, target: parseTarget(text).target });
  assert.equal(scope(true, true, '!silenciar todos'), 'alvo', 'dono, de dentro de um grupo');
  assert.equal(scope(true, true, '!ativar todos'), 'alvo');
  assert.equal(scope(true, true, '!auto 3 on'), 'alvo');
  assert.equal(scope(false, true, '!silenciar todos'), 'alvo', 'dono, no privado');
  assert.equal(scope(true, true, '!silenciar'), 'aqui', 'sem alvo: o grupo onde foi mandado');
  assert.equal(scope(true, true, '!pacote 3 Irmãos'), 'aqui', '"3 Irmãos" é o nome do pacote');
  assert.equal(scope(true, false, '!silenciar todos'), 'so-dono', 'adm não mexe nos outros grupos');
  assert.equal(scope(true, false, '!silenciar 2'), 'aqui');
});

test('pausa por flood: dois estouros em 10 min pausam; o mesmo minuto conta uma vez só; !ativar tira', () => {
  const guard = new FloodGuard(10 * 60_000);
  const t0 = 1_000_000;
  assert.equal(guard.strike('g:x', t0), undefined, '1º estouro: só aviso');
  assert.equal(guard.strike('g:x', t0 + 5_000), undefined, 'mais mensagens no mesmo minuto não contam de novo');
  const until = guard.strike('g:x', t0 + 3 * 60_000);
  assert.equal(until, t0 + 3 * 60_000 + 10 * 60_000, '2º estouro: pausa de 10 min');
  assert.equal(guard.pausedUntil('g:x', t0 + 4 * 60_000), until);
  assert.equal(guard.pausedUntil('g:x', until! + 1), undefined, 'acaba sozinha');
  // Estouros longe um do outro não somam.
  assert.equal(guard.strike('p:y', t0), undefined);
  assert.equal(guard.strike('p:y', t0 + 11 * 60_000), undefined);
  // Tirar antes da hora.
  guard.strike('g:z', t0);
  guard.strike('g:z', t0 + 2 * 60_000);
  assert.ok(guard.pausedUntil('g:z', t0 + 2 * 60_000 + 1));
  assert.equal(guard.release('g:z'), true);
  assert.equal(guard.pausedUntil('g:z', t0 + 2 * 60_000 + 2), undefined);
  // FLOOD_PAUSE_MINUTES=0: nunca pausa.
  const off = new FloodGuard(0);
  off.strike('a', t0);
  assert.equal(off.strike('a', t0 + 2 * 60_000), undefined);
});

test('auto-figurinha: foto, GIF e vídeo curto da própria mensagem; nunca visualização única nem citada', () => {
  const msg = (message: WAMessage['message']): WAMessage => ({ key: { remoteJid: A, id: 'X', participant: '1@lid' }, message });
  assert.equal(autoStickerMedia(msg({ imageMessage: { mimetype: 'image/jpeg', fileLength: 1000 } }))?.kind, 'image');
  assert.equal(autoStickerMedia(msg({ videoMessage: { seconds: 5, gifPlayback: true } }))?.gif, true);
  assert.equal(autoStickerMedia(msg({ videoMessage: { seconds: AUTO_MAX_VIDEO_SECONDS + 1 } })), undefined, 'vídeo longo');
  assert.equal(autoStickerMedia(msg({ imageMessage: { viewOnce: true } })), undefined, 'visualização única');
  assert.equal(autoStickerMedia(msg({ viewOnceMessageV2: { message: { imageMessage: {} } } })), undefined, 'visualização única (envelope)');
  assert.equal(autoStickerMedia(msg({ stickerMessage: {} })), undefined, 'figurinha não vira figurinha');
  assert.equal(autoStickerMedia(msg({ documentMessage: { mimetype: 'image/png' } })), undefined, 'documento não');
  assert.equal(autoStickerMedia(msg({
    extendedTextMessage: { text: 'olha', contextInfo: { stanzaId: 'Y', quotedMessage: { imageMessage: {} } } },
  })), undefined, 'foto citada numa resposta não');
});

test('comandos de grupos e ajuda de cada um', () => {
  assert.equal(parseCommand('!entrar https://chat.whatsapp.com/abc'), 'entrar');
  assert.equal(parseCommand('!sair 3 sim'), 'sair');
  assert.equal(parseCommand('!grupos'), 'grupos');
  assert.equal(parseCommand('!painel'), 'painel');
  assert.equal(parseCommand('!bloquear'), 'silenciar');
  assert.equal(parseCommand('!liberar'), 'ativar');
  assert.equal(parseCommand('!soadm on'), 'soadm');
  assert.equal(parseCommand('!autofig on'), 'auto');
  assert.equal(parseCommand('!pacote Turma | Ana'), 'pacote');
  assert.equal(parseCommand('!s'), 'figurinha', 'o !s continua sendo figurinha');
  assert.equal(parseOnOff('OFF'), false);
  assert.equal(parseOnOff('ligar'), true);
  assert.equal(parseOnOff('talvez'), undefined);
  assert.equal(parseUpdateAction('!atualizar off'), 'desligar');
  assert.equal(parseUpdateAction('!atualizar x'), undefined);
  assert.ok(ADMIN_HELP_TEXT.includes('!entrar') && ADMIN_HELP_TEXT.includes('!grupos'));
  assert.ok(GROUP_ADMIN_HELP_TEXT.includes('!soadm') && GROUP_ADMIN_HELP_TEXT.includes('!auto'));
  assert.ok(!HELP_TEXT.includes('!entrar') && !HELP_TEXT.includes('!soadm'), 'quem não é adm não vê');
});

test('menu curto: cada um vê o que pode usar; tópicos trazem os detalhes', () => {
  const user = helpText('!ajuda', { owner: false, groupAdmin: false });
  const admin = helpText('!menu', { owner: false, groupAdmin: true });
  const owner = helpText('!ajuda', { owner: true, groupAdmin: false });
  assert.ok(user.split('\n').length <= 12, `menu curto (${user.split('\n').length} linhas)`);
  assert.ok(!user.includes('!painel') && !user.includes('!dono'));
  assert.ok(!user.includes('!img+som'), '!img+som e !vid+som ficam em !ajuda link, não no menu curto');
  assert.ok(admin.includes('!painel') && !admin.includes('!dono'));
  assert.ok(owner.includes('!painel') && owner.includes('!dono'));
  assert.ok(helpText('!ajuda trecho', { owner: false, groupAdmin: false }).includes('0:42-1:05'));
  assert.ok(helpText('!ajuda inteiro', { owner: false, groupAdmin: false }).includes('inteiro'));
  assert.ok(helpText('!ajuda link', { owner: false, groupAdmin: false }).includes('TikTok'));
  assert.ok(helpText('!ajuda link', { owner: false, groupAdmin: false }).includes('`!vid+som` usa 10 s'));
  assert.ok(helpText('!ajuda imgsom', { owner: false, groupAdmin: false }).includes('!vid+som'));
  assert.ok(helpText('!ajuda imgsom', { owner: false, groupAdmin: false }).includes('vídeo usa 10 s'));
  assert.ok(helpText('!ajuda renomear', { owner: false, groupAdmin: false }).includes('!roubar'));
  assert.equal(helpText('!ajuda dono', { owner: false, groupAdmin: false }), user, 'comandos do dono só para o dono');
  assert.ok(helpText('!ajuda dono', { owner: true, groupAdmin: false }).includes('!entrar'));
  assert.equal(helpText('!ajuda xyz', { owner: false, groupAdmin: false }), user, 'tópico que não existe: o menu');
});

test('quis dizer: só para comandos quase certos, nunca para comandos de outros bots', () => {
  assert.equal(suggestCommand('!fgi'), '!fig');
  assert.equal(suggestCommand('!somm 0:42'), '!som');
  assert.equal(suggestCommand('!painle'), '!painel');
  assert.equal(suggestCommand('!fig'), undefined, 'comando certo');
  assert.equal(suggestCommand('!sticker'), undefined);
  assert.equal(suggestCommand('!play musica'), undefined, 'comando de outro bot');
  assert.equal(suggestCommand('!s'), undefined);
  assert.equal(suggestCommand('oi !fgi'), undefined, 'só no começo da mensagem');
});

test('janela do bot: a criptografia do WhatsApp não despeja dados de sessão na tela', async () => {
  const { quietSignalLogs } = await import('../src/terminal.js');
  const printed: unknown[][] = [];
  const original = console.info;
  console.info = (...args: unknown[]) => { printed.push(args); };
  try {
    quietSignalLogs(false);
    console.info('Closing session:', { privKey: 'segredo' });
    console.info('Opening session:', { privKey: 'segredo' });
    console.info('mensagem normal');
  } finally { console.info = original; }
  assert.deepEqual(printed, [['mensagem normal']]);
});

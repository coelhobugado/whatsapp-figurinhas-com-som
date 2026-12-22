import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { CatchUp } from '../src/catch-up.js';

const times = { noticeAfterMs: 40, quietMs: 30, fallbackMs: 150 };

function track() {
  const events: string[] = [];
  const catchUp = new CatchUp({ slow: () => events.push('slow'), done: (n, noticed) => events.push(`done ${n} ${noticed}`) }, times);
  return { events, catchUp };
}

test('muitas mensagens atrasadas: avisa que está pondo em dia e depois quantas eram', async () => {
  const { events, catchUp } = track();
  catchUp.start();
  for (let i = 0; i < 8; i++) { catchUp.arrived(); await wait(10); }
  catchUp.serverFinished();
  for (let i = 0; i < 4; i++) { catchUp.arrived(); await wait(10); } // o Baileys ainda decifra depois do aviso
  await wait(60);
  assert.deepEqual(events, ['slow', 'done 12 true']);
});

test('poucas mensagens atrasadas: termina calado, sem aviso de demora', async () => {
  const { events, catchUp } = track();
  catchUp.start();
  catchUp.arrived();
  catchUp.serverFinished();
  await wait(80);
  assert.deepEqual(events, ['done 1 false']);
});

test('nada chegou: não avisa demora mesmo esperando', async () => {
  const { events, catchUp } = track();
  catchUp.start();
  await wait(100);
  assert.deepEqual(events, []);
  catchUp.serverFinished();
  await wait(50);
  assert.deepEqual(events, ['done 0 false']);
});

test('sem o aviso do WhatsApp, termina quando as mensagens param por um tempo', async () => {
  const { events, catchUp } = track();
  catchUp.start();
  catchUp.arrived();
  await wait(60);
  assert.deepEqual(events, ['slow']);
  await wait(130);
  assert.deepEqual(events, ['slow', 'done 1 true']);
});

test('conexão caiu no meio: esquece sem avisar', async () => {
  const { events, catchUp } = track();
  catchUp.start();
  catchUp.arrived();
  catchUp.stop();
  catchUp.serverFinished();
  catchUp.arrived();
  await wait(200);
  assert.deepEqual(events, []);
});

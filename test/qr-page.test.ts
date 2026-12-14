import assert from 'node:assert/strict';
import { test } from 'node:test';
import { qrPasswordValid } from '../src/qr-page.js';

test('QR na rede exige a senha da entrada', () => {
  const auth = `Basic ${Buffer.from('usuario:senha-certa').toString('base64')}`;
  assert.equal(qrPasswordValid(auth, 'senha-certa'), true);
  assert.equal(qrPasswordValid(auth, 'senha-errada'), false);
  assert.equal(qrPasswordValid(undefined, 'senha-certa'), false);
});

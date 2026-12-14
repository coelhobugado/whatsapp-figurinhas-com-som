import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test('inicializador do Termux carrega .env e abre o bot sem flags do Node', async () => {
  const dir = await mkdtemp(join(root, '.teste-launcher-termux-'));
  try {
    await mkdir(join(dir, 'scripts'));
    await mkdir(join(dir, 'src'));
    await copyFile(join(root, 'scripts', 'iniciar-bot.mjs'), join(dir, 'scripts', 'iniciar-bot.mjs'));
    await copyFile(join(root, 'scripts', 'bot-termux.mjs'), join(dir, 'scripts', 'bot-termux.mjs'));
    await writeFile(join(dir, '.env'), 'TESTE_LAUNCHER_TERMUX=valor-do-env\n');
    await writeFile(join(dir, 'src', 'bot.ts'), `import { writeFileSync } from 'node:fs';
writeFileSync(process.env.TESTE_LAUNCHER_SAIDA!, JSON.stringify({
  value: process.env.TESTE_LAUNCHER_TERMUX, launcher: process.env.BOT_LAUNCHER,
}));
`);
    const marker = join(dir, 'resultado.json');
    const result = await new Promise<{ code: number | null; stderr: string }>((resolve, reject) => {
      const child = spawn(process.execPath, [join(dir, 'scripts', 'iniciar-bot.mjs')], {
        cwd: dir, env: { ...process.env, TERMUX_VERSION: 'teste', TESTE_LAUNCHER_SAIDA: marker },
        stdio: ['ignore', 'ignore', 'pipe'],
      });
      let stderr = '';
      child.stderr.setEncoding('utf8');
      child.stderr.on('data', chunk => { stderr += String(chunk); });
      child.on('error', reject);
      child.on('exit', code => resolve({ code, stderr }));
    });
    assert.equal(result.code, 0, result.stderr);
    assert.deepEqual(JSON.parse(await readFile(marker, 'utf8')), { value: 'valor-do-env', launcher: '1' });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

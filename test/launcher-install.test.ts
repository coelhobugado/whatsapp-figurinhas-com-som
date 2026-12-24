import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test('atualização: se o npm ci falhar, o inicializador tenta de novo antes de abrir o bot', async () => {
  const dir = await mkdtemp(join(root, '.teste-launcher-instalar-'));
  try {
    await mkdir(join(dir, 'scripts'));
    await mkdir(join(dir, 'src'));
    await copyFile(join(root, 'scripts', 'iniciar-bot.mjs'), join(dir, 'scripts', 'iniciar-bot.mjs'));
    const log = join(dir, 'passos.txt');
    // npm de mentira: falha na primeira vez e funciona na segunda.
    await writeFile(join(dir, 'npm-cli.cjs'), `const fs = require('node:fs');
const log = ${JSON.stringify(log)};
const first = !fs.existsSync(log);
fs.appendFileSync(log, first ? 'falhou ' : 'instalou ');
process.exit(first ? 1 : 0);`);
    await writeFile(join(dir, 'src', 'bot.ts'), `import { appendFileSync } from 'node:fs';\nappendFileSync(${JSON.stringify(log)}, 'abriu');\n`);
    const { TERMUX_VERSION: _termux, ...env } = process.env;
    const code = await new Promise<number | null>((resolve, reject) => {
      const child = spawn(process.execPath, [join(dir, 'scripts', 'iniciar-bot.mjs'), '--instalar'],
        { cwd: dir, env: { ...env, npm_execpath: join(dir, 'npm-cli.cjs') }, stdio: 'ignore' });
      child.on('error', reject);
      child.on('exit', resolve);
    });
    assert.equal(code, 0);
    assert.equal(await readFile(log, 'utf8'), 'falhou instalou abriu');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

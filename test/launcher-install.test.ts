import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { delimiter, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ANDROID = process.platform === 'android';

for (const termux of [false, true]) {
  // No Termux o inicializador chama o "npm" do PATH; no Windows não dá para pôr um de mentira nesse caminho.
  const skip = termux ? process.platform === 'win32' : ANDROID;
  test(`atualização: se o npm ci falhar, o inicializador tenta de novo antes de abrir o bot${termux ? ' (Termux)' : ''}`, { skip }, async () => {
    const dir = await mkdtemp(join(root, '.teste-launcher-instalar-'));
    try {
      await mkdir(join(dir, 'scripts'));
      await mkdir(join(dir, 'src'));
      await mkdir(join(dir, 'bin'));
      for (const file of ['iniciar-bot.mjs', 'bot-termux.mjs']) await copyFile(join(root, 'scripts', file), join(dir, 'scripts', file));
      // Se um dia o npm verdadeiro rodar aqui, ele para nesta pasta em vez de subir e trocar o node_modules do projeto.
      await writeFile(join(dir, 'package.json'), '{"name":"teste","private":true}');
      const log = join(dir, 'passos.txt');
      // npm de mentira: falha na primeira vez e funciona na segunda.
      const fakeNpm = join(dir, 'npm-cli.cjs');
      await writeFile(fakeNpm, `const fs = require('node:fs');
const log = ${JSON.stringify(log)};
const first = !fs.existsSync(log);
fs.appendFileSync(log, first ? 'falhou ' : 'instalou ');
process.exit(first ? 1 : 0);`);
      const shell = ANDROID ? `${process.env.PREFIX ?? '/data/data/com.termux/files/usr'}/bin/sh` : '/bin/sh';
      await writeFile(join(dir, 'bin', 'npm'), `#!${shell}\nexec node "${fakeNpm}"\n`);
      await chmod(join(dir, 'bin', 'npm'), 0o755);
      await writeFile(join(dir, 'src', 'bot.ts'), `import { appendFileSync } from 'node:fs';\nappendFileSync(${JSON.stringify(log)}, 'abriu');\n`);

      const env: NodeJS.ProcessEnv = { ...process.env, npm_execpath: fakeNpm };
      delete env.TERMUX_VERSION;
      if (termux) {
        env.TERMUX_VERSION = 'teste';
        env.PATH = `${join(dir, 'bin')}${delimiter}${process.env.PATH ?? ''}`;
      }
      const result = await new Promise<{ code: number | null; stderr: string }>((resolve, reject) => {
        const child = spawn(process.execPath, [join(dir, 'scripts', 'iniciar-bot.mjs'), '--instalar'],
          { cwd: dir, env, stdio: ['ignore', 'ignore', 'pipe'] });
        let stderr = '';
        child.stderr.setEncoding('utf8');
        child.stderr.on('data', chunk => { stderr += String(chunk); });
        child.on('error', reject);
        child.on('exit', code => resolve({ code, stderr }));
      });
      assert.equal(result.code, 0, result.stderr);
      assert.equal(await readFile(log, 'utf8'), 'falhou instalou abriu');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
}

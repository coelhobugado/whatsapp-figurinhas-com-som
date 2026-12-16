/**
 * Atualização automática do bot.
 *
 * O bot só se atualiza para VERSÕES PUBLICADAS (tags "v1.2.3" / releases do GitHub), nunca para um
 * commit qualquer do ramo principal. Assim um commit com defeito não chega sozinho a quem usa o bot.
 *
 * - Instalado com `git clone`: `git fetch --tags` e `git merge --ff-only` até a tag de versão mais nova
 *   do ramo que a pessoa acompanha. Se ela mudou arquivos do projeto, nada é feito.
 * - Instalado pelo ZIP: pergunta ao GitHub qual é a release mais nova, baixa o pacote .tar.gz anexado
 *   a ela (o GitHub conta esses downloads: é o número de bots que se atualizaram) e copia por cima.
 *   A versão instalada fica anotada em `.versao`.
 *
 * Nos dois casos `.env`, `sessao/`, `saida/` e `node_modules/` nunca são tocados. Quem reabre o bot
 * (e roda `npm ci` quando as dependências mudaram) é o inicializador `scripts/iniciar-bot.mjs`.
 */
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const UPDATE_INTERVAL_MS = 6 * 60 * 60_000;
/** Códigos de saída que pedem ao inicializador para reabrir o bot (76 = rodar `npm ci` antes). */
export const EXIT_RESTART = 75;
export const EXIT_RESTART_INSTALL = 76;
/** Saída por queda (exceção não tratada): o inicializador reabre o bot depois de alguns segundos. */
export const EXIT_CRASH = 70;
/** Arquivo com a versão instalada (tag da release), nas instalações feitas pelo ZIP. */
export const VERSION_FILE = '.versao';
/** Tags que contam como versão publicada: v1.2.3 (e v1.2.3-beta.1). */
const VERSION_TAG = /^v\d+\.\d+\.\d+(?:[-+][\w.]+)?$/;
const MAX_DOWNLOAD_BYTES = 50 * 1024 * 1024;
/** Nunca copiados por cima, mesmo que apareçam no pacote baixado. */
const PROTECTED = new Set(['.env', 'sessao', 'dados', 'saida', 'node_modules', '.git', VERSION_FILE]);
/** No Windows 10/11 o tar.exe vem junto com o sistema. */
const TAR = process.platform === 'win32' ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';

export type UpdatePlan = {
  kind: 'git' | 'zip';
  current: string;
  latest: string;
  /** Quantos commits novos (só no git). */
  changes?: number;
  /** Aplica a atualização. `dependencies` = o package-lock.json mudou (precisa de `npm ci`). */
  apply(): Promise<{ dependencies: boolean }>;
};

export type UpdateCheck =
  | { status: 'current'; version: string }
  | { status: 'skipped'; reason: string }
  | { status: 'available'; plan: UpdatePlan };

export class UpdateError extends Error {}

function run(file: string, args: string[], cwd: string, timeoutMs = 120_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { cwd, timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) reject(new UpdateError(`${file} ${args[0]}: ${(stderr || error.message).toString().trim()}`));
      else resolve(stdout.toString().trim());
    });
  });
}

/** Commit vira os 7 primeiros caracteres; tag de versão ("v1.2.3") fica como está. */
const short = (version: string) => /^[0-9a-f]{8,40}$/.test(version) ? version.slice(0, 7) : version;

const DESCRIBE = ['describe', '--tags', '--always', '--abbrev=7', '--match', 'v[0-9]*', 'HEAD'];

/** Versão instalada, para mostrar na abertura: a tag ("v1.2.3", ou "v1.2.3-2-gabc1234" depois dela) ou o commit curto. */
export function installedVersion(root = ROOT): string {
  try {
    if (existsSync(join(root, '.git')))
      return execFileSync('git', DESCRIBE, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }).toString().trim();
  } catch { /* sem git: tenta o .versao */ }
  try { return short(readFileSync(join(root, VERSION_FILE), 'utf8').trim()) || 'desconhecida'; } catch { return 'desconhecida'; }
}

/** Confere se há versão nova, sem mudar nada. A mudança só acontece em `plan.apply()`. */
export async function checkForUpdate(root = ROOT): Promise<UpdateCheck> {
  return existsSync(join(root, '.git')) ? checkGit(root) : checkZip(root);
}

// ---------------------------------------------------------------- git

async function checkGit(root: string): Promise<UpdateCheck> {
  const git = (...args: string[]) => run('git', args, root);
  try { await git('--version'); }
  catch { return { status: 'skipped', reason: 'o bot foi baixado com o git, mas o git não está instalado neste computador' }; }
  const upstream = await git('rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}').catch(() => '');
  if (!upstream) return { status: 'skipped', reason: 'o ramo do git em uso não acompanha nenhum ramo do GitHub' };
  await git('fetch', '--quiet', '--tags');
  const head = await git('rev-parse', 'HEAD');
  // Versão mais nova publicada no ramo acompanhado. Commits depois dela ainda não são uma versão.
  // Tag com hífen (v1.2.0-beta.1) é pré-lançamento: os bots não se atualizam para ela (como no pacote do GitHub).
  const tag = await git('describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*', '--exclude', 'v*-*', '@{u}').catch(() => '');
  if (!VERSION_TAG.test(tag)) return { status: 'skipped', reason: 'o projeto ainda não publicou nenhuma versão (tag "v1.2.3")' };
  const remote = await git('rev-parse', `${tag}^{commit}`);
  const behind = Number(await git('rev-list', '--count', `HEAD..${remote}`));
  if (!behind) return { status: 'current', version: await git(...DESCRIBE) };
  if (await git('status', '--porcelain', '--untracked-files=no'))
    return { status: 'skipped', reason: 'há arquivos do bot modificados neste computador (o git não sobrescreve mudanças suas)' };
  const ahead = Number(await git('rev-list', '--count', '@{u}..HEAD'));
  if (ahead) return { status: 'skipped', reason: 'este computador tem commits que não estão no GitHub (atualize com "git pull")' };
  return {
    status: 'available',
    plan: {
      kind: 'git', current: short(head), latest: tag, changes: behind,
      async apply() {
        await git('merge', '--ff-only', '--quiet', remote);
        const changed = (await git('diff', '--name-only', head, remote)).split(/\r?\n/);
        return { dependencies: changed.includes('package-lock.json') };
      },
    },
  };
}

// ---------------------------------------------------------------- ZIP (sem git)

/** "git+https://github.com/dono/repo.git" (ou o formato SSH) → "dono/repo". */
export function githubRepo(url: string | undefined): string | undefined {
  const match = /github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(url ?? '');
  return match ? `${match[1]}/${match[2]}` : undefined;
}

async function fetchChecked(url: string, accept: string): Promise<Response> {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'whatsapp-figurinhas-com-som-updater', Accept: accept },
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw new UpdateError(`GitHub respondeu ${response.status} para ${new URL(url).pathname}`);
  return response;
}

type Release = { tag_name?: string; assets?: { name?: string; browser_download_url?: string }[] };

/**
 * Endereço do pacote de uma release: o .tar.gz anexado a ela (downloads contados pelo GitHub) ou,
 * se a release não tiver anexo, o pacote do código-fonte da tag.
 */
export function releasePackageUrl(repo: string, release: Release): string | undefined {
  const tag = release.tag_name ?? '';
  if (!VERSION_TAG.test(tag)) return undefined;
  const prefix = `https://github.com/${repo}/releases/download/`;
  const asset = release.assets?.find(a => a.name?.endsWith('.tar.gz') && a.browser_download_url?.startsWith(prefix));
  return asset?.browser_download_url ?? `https://codeload.github.com/${repo}/tar.gz/refs/tags/${tag}`;
}

async function checkZip(root: string): Promise<UpdateCheck> {
  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')) as { repository?: { url?: string } | string };
  const repo = githubRepo(typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url);
  if (!repo) return { status: 'skipped', reason: 'não achei o endereço do projeto no GitHub (package.json › repository)' };
  // "latest" é a release publicada mais nova: rascunhos e pré-lançamentos ficam de fora.
  const response = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: { 'User-Agent': 'whatsapp-figurinhas-com-som-updater', Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(120_000),
  });
  if (response.status === 404) return { status: 'skipped', reason: 'o projeto ainda não publicou nenhuma versão no GitHub' };
  if (!response.ok) throw new UpdateError(`GitHub respondeu ${response.status} para as versões publicadas`);
  const release = await response.json() as Release;
  const latest = release.tag_name ?? '';
  const url = releasePackageUrl(repo, release);
  if (!url) throw new UpdateError('O GitHub devolveu uma versão em formato inesperado.');
  const current = (await readFile(join(root, VERSION_FILE), 'utf8').catch(() => '')).trim();
  if (current === latest) return { status: 'current', version: latest };
  return {
    status: 'available',
    plan: {
      kind: 'zip', current: current ? short(current) : 'desconhecida', latest,
      async apply() {
        const dir = await mkdtemp(join(tmpdir(), 'bot-atualizacao-'));
        try {
          const download = await fetchChecked(url, 'application/octet-stream');
          const data = Buffer.from(await download.arrayBuffer());
          if (data.length > MAX_DOWNLOAD_BYTES) throw new UpdateError('O pacote da versão nova veio grande demais.');
          const archive = join(dir, 'versao.tar.gz');
          await writeFile(archive, data);
          return await installTarball(root, archive, latest);
        } finally {
          await rm(dir, { recursive: true, force: true });
        }
      },
    },
  };
}

async function fileHash(path: string): Promise<string> {
  return createHash('sha256').update(await readFile(path).catch(() => Buffer.alloc(0))).digest('hex');
}

/**
 * Extrai o pacote .tar.gz do GitHub (uma pasta "repo-<commit>/" com o projeto) e copia por cima de `root`,
 * pulando `.env`, `sessao/`, `saida/`, `node_modules/` e `.git/`. Grava a versão em `.versao`.
 */
export async function installTarball(root: string, archive: string, version: string): Promise<{ dependencies: boolean }> {
  const out = await mkdtemp(join(tmpdir(), 'bot-pacote-'));
  try {
    // Caminho relativo: o tar do GNU (Git Bash, MSYS) entende "C:\..." como um computador remoto.
    await run(TAR, ['-xzf', relative(out, archive)], out);
    const entries = await readdir(out, { withFileTypes: true });
    const top = entries.length === 1 && entries[0]!.isDirectory() ? join(out, entries[0]!.name) : undefined;
    if (!top || !existsSync(join(top, 'package.json'))) throw new UpdateError('O pacote baixado não parece ser o projeto do bot.');
    const before = await fileHash(join(root, 'package-lock.json'));
    await cp(top, root, {
      recursive: true, force: true,
      filter: source => {
        const path = relative(top, source);
        return !path || !PROTECTED.has(path.split(sep)[0]!);
      },
    });
    const after = await fileHash(join(root, 'package-lock.json'));
    await writeFile(join(root, VERSION_FILE), `${version}\n`);
    return { dependencies: before !== after };
  } finally {
    await rm(out, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------- preferência no .env

/** Troca (ou acrescenta) `CHAVE=valor` no conteúdo de um .env, mantendo o resto e as quebras de linha. */
export function setEnvValue(content: string, key: string, value: string): string {
  const newline = content.includes('\r\n') ? '\r\n' : '\n';
  const line = new RegExp(`^${key}=.*$`, 'm');
  if (line.test(content)) return content.replace(line, `${key}=${value}`);
  const base = content && !content.endsWith('\n') ? content + newline : content;
  return `${base}${key}=${value}${newline}`;
}

/** Grava a preferência no .env do projeto, para valer também depois de reiniciar. */
export async function saveEnvSetting(key: string, value: string, root = ROOT): Promise<void> {
  const path = join(root, '.env');
  const content = await readFile(path, 'utf8').catch(() => '');
  await writeFile(path, setEnvValue(content, key, value));
}

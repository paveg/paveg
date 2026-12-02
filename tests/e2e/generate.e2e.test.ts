// Headless e2e: run the real `scripts/generate.ts` CLI as a child process against the
// digital twin, and assert what a user can observe (exit code, stderr, files on disk).
// The one exception is where the token is sent, which only the twin's request log can show.
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startTwin } from '../twins/twin.ts';
import type { Twin, TwinSeed } from '../twins/twin.ts';

const GENERATE = fileURLToPath(new URL('../../scripts/generate.ts', import.meta.url));
const TOKEN = 'ghs_twin_token';

const PACKAGES = [
  { name: 'hono-dpop', description: 'DPoP proof-of-possession' },
  { name: 'hono-idempotency', description: 'Idempotency-Key middleware' },
];

const flat = (value: number) => Array.from({ length: 30 }, () => value);

const SEED: TwinSeed = {
  tokens: [TOKEN],
  npm: { 'hono-dpop': flat(10), 'hono-idempotency': 'hono-idempotency' },
  github: {
    'paveg/hono-dpop': { stars: 41 },
    'paveg/hono-idempotency': { stars: 7, language: 'TypeScript' },
  },
};

const twins: Twin[] = [];
afterEach(async () => {
  await Promise.all(twins.splice(0).map((twin) => twin.close()));
});

const twinWith = async (seed: TwinSeed = SEED) => {
  const twin = await startTwin(seed);
  twins.push(twin);
  return twin;
};

const createRoot = async (packages = PACKAGES) => {
  const rootDir = await mkdtemp(join(tmpdir(), 'oss-cards-e2e-'));
  await mkdir(join(rootDir, 'config'));
  await writeFile(join(rootDir, 'config', 'packages.json'), JSON.stringify(packages));
  return rootDir;
};

// code is null when the process was killed by a signal, so it never passes for an exit code.
type RunResult = {
  code: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
};

// The environment is built from scratch so a real GITHUB_TOKEN never leaks into a test run
// and the CLI can only reach the twin.
const runGenerate = (rootDir: string, twin: Twin, token: string | null = TOKEN) =>
  new Promise<RunResult>((resolve) => {
    const env: Record<string, string> = {
      PATH: process.env.PATH ?? '',
      NPM_API_BASE_URL: twin.baseUrls.npm,
      GITHUB_API_BASE_URL: twin.baseUrls.github,
    };
    if (token !== null) env.GITHUB_TOKEN = token;
    execFile(process.execPath, [GENERATE], { cwd: rootDir, env }, (error, stdout, stderr) => {
      const code = error ? (typeof error.code === 'number' ? error.code : null) : 0;
      resolve({ code, signal: error?.signal ?? null, stdout, stderr });
    });
  });

const readCard = (rootDir: string, file: string) =>
  readFile(join(rootDir, 'assets', 'oss', file), 'utf8');

const cardTitle = async (rootDir: string, name: string) =>
  /<title id="title">([^<]*)<\/title>/.exec(await readCard(rootDir, `${name}-light.svg`))?.[1];

const listCards = async (rootDir: string) =>
  (await readdir(join(rootDir, 'assets', 'oss'))).toSorted();

test('writes a light and dark card per package from live API state', async () => {
  const twin = await twinWith();
  const rootDir = await createRoot();

  const result = await runGenerate(rootDir, twin);

  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(await listCards(rootDir), [
    'hono-dpop-dark.svg',
    'hono-dpop-light.svg',
    'hono-idempotency-dark.svg',
    'hono-idempotency-light.svg',
  ]);
  assert.match(
    (await cardTitle(rootDir, 'hono-dpop')) ?? '',
    /41 GitHub stars, 300 npm downloads in the last 30 days, TypeScript, MIT license/,
  );
});

test('sends the GitHub token to GitHub only', async () => {
  const twin = await twinWith();
  const rootDir = await createRoot();

  assert.equal((await runGenerate(rootDir, twin)).code, 0);

  const github = twin.requests.filter((request) => request.service === 'github');
  const npm = twin.requests.filter((request) => request.service === 'npm');
  assert.equal(github.length, PACKAGES.length);
  assert.ok(github.every((request) => request.authorization === `Bearer ${TOKEN}`));
  assert.ok(npm.every((request) => request.authorization === undefined));
});

test('a star given between runs shows up on the next run', async () => {
  const twin = await twinWith();
  const rootDir = await createRoot();
  assert.equal((await runGenerate(rootDir, twin)).code, 0);
  assert.match((await cardTitle(rootDir, 'hono-idempotency')) ?? '', /^[^.]*\. 7 GitHub stars/);

  // Starring twice with the same account counts once, as on GitHub.
  for (let i = 0; i < 2; i += 1) {
    const response = await fetch(`${twin.baseUrls.github}/user/starred/paveg/hono-idempotency`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${TOKEN}` },
    });
    assert.equal(response.status, 204);
  }

  assert.equal((await runGenerate(rootDir, twin)).code, 0);
  assert.match((await cardTitle(rootDir, 'hono-idempotency')) ?? '', /^[^.]*\. 8 GitHub stars/);
});

test('output is byte-identical whatever order the APIs answer in', async () => {
  const fastTwin = await twinWith();
  const fastRoot = await createRoot();
  assert.equal((await runGenerate(fastRoot, fastTwin)).code, 0);

  const slowTwin = await twinWith();
  slowTwin.injectFault({ service: 'npm', path: /hono-dpop$/, delayMs: 150 });
  slowTwin.injectFault({ service: 'github', path: /hono-idempotency$/, delayMs: 100 });
  const slowRoot = await createRoot();
  assert.equal((await runGenerate(slowRoot, slowTwin)).code, 0);

  for (const file of await listCards(fastRoot)) {
    assert.equal(await readCard(slowRoot, file), await readCard(fastRoot, file), file);
  }
});

test('an npm outage fails the run and keeps the previous cards', async () => {
  const twin = await twinWith();
  twin.injectFault({ service: 'npm', path: /hono-idempotency$/, status: 503 });
  const rootDir = await createRoot();
  await mkdir(join(rootDir, 'assets', 'oss'), { recursive: true });
  await writeFile(join(rootDir, 'assets', 'oss', 'hono-dpop-light.svg'), 'previous');

  const result = await runGenerate(rootDir, twin);

  assert.equal(result.code, 1);
  assert.match(result.stderr, /npm downloads for hono-idempotency: HTTP 503/);
  assert.deepEqual(await listCards(rootDir), ['hono-dpop-light.svg']);
  assert.equal(await readCard(rootDir, 'hono-dpop-light.svg'), 'previous');
});

test('a revoked GitHub token fails the run with the repository named', async () => {
  const twin = await twinWith();
  const rootDir = await createRoot();

  const result = await runGenerate(rootDir, twin, 'ghs_revoked');

  assert.equal(result.code, 1);
  assert.match(result.stderr, /GitHub repo paveg\/hono-(dpop|idempotency): HTTP 401/);
});

test('without a token the run fails once GitHub rate-limits it', async () => {
  const twin = await twinWith({ ...SEED, unauthenticatedLimit: 1 });
  const rootDir = await createRoot();

  const result = await runGenerate(rootDir, twin, null);

  assert.equal(result.code, 1);
  assert.match(result.stderr, /HTTP 403/);
});

test('a package missing from npm fails the run with its name', async () => {
  // The repo exists on GitHub, so only npm can produce the 404.
  const twin = await twinWith({
    ...SEED,
    github: { ...SEED.github, 'paveg/hono-unpublished': { stars: 0 } },
  });
  const rootDir = await createRoot([
    ...PACKAGES,
    { name: 'hono-unpublished', description: 'not on npm yet' },
  ]);

  const result = await runGenerate(rootDir, twin);

  assert.equal(result.code, 1);
  assert.match(result.stderr, /npm downloads for hono-unpublished: HTTP 404/);
});

test('a repo without a detected language or a recognised license still renders', async () => {
  const twin = await twinWith({
    ...SEED,
    github: {
      ...SEED.github,
      'paveg/hono-dpop': {
        stars: 1,
        language: null,
        license: { key: 'other', name: 'Other', spdx_id: 'NOASSERTION' },
      },
    },
  });
  const rootDir = await createRoot();

  assert.equal((await runGenerate(rootDir, twin)).code, 0);

  const title = (await cardTitle(rootDir, 'hono-dpop')) ?? '';
  assert.match(title, /1 GitHub star, 300 npm downloads in the last 30 days$/);
  assert.doesNotMatch(await readCard(rootDir, 'hono-dpop-light.svg'), /NOASSERTION/);
});

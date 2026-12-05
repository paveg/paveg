import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  loadPackages,
  fetchDownloads,
  fetchRepoMeta,
  resolveApiBaseUrls,
  DEFAULT_API_BASE_URLS,
} from '../scripts/lib/fetch-data.ts';
import type { FetchImpl } from '../scripts/lib/fetch-data.ts';

type Call = { url: string; init: RequestInit | undefined };

function fakeFetch(body: unknown, status = 200): { impl: FetchImpl; calls: Call[] } {
  const calls: Call[] = [];
  const impl: FetchImpl = async (input, init) => {
    calls.push({ url: String(input), init });
    return new Response(JSON.stringify(body), { status });
  };
  return { impl, calls };
}

const htmlFetch: FetchImpl = async () => new Response('<!doctype html>');

test('loadPackages rejects non-array input', () => {
  assert.throws(() => loadPackages({ name: 'x', description: 'y' }), /array/);
});

test('loadPackages rejects an empty name', () => {
  assert.throws(() => loadPackages([{ name: '', description: 'ok' }]), /name/);
});

test('loadPackages rejects a description of 49 characters or more', () => {
  assert.throws(() => loadPackages([{ name: 'pkg', description: 'x'.repeat(49) }]), /description/);
  assert.equal(loadPackages([{ name: 'pkg', description: 'x'.repeat(48) }]).length, 1);
});

test('loadPackages reads config/packages.json', async () => {
  const json: unknown = JSON.parse(
    await readFile(new URL('../config/packages.json', import.meta.url), 'utf8'),
  );
  const packages = loadPackages(json);
  assert.equal(packages.length, 6);
  assert.equal(packages[0]?.name, 'hono-problem-details');
  assert.equal(packages[4]?.name, 'hono-dpop');
  assert.equal(packages[5]?.name, 'blueprism');
});

test('fetchDownloads requests the npm range API for the last month', async () => {
  const { impl, calls } = fakeFetch({ downloads: [{ day: '2026-01-01', downloads: 1 }] });
  await fetchDownloads('hono-dpop', impl);
  assert.equal(calls[0]?.url, 'https://api.npmjs.org/downloads/range/last-month/hono-dpop');
});

test('fetchDownloads returns counts sorted by day', async () => {
  const { impl } = fakeFetch({
    downloads: [
      { day: '2026-01-03', downloads: 30 },
      { day: '2026-01-01', downloads: 10 },
      { day: '2026-01-02', downloads: 20 },
    ],
  });
  assert.deepEqual(await fetchDownloads('hono-dpop', impl), [10, 20, 30]);
});

test('fetchDownloads throws with the package name on HTTP 404', async () => {
  const { impl } = fakeFetch({ error: 'not found' }, 404);
  await assert.rejects(fetchDownloads('hono-dpop', impl), /hono-dpop.*404/);
});

test('fetchDownloads throws with the package name when downloads is not an array', async () => {
  const { impl } = fakeFetch({ downloads: null });
  await assert.rejects(fetchDownloads('hono-dpop', impl), /hono-dpop/);
});

test('fetchDownloads throws with the package name when downloads is empty', async () => {
  const { impl } = fakeFetch({ downloads: [] });
  await assert.rejects(fetchDownloads('hono-dpop', impl), /hono-dpop/);
});

test('fetchDownloads throws with the package name when an entry lacks a string day or numeric downloads', async () => {
  const invalidEntries = [
    { downloads: 1 },
    { day: 20260101, downloads: 1 },
    { day: '2026-01-01' },
    { day: '2026-01-01', downloads: '1' },
  ];
  for (const entry of invalidEntries) {
    const { impl } = fakeFetch({ downloads: [{ day: '2026-01-02', downloads: 1 }, entry] });
    await assert.rejects(fetchDownloads('hono-dpop', impl), /hono-dpop/, JSON.stringify(entry));
  }
});

test('fetchDownloads rejects non-finite, negative and non-integer downloads', async () => {
  const invalidCounts = ['1e309', '-1', '1.5', '9007199254740992'];
  for (const count of invalidCounts) {
    const impl: FetchImpl = async () =>
      new Response(`{"downloads":[{"day":"2026-01-01","downloads":${count}}]}`);
    await assert.rejects(
      fetchDownloads('hono-dpop', impl),
      /npm downloads for hono-dpop: downloads has an invalid entry/,
      count,
    );
  }
});

test('fetchDownloads accepts zero downloads', async () => {
  const { impl } = fakeFetch({ downloads: [{ day: '2026-01-01', downloads: 0 }] });
  assert.deepEqual(await fetchDownloads('hono-dpop', impl), [0]);
});

test('fetchDownloads names the package when the body is not JSON', async () => {
  await assert.rejects(
    fetchDownloads('hono-dpop', htmlFetch),
    /npm downloads for hono-dpop: invalid JSON/,
  );
});

test('fetchRepoMeta names the repo when the body is not JSON', async () => {
  await assert.rejects(
    fetchRepoMeta('hono-dpop', 't', htmlFetch),
    /GitHub repo paveg\/hono-dpop: invalid JSON/,
  );
});

test('fetchRepoMeta requests the GitHub repos API without auth when no token', async () => {
  const { impl, calls } = fakeFetch({ stargazers_count: 1, language: 'TypeScript', license: null });
  await fetchRepoMeta('hono-dpop', undefined, impl);
  assert.equal(calls[0]?.url, 'https://api.github.com/repos/paveg/hono-dpop');
  assert.equal(new Headers(calls[0]?.init?.headers).get('Authorization'), null);
});

test('fetchRepoMeta sends the token as a Bearer header', async () => {
  const { impl, calls } = fakeFetch({ stargazers_count: 1, language: 'TypeScript', license: null });
  await fetchRepoMeta('hono-dpop', 'secret', impl);
  assert.equal(new Headers(calls[0]?.init?.headers).get('Authorization'), 'Bearer secret');
});

test('fetchRepoMeta maps stars, language and license spdx id', async () => {
  const { impl } = fakeFetch({
    stargazers_count: 14,
    language: 'TypeScript',
    license: { spdx_id: 'MIT' },
  });
  assert.deepEqual(await fetchRepoMeta('hono-idempotency', 't', impl), {
    stars: 14,
    language: 'TypeScript',
    license: 'MIT',
  });
});

test('fetchRepoMeta returns license null when the repo has none', async () => {
  const { impl } = fakeFetch({ stargazers_count: 0, language: null, license: null });
  assert.deepEqual(await fetchRepoMeta('hono-dpop', 't', impl), {
    stars: 0,
    language: null,
    license: null,
  });
});

test('fetchRepoMeta throws with the repo and status on non-2xx', async () => {
  const { impl } = fakeFetch({ message: 'Forbidden' }, 403);
  await assert.rejects(fetchRepoMeta('hono-dpop', 't', impl), /hono-dpop.*403/);
});

test('fetchRepoMeta throws naming the repo when stargazers_count is missing', async () => {
  const { impl } = fakeFetch({ language: 'TypeScript', license: null });
  await assert.rejects(fetchRepoMeta('hono-dpop', 't', impl), /paveg\/hono-dpop.*stargazers_count/);
});

test('fetchRepoMeta rejects negative and non-integer stargazers_count', async () => {
  for (const stargazers_count of [-1, 1.5, '3', null]) {
    const { impl } = fakeFetch({ stargazers_count, language: null, license: null });
    await assert.rejects(
      fetchRepoMeta('hono-dpop', 't', impl),
      /hono-dpop.*stargazers_count/,
      String(stargazers_count),
    );
  }
});

test('fetchRepoMeta returns language null when language is not a string', async () => {
  const { impl } = fakeFetch({ stargazers_count: 1, language: 42, license: null });
  assert.equal((await fetchRepoMeta('hono-dpop', 't', impl)).language, null);
});

test('fetchRepoMeta maps NOASSERTION license to null', async () => {
  const { impl } = fakeFetch({
    stargazers_count: 2,
    language: 'TypeScript',
    license: { spdx_id: 'NOASSERTION' },
  });
  assert.equal((await fetchRepoMeta('hono-dpop', 't', impl)).license, null);
});

const dayEntries = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    day: new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10),
    downloads: index,
  }));

test('fetchDownloads accepts 31 entries and rejects 0 and 32', async () => {
  const accepted = fakeFetch({ downloads: dayEntries(31) });
  assert.equal((await fetchDownloads('hono-dpop', accepted.impl)).length, 31);
  for (const count of [0, 32]) {
    const { impl } = fakeFetch({ downloads: dayEntries(count) });
    await assert.rejects(
      fetchDownloads('hono-dpop', impl),
      /npm downloads for hono-dpop: unexpected entry count/,
      String(count),
    );
  }
});

test('fetchDownloads names the entry count when it is out of range', async () => {
  const { impl } = fakeFetch({ downloads: dayEntries(32) });
  await assert.rejects(
    fetchDownloads('hono-dpop', impl),
    /npm downloads for hono-dpop: unexpected entry count 32/,
  );
});

test('fetchDownloads rejects days that are not zero-padded ISO dates', async () => {
  for (const day of ['2026-11-9', '2026-1-01', '20261109', '2026-11-09T00:00', '']) {
    const { impl } = fakeFetch({ downloads: [{ day, downloads: 1 }] });
    await assert.rejects(
      fetchDownloads('hono-dpop', impl),
      /npm downloads for hono-dpop: downloads has an invalid entry/,
      day,
    );
  }
});

test('fetchDownloads rejects duplicate days', async () => {
  const { impl } = fakeFetch({
    downloads: [
      { day: '2026-01-01', downloads: 1 },
      { day: '2026-01-01', downloads: 2 },
    ],
  });
  await assert.rejects(
    fetchDownloads('hono-dpop', impl),
    /npm downloads for hono-dpop: downloads has an invalid entry/,
  );
});

test('fetchRepoMeta accepts MAX_SAFE_INTEGER stars and rejects the next integer, 1e21 and Infinity', async () => {
  const accepted = fakeFetch({
    stargazers_count: Number.MAX_SAFE_INTEGER,
    language: null,
    license: null,
  });
  assert.equal(
    (await fetchRepoMeta('hono-dpop', 't', accepted.impl)).stars,
    Number.MAX_SAFE_INTEGER,
  );
  for (const literal of ['9007199254740992', '1e21', '1e309']) {
    const impl: FetchImpl = async () =>
      new Response(`{"stargazers_count":${literal},"language":null,"license":null}`);
    await assert.rejects(
      fetchRepoMeta('hono-dpop', 't', impl),
      /paveg\/hono-dpop: invalid stargazers_count/,
      literal,
    );
  }
});

test('fetchRepoMeta maps language and license without usable characters to null', async () => {
  for (const blank of ['\u0001', '   ', '', ' \u0001 \u0002']) {
    const { impl } = fakeFetch({
      stargazers_count: 1,
      language: blank,
      license: { spdx_id: blank },
    });
    assert.deepEqual(await fetchRepoMeta('hono-dpop', 't', impl), {
      stars: 1,
      language: null,
      license: null,
    });
  }
});

test('fetchRepoMeta trims language and license and removes XML-illegal characters', async () => {
  const { impl } = fakeFetch({
    stargazers_count: 1,
    language: ' Type\u0001Script ',
    license: { spdx_id: ' M\u0002IT ' },
  });
  assert.deepEqual(await fetchRepoMeta('hono-dpop', 't', impl), {
    stars: 1,
    language: 'TypeScript',
    license: 'MIT',
  });
});

test('fetchRepoMeta accepts 40 characters and rejects 41 for language and license', async () => {
  const accepted = fakeFetch({
    stargazers_count: 1,
    language: 'l'.repeat(40),
    license: { spdx_id: 's'.repeat(40) },
  });
  assert.deepEqual(await fetchRepoMeta('hono-dpop', 't', accepted.impl), {
    stars: 1,
    language: 'l'.repeat(40),
    license: 's'.repeat(40),
  });
  const longLanguage = fakeFetch({ stargazers_count: 1, language: 'l'.repeat(41), license: null });
  await assert.rejects(
    fetchRepoMeta('hono-dpop', 't', longLanguage.impl),
    /GitHub repo paveg\/hono-dpop: language too long/,
  );
  const longLicense = fakeFetch({
    stargazers_count: 1,
    language: null,
    license: { spdx_id: 's'.repeat(41) },
  });
  await assert.rejects(
    fetchRepoMeta('hono-dpop', 't', longLicense.impl),
    /GitHub repo paveg\/hono-dpop: license too long/,
  );
});

test('resolveApiBaseUrls defaults to the real APIs and accepts twin overrides', () => {
  assert.deepEqual(resolveApiBaseUrls({}), DEFAULT_API_BASE_URLS);
  assert.deepEqual(
    resolveApiBaseUrls({
      NPM_API_BASE_URL: 'http://127.0.0.1:1/npm/',
      GITHUB_API_BASE_URL: 'http://127.0.0.1:1/github',
    }),
    { npm: 'http://127.0.0.1:1/npm', github: 'http://127.0.0.1:1/github' },
  );
});

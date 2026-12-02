// Contract tests for the digital twin itself, so the e2e suite can rely on what it documents.
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { startTwin } from './twins/twin.ts';
import type { Twin, TwinSeed } from './twins/twin.ts';

const twins: Twin[] = [];
afterEach(async () => {
  await Promise.all(twins.splice(0).map((twin) => twin.close()));
});

const twinWith = async (seed: TwinSeed = { npm: { pkg: 'pkg' }, github: { 'o/r': {} } }) => {
  const twin = await startTwin(seed);
  twins.push(twin);
  return twin;
};

test('a fault with times: 0 never fires', async () => {
  const twin = await twinWith();
  twin.injectFault({ service: 'npm', path: /pkg$/, status: 503, times: 0 });
  const url = `${twin.baseUrls.npm}/downloads/range/last-month/pkg`;
  assert.deepEqual([(await fetch(url)).status, (await fetch(url)).status], [200, 200]);
});

test('a fault with times: 1 fires once', async () => {
  const twin = await twinWith();
  twin.injectFault({ service: 'npm', path: /pkg$/, status: 503, times: 1 });
  const url = `${twin.baseUrls.npm}/downloads/range/last-month/pkg`;
  assert.deepEqual([(await fetch(url)).status, (await fetch(url)).status], [503, 200]);
});

test('a global RegExp fault matches every request', async () => {
  const twin = await twinWith();
  twin.injectFault({ service: 'npm', path: /pkg$/g, status: 503 });
  const url = `${twin.baseUrls.npm}/downloads/range/last-month/pkg`;
  const statuses = [];
  for (let i = 0; i < 4; i += 1) statuses.push((await fetch(url)).status);
  assert.deepEqual(statuses, [503, 503, 503, 503]);
});

test('a delay fault does not hide a status fault on the same path', async () => {
  const twin = await twinWith();
  twin.injectFault({ service: 'npm', path: /pkg$/, delayMs: 10 });
  twin.injectFault({ service: 'npm', path: /pkg$/, status: 503 });
  assert.equal((await fetch(`${twin.baseUrls.npm}/downloads/range/last-month/pkg`)).status, 503);
});

test('the request log keeps arrival order when an answer is delayed', async () => {
  const twin = await twinWith();
  twin.injectFault({ service: 'npm', path: /pkg$/, delayMs: 150 });
  const slow = fetch(`${twin.baseUrls.npm}/downloads/range/last-month/pkg`);
  await new Promise((resolve) => setTimeout(resolve, 50));
  await fetch(`${twin.baseUrls.github}/repos/o/r`);
  await slow;
  assert.deepEqual(
    twin.requests.map((request) => request.service),
    ['npm', 'github'],
  );
});

test('a request without a service prefix is logged with its token', async () => {
  const twin = await twinWith();
  const response = await fetch(`${twin.url}/repos/o/r`, {
    headers: { Authorization: 'Bearer leaked' },
  });
  assert.equal(response.status, 404);
  assert.deepEqual(twin.requests, [
    {
      service: null,
      method: 'GET',
      path: '/repos/o/r',
      authorization: 'Bearer leaked',
      status: 404,
    },
  ]);
});

test('a malformed package name gets a 400 instead of crashing the twin', async () => {
  const twin = await twinWith();
  const response = await fetch(`${twin.baseUrls.npm}/downloads/range/last-month/100%-coverage`);
  assert.equal(response.status, 400);
});

test('responses carry no wall-clock Date header', async () => {
  const twin = await twinWith();
  const response = await fetch(`${twin.baseUrls.npm}/downloads/range/last-month/pkg`);
  assert.equal(response.headers.get('date'), null);
});

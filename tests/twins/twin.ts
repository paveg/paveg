// Digital twin of the external APIs that scripts/generate.ts talks to.
//
// One HTTP server per test mirrors the real routes under a per-service prefix:
//   /npm/downloads/range/last-month/:package       (api.npmjs.org)
//   /github/repos/:owner/:repo                     (api.github.com)
//   /github/user/starred/:owner/:repo  PUT/DELETE  (api.github.com)
// The app under test only swaps its base URLs (NPM_API_BASE_URL / GITHUB_API_BASE_URL).
//
// The twin is seeded with the state a test needs and is stateful: starring a repo through
// the GitHub routes changes the stargazers_count that later GET requests return.
// It never reads the wall clock or Math.random (responses carry no Date header), so every
// run returns the same bytes.
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export type DownloadDay = { day: string; downloads: number };

export type License = { key: string; name: string; spdx_id: string };

export type RepoSeed = {
  stars?: number;
  language?: string | null;
  license?: License | null;
  starredBy?: string[];
};

export type TwinSeed = {
  /** The twin's fixed clock. npm's last-month range is the 30 days before this day. */
  today?: string;
  /** Package name → 30 daily counts (oldest first) or a seed string for a deterministic series. */
  npm?: Record<string, number[] | string>;
  /** "owner/repo" → repository state. */
  github?: Record<string, RepoSeed>;
  /** Tokens GitHub accepts. Any other Authorization header gets 401 Bad credentials. */
  tokens?: string[];
  /** Requests GitHub serves without a token before answering 403 rate limit exceeded. */
  unauthenticatedLimit?: number;
};

export type Service = 'npm' | 'github';

export type Fault = {
  service: Service;
  /** Matched against the path after the service prefix, e.g. "/repos/paveg/hono-dpop". */
  path: string | RegExp;
  status?: number;
  /** Raw response body. Defaults to a JSON error shaped like the real service's. */
  body?: string;
  delayMs?: number;
  /** How many matching requests the fault applies to. Defaults to every request; 0 means none. */
  times?: number;
};

export type RecordedRequest = {
  /** null when the path has neither the /npm nor the /github prefix. */
  service: Service | null;
  method: string;
  path: string;
  authorization: string | undefined;
  status: number;
};

type RepoState = {
  owner: string;
  name: string;
  stars: number;
  language: string | null;
  license: License | null;
  starredBy: Set<string>;
};

export const MIT: License = { key: 'mit', name: 'MIT License', spdx_id: 'MIT' };

const DAY_MS = 86_400_000;
const RANGE_DAYS = 30;

// FNV-1a + mulberry32: a tiny seeded PRNG so a seed string always yields the same series.
const hashSeed = (seed: string): number => {
  let hash = 0x811c9dc5;
  for (const char of seed) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
  return hash >>> 0;
};

const mulberry32 = (seed: number) => {
  let state = seed;
  return (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
};

export const seededSeries = (seed: string, days = RANGE_DAYS): number[] => {
  const next = mulberry32(hashSeed(seed));
  return Array.from({ length: days }, () => Math.floor(next() * 500));
};

const rangeDays = (today: string): string[] => {
  const end = Date.parse(`${today}T00:00:00Z`);
  if (Number.isNaN(end)) throw new Error(`twin: invalid today ${today}`);
  return Array.from({ length: RANGE_DAYS }, (_, index) =>
    new Date(end - (RANGE_DAYS - index) * DAY_MS).toISOString().slice(0, 10),
  );
};

const sendJson = (res: ServerResponse, status: number, body: unknown, headers = {}): number => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(body));
  return status;
};

const sendEmpty = (res: ServerResponse, status: number): number => {
  res.writeHead(status);
  res.end();
  return status;
};

const githubError = (res: ServerResponse, status: number, message: string, headers = {}) =>
  sendJson(
    res,
    status,
    { message, documentation_url: 'https://docs.github.com/rest', status: String(status) },
    headers,
  );

const defaultFaultBody = (service: Service, status: number): string =>
  service === 'npm'
    ? JSON.stringify({ error: `twin fault ${status}` })
    : JSON.stringify({ message: `twin fault ${status}`, status: String(status) });

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export const startTwin = async (seed: TwinSeed = {}) => {
  const days = rangeDays(seed.today ?? '2026-01-31');
  const npm = new Map<string, number[]>(
    Object.entries(seed.npm ?? {}).map(([name, value]) => {
      const counts = typeof value === 'string' ? seededSeries(value) : value;
      if (counts.length !== RANGE_DAYS)
        throw new Error(`twin: npm ${name} needs ${RANGE_DAYS} daily counts`);
      return [name, counts];
    }),
  );
  const repos = new Map<string, RepoState>(
    Object.entries(seed.github ?? {}).map(([fullName, repo]) => {
      const [owner = '', name = ''] = fullName.split('/');
      const starredBy = new Set(repo.starredBy ?? []);
      return [
        fullName.toLowerCase(),
        {
          owner,
          name,
          stars: repo.stars ?? starredBy.size,
          language: repo.language === undefined ? 'TypeScript' : repo.language,
          license: repo.license === undefined ? MIT : repo.license,
          starredBy,
        },
      ];
    }),
  );
  const tokens = new Set(seed.tokens ?? []);
  const unauthenticatedLimit = seed.unauthenticatedLimit ?? 60;
  let unauthenticatedUsed = 0;
  const faults: Fault[] = [];
  const requests: RecordedRequest[] = [];

  // Every matching fault applies: the longest delay wins, then the first fault with a status.
  const takeFaults = (service: Service, path: string): { delayMs: number; fault?: Fault } => {
    const matching = faults.filter((fault) => {
      if (fault.service !== service || (fault.times !== undefined && fault.times <= 0))
        return false;
      if (typeof fault.path === 'string') return fault.path === path;
      // A global or sticky RegExp keeps lastIndex between test() calls.
      fault.path.lastIndex = 0;
      return fault.path.test(path);
    });
    for (const fault of matching) if (fault.times !== undefined) fault.times -= 1;
    return {
      delayMs: Math.max(0, ...matching.map((fault) => fault.delayMs ?? 0)),
      fault: matching.find((fault) => fault.status !== undefined),
    };
  };

  const handleNpm = (req: IncomingMessage, res: ServerResponse, path: string): number => {
    const match = /^\/downloads\/range\/last-month\/(.+)$/.exec(path);
    if (req.method !== 'GET' || !match?.[1]) return sendJson(res, 404, { error: 'Not found' });
    let name: string;
    try {
      name = decodeURIComponent(match[1]);
    } catch {
      return sendJson(res, 400, { error: 'Invalid package name' });
    }
    const counts = npm.get(name);
    if (!counts) return sendJson(res, 404, { error: `package ${name} not found` });
    return sendJson(res, 200, {
      start: days[0],
      end: days.at(-1),
      package: name,
      downloads: days.map((day, index) => ({ downloads: counts[index] ?? 0, day })),
    });
  };

  const repoBody = (repo: RepoState) => ({
    name: repo.name,
    full_name: `${repo.owner}/${repo.name}`,
    owner: { login: repo.owner, type: 'User' },
    private: false,
    html_url: `https://github.com/${repo.owner}/${repo.name}`,
    stargazers_count: repo.stars,
    watchers_count: repo.stars,
    language: repo.language,
    license: repo.license && { ...repo.license, url: null, node_id: 'twin' },
  });

  const handleGithub = (req: IncomingMessage, res: ServerResponse, path: string): number => {
    const header = req.headers.authorization;
    const token = header?.replace(/^(Bearer|token) /, '');
    if (header !== undefined && (!token || !tokens.has(token)))
      return githubError(res, 401, 'Bad credentials');
    if (header === undefined) {
      unauthenticatedUsed += 1;
      const remaining = Math.max(unauthenticatedLimit - unauthenticatedUsed, 0);
      if (unauthenticatedUsed > unauthenticatedLimit)
        return githubError(res, 403, 'API rate limit exceeded', {
          'x-ratelimit-limit': String(unauthenticatedLimit),
          'x-ratelimit-remaining': '0',
        });
      res.setHeader('x-ratelimit-remaining', String(remaining));
    }

    const repoMatch = /^\/repos\/([^/]+)\/([^/]+)$/.exec(path);
    if (repoMatch && req.method === 'GET') {
      const repo = repos.get(`${repoMatch[1]}/${repoMatch[2]}`.toLowerCase());
      return repo ? sendJson(res, 200, repoBody(repo)) : githubError(res, 404, 'Not Found');
    }

    const starMatch = /^\/user\/starred\/([^/]+)\/([^/]+)$/.exec(path);
    if (starMatch && (req.method === 'PUT' || req.method === 'DELETE')) {
      if (!token) return githubError(res, 401, 'Requires authentication');
      const repo = repos.get(`${starMatch[1]}/${starMatch[2]}`.toLowerCase());
      if (!repo) return githubError(res, 404, 'Not Found');
      if (req.method === 'PUT' && !repo.starredBy.has(token)) {
        repo.starredBy.add(token);
        repo.stars += 1;
      }
      if (req.method === 'DELETE' && repo.starredBy.delete(token)) repo.stars -= 1;
      return sendEmpty(res, 204);
    }

    return githubError(res, 404, 'Not Found');
  };

  const server = createServer((req, res) => {
    // Node adds a wall-clock Date header by default, which would make responses differ per run.
    res.sendDate = false;
    const url = new URL(req.url ?? '/', 'http://twin');
    const [, prefix, ...rest] = url.pathname.split('/');
    const service = prefix === 'npm' || prefix === 'github' ? prefix : null;
    const path = service ? `/${rest.join('/')}` : url.pathname;
    // Logged on arrival, so the log keeps arrival order even when a fault delays the answer.
    const recorded: RecordedRequest = {
      service,
      method: req.method ?? 'GET',
      path,
      authorization: req.headers.authorization,
      status: 0,
    };
    requests.push(recorded);
    if (!service) {
      recorded.status = sendJson(res, 404, { error: `twin: unknown service ${prefix}` });
      return;
    }

    // Drain the body so keep-alive connections stay usable; no route reads it.
    req.resume();
    req.on('end', async () => {
      const { delayMs, fault } = takeFaults(service, path);
      if (delayMs) await sleep(delayMs);
      if (fault?.status) {
        res.writeHead(fault.status, { 'content-type': 'application/json' });
        res.end(fault.body ?? defaultFaultBody(service, fault.status));
        recorded.status = fault.status;
        return;
      }
      recorded.status =
        service === 'npm' ? handleNpm(req, res, path) : handleGithub(req, res, path);
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const url = `http://127.0.0.1:${port}`;

  return {
    url,
    baseUrls: { npm: `${url}/npm`, github: `${url}/github` },
    /** Every request the twin received, in arrival order. status is 0 until it is answered. */
    requests,
    /** Make matching requests fail or stall until `times` runs out. */
    injectFault: (fault: Fault) => {
      faults.push({ ...fault });
    },
    /** Current state of a repository, as the GitHub routes would report it. */
    repo: (fullName: string) => {
      const repo = repos.get(fullName.toLowerCase());
      return repo && { stars: repo.stars, starredBy: [...repo.starredBy] };
    },
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections();
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
};

export type Twin = Awaited<ReturnType<typeof startTwin>>;

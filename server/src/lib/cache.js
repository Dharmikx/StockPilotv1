// Multi-tier L1 LRU + optional Upstash Redis REST cache with:
// - non-blocking fire-and-forget Redis writes (never stalls HTTP responses)
// - short 800ms timeout AbortSignal so slow Redis never hangs requests
// - instant L1 org version bump (eliminates stale-read race after mutations)
// - singleflight thundering-herd coalescing

const MAX_L1 = 12000;
const REDIS_TIMEOUT_MS = 800;
const l1 = new Map();
const orgVersions = new Map();
const inflight = new Map();

const redisUrl = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const useUpstash = Boolean(redisUrl && redisToken);

async function upstashCmd(...parts) {
  if (!useUpstash) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REDIS_TIMEOUT_MS);
  try {
    const res = await fetch(redisUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${redisToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(parts),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.result ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function l1Get(key) {
  const hit = l1.get(key);
  if (!hit) return undefined;
  if (hit.exp <= Date.now()) {
    l1.delete(key);
    return undefined;
  }
  l1.delete(key);
  l1.set(key, hit);
  return hit.val;
}

function l1Set(key, val, ttlSeconds) {
  if (l1.size >= MAX_L1) {
    const oldest = l1.keys().next().value;
    if (oldest !== undefined) l1.delete(oldest);
  }
  l1.set(key, { val, exp: Date.now() + ttlSeconds * 1000 });
}

export async function getOrgVersion(orgId) {
  const key = String(orgId);
  const localVer = l1Get(`_ov:${key}`);
  if (localVer) return localVer;
  const memVer = orgVersions.get(key) || 1;
  if (!useUpstash) return memVer;
  const remote = await upstashCmd('GET', `sp:ov:${key}`);
  const ver = Math.max(memVer, Number(remote || 1));
  orgVersions.set(key, ver);
  l1Set(`_ov:${key}`, ver, 5);
  return ver;
}

// Synchronous L1 version bump so the caller's very next read never sees stale data,
// while Redis INCR runs asynchronously without blocking the mutation response.
export function invalidateOrg(orgId) {
  if (!orgId) return Promise.resolve();
  const key = String(orgId);
  const next = (orgVersions.get(key) || 1) + 1;
  orgVersions.set(key, next);
  l1Set(`_ov:${key}`, next, 5);
  // Drop org-scoped prefixes from L1 for immediate memory hygiene
  const prefix = `${key}:`;
  for (const k of l1.keys()) {
    if (k.startsWith(prefix)) l1.delete(k);
  }
  if (useUpstash) {
    return upstashCmd('INCR', `sp:ov:${key}`).catch(() => null);
  }
  return Promise.resolve();
}

export function invalidateOrgPrefix(orgId, subPrefix) {
  if (!orgId) return;
  const prefix = `${orgId}:`;
  for (const k of l1.keys()) {
    if (k.startsWith(prefix) && k.includes(`:${subPrefix}`)) l1.delete(k);
  }
}

export async function cacheGet(key) {
  const local = l1Get(key);
  if (local !== undefined) return local;
  if (!useUpstash) return undefined;
  const raw = await upstashCmd('GET', `sp:${key}`);
  if (raw == null) return undefined;
  try {
    const parsed = JSON.parse(raw);
    l1Set(key, parsed, 15);
    return parsed;
  } catch {
    return undefined;
  }
}

export async function cacheSet(key, val, ttlSeconds = 30) {
  l1Set(key, val, ttlSeconds);
  if (useUpstash) {
    // Fire-and-forget Redis write so API responses return immediately
    void upstashCmd('SET', `sp:${key}`, JSON.stringify(val), 'EX', String(Math.max(1, ttlSeconds))).catch(() => null);
  }
}

export async function cacheDel(key) {
  l1.delete(key);
  if (useUpstash) {
    void upstashCmd('DEL', `sp:${key}`).catch(() => null);
  }
}

// Singleflight coalescing prevents duplicate DB queries when many concurrent users hit the same key.
export async function cached(key, ttlSeconds, orgId, fetcher) {
  const ver = orgId ? await getOrgVersion(orgId) : 0;
  const fullKey = orgId ? `${orgId}:v${ver}:${key}` : key;

  const hit = await cacheGet(fullKey);
  if (hit !== undefined) return hit;

  if (inflight.has(fullKey)) {
    return inflight.get(fullKey);
  }

  const promise = Promise.resolve()
    .then(fetcher)
    .then((value) => {
      if (value !== undefined) {
        void cacheSet(fullKey, value, ttlSeconds);
      }
      return value;
    })
    .finally(() => {
      inflight.delete(fullKey);
    });

  inflight.set(fullKey, promise);
  return promise;
}

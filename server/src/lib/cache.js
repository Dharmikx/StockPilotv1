// Multi-tier L1 LRU + optional Upstash Redis REST cache with singleflight thundering-herd protection.

const MAX_L1 = 8000;
const l1 = new Map();
const orgVersions = new Map();
const inflight = new Map();

const redisUrl = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const useUpstash = Boolean(redisUrl && redisToken);

async function upstashCmd(...parts) {
  if (!useUpstash) return null;
  try {
    const res = await fetch(redisUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${redisToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(parts),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.result ?? null;
  } catch {
    return null;
  }
}

function l1Get(key) {
  const hit = l1.get(key);
  if (!hit) return undefined;
  if (hit.exp <= Date.now()) {
    l1.delete(key);
    return undefined;
  }
  // Refresh LRU recency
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
  if (!useUpstash) return orgVersions.get(key) || 1;
  const cachedVer = l1Get(`_ov:${key}`);
  if (cachedVer) return cachedVer;
  const remote = await upstashCmd('GET', `sp:ov:${key}`);
  const ver = Number(remote || 1);
  l1Set(`_ov:${key}`, ver, 3);
  return ver;
}

export async function invalidateOrg(orgId) {
  if (!orgId) return;
  const key = String(orgId);
  const next = (orgVersions.get(key) || 1) + 1;
  orgVersions.set(key, next);
  l1Set(`_ov:${key}`, next, 3);
  if (useUpstash) {
    await upstashCmd('INCR', `sp:ov:${key}`);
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
    l1Set(key, parsed, 10);
    return parsed;
  } catch {
    return undefined;
  }
}

export async function cacheSet(key, val, ttlSeconds = 30) {
  l1Set(key, val, ttlSeconds);
  if (useUpstash) {
    await upstashCmd('SET', `sp:${key}`, JSON.stringify(val), 'EX', String(Math.max(1, ttlSeconds)));
  }
}

export async function cacheDel(key) {
  l1.delete(key);
  if (useUpstash) {
    await upstashCmd('DEL', `sp:${key}`);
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
    .then(async (value) => {
      if (value !== undefined) {
        await cacheSet(fullKey, value, ttlSeconds);
      }
      return value;
    })
    .finally(() => {
      inflight.delete(fullKey);
    });

  inflight.set(fullKey, promise);
  return promise;
}

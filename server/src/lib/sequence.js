import { SequenceCounter } from '../models/index.js';

/**
 * Atomic, collision-safe document sequence generator.
 * Uses MongoDB findOneAndUpdate + $inc on a unique (organizationId, key) index
 * so 10,000+ concurrent requests never collide or run expensive countDocuments scans.
 */
export async function nextSequence(organizationId, key, prefix, { pad = 3, year = true, session = null } = {}) {
  const yr = new Date().getUTCFullYear();
  const fullKey = year ? `${key}:${yr}` : key;
  const doc = await SequenceCounter.findOneAndUpdate(
    { organizationId, key: fullKey },
    { $inc: { seq: 1 } },
    { new: true, upsert: true, session: session || undefined },
  ).lean();
  const num = String(doc.seq).padStart(pad, '0');
  return year ? `${prefix}-${yr}-${num}` : `${prefix}-${num}`;
}

import jwt from 'jsonwebtoken';
import { User, Organization } from '../models/index.js';
import { bad } from '../lib/errors.js';
import { cacheGet, cacheSet, cacheDel } from '../lib/cache.js';

const authInflight = new Map();

function expandRoleList(roles) {
  const set = new Set(roles);
  if (set.has('production_user')) {
    set.add('production_manager');
    set.add('production_supervisor');
  }
  if (set.has('store_user')) {
    set.add('store_manager');
    set.add('store_supervisor');
  }
  return set;
}

export async function invalidateAuthCache(userId) {
  if (!userId) return;
  await cacheDel(`auth:${userId}`);
}

export async function auth(req, res, next) {
  try {
    const token = req.cookies.sp_token;
    if (!token) bad('Please sign in', 401);
    if (!process.env.JWT_SECRET) bad('Server JWT configuration missing', 503);
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const cacheKey = `auth:${payload.id}`;
    let cached = await cacheGet(cacheKey);

    if (!cached || Number(payload.sessionVersion || 0) !== Number(cached.sessionVersion || 0)) {
      let pending = authInflight.get(cacheKey);
      if (!pending) {
        pending = Promise.all([
          User.findOne({ _id: payload.id, organizationId: payload.organizationId, emailVerified: true })
            .select('_id organizationId role permissions sessionVersion')
            .lean(),
          Organization.findOne({ _id: payload.organizationId, verified: true, status: 'active' })
            .select('_id featureFlags verified status')
            .lean(),
        ]).finally(() => {
          authInflight.delete(cacheKey);
        });
        authInflight.set(cacheKey, pending);
      }
      const [user, company] = await pending;
      if (!user || Number(payload.sessionVersion || 0) !== Number(user.sessionVersion || 0)) {
        bad('Session is no longer valid', 401);
      }
      if (!company) bad('Company inactive', 403);
      cached = {
        id: String(user._id),
        organizationId: String(user.organizationId),
        role: user.role,
        permissions: user.permissions || {},
        sessionVersion: user.sessionVersion || 0,
        featureFlags: company.featureFlags || {},
      };
      void cacheSet(cacheKey, cached, 30);
    }

    req.user = {
      id: cached.id,
      organizationId: cached.organizationId,
      role: cached.role,
      permissions: cached.permissions,
    };
    req.featureFlags = cached.featureFlags || {};
    next();
  } catch (e) {
    next(
      e.name === 'JsonWebTokenError' || e.name === 'TokenExpiredError'
        ? Object.assign(new Error('Session expired'), { status: 401 })
        : e,
    );
  }
}

export const permit = (...roles) => (req, res, next) =>
  req.user.role === 'owner' || expandRoleList(roles).has(req.user.role)
    ? next()
    : next(Object.assign(new Error('Insufficient permissions'), { status: 403 }));

export const permitCreate = (key) => (req, res, next) =>
  ['owner', 'admin'].includes(req.user.role) ||
  (!['worker', 'viewer'].includes(req.user.role) && req.user.permissions?.[key] === true)
    ? next()
    : next(Object.assign(new Error('Creation permission required'), { status: 403 }));

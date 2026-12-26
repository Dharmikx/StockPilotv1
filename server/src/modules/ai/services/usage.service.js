import { getAIConfig, estimateCostUsd } from '../config/ai.config.js';
import { AIUsage, AIQuotaConfig } from '../models/index.js';

const orgActiveCounts = new Map();

export function currentMonthKey(date = new Date()) {
  return date.toISOString().slice(0, 7);
}
export function currentDateKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export async function getOrgQuota(organizationId) {
  const cfg = getAIConfig();
  const doc = await AIQuotaConfig.findOne({ organizationId }).lean();
  return {
    enabled: doc ? doc.enabled : cfg.enabled,
    monthlyTokenLimit: doc?.monthlyTokenLimit ?? cfg.defaultMonthlyTokens,
    dailyUserRequestLimit: doc?.dailyUserRequestLimit ?? cfg.defaultDailyUserRequests,
    maxConcurrentRequests: doc?.maxConcurrentRequests ?? cfg.maxConcurrentPerOrg,
  };
}

export async function checkQuotaAndAcquireSlot(organizationId, userId) {
  const quota = await getOrgQuota(organizationId);
  if (!quota.enabled) {
    throw Object.assign(new Error('Factory Intelligence AI is disabled for your organization.'), { status: 403 });
  }

  const orgKey = String(organizationId);
  const currentActive = orgActiveCounts.get(orgKey) || 0;
  if (currentActive >= quota.maxConcurrentRequests) {
    throw Object.assign(new Error('Too many concurrent AI requests for your company. Please wait a few seconds.'), { status: 429 });
  }

  const [monthAgg, userDailyCount] = await Promise.all([
    AIUsage.aggregate([
      { $match: { organizationId, monthKey: currentMonthKey() } },
      { $group: { _id: null, tokens: { $sum: { $add: ['$inputTokens', '$outputTokens', '$embeddingTokens'] } } } },
    ]),
    AIUsage.countDocuments({ organizationId, userId, dateKey: currentDateKey(), category: { $ne: 'embedding' } }),
  ]);

  const usedTokens = Number(monthAgg[0]?.tokens || 0);
  if (quota.monthlyTokenLimit > 0 && usedTokens >= quota.monthlyTokenLimit) {
    throw Object.assign(new Error('Monthly AI token quota reached for your company. Contact your administrator.'), { status: 429 });
  }
  if (userDailyCount >= quota.dailyUserRequestLimit) {
    throw Object.assign(new Error('Daily AI request limit reached. Try again tomorrow.'), { status: 429 });
  }

  orgActiveCounts.set(orgKey, currentActive + 1);
  return () => {
    const next = Math.max(0, (orgActiveCounts.get(orgKey) || 1) - 1);
    if (next === 0) orgActiveCounts.delete(orgKey);
    else orgActiveCounts.set(orgKey, next);
  };
}

export async function recordAIUsage({
  organizationId,
  userId,
  tier = 'fast',
  category = 'chat_fast',
  provider = 'gemini',
  model = '',
  inputTokens = 0,
  outputTokens = 0,
  embeddingTokens = 0,
  durationMs = 0,
  status = 'ok',
}) {
  const now = new Date();
  const estimatedCostUsd = estimateCostUsd(tier, inputTokens, outputTokens, embeddingTokens);
  await AIUsage.create({
    organizationId,
    userId,
    monthKey: currentMonthKey(now),
    dateKey: currentDateKey(now),
    category,
    provider,
    model,
    inputTokens: Math.max(0, Math.round(inputTokens)),
    outputTokens: Math.max(0, Math.round(outputTokens)),
    embeddingTokens: Math.max(0, Math.round(embeddingTokens)),
    estimatedCostUsd,
    durationMs: Math.max(0, Math.round(durationMs)),
    status,
  }).catch(() => {});
  return estimatedCostUsd;
}

export async function getUsageSummary(organizationId, monthKey = currentMonthKey()) {
  const [quota, byCategory, totals] = await Promise.all([
    getOrgQuota(organizationId),
    AIUsage.aggregate([
      { $match: { organizationId, monthKey } },
      {
        $group: {
          _id: '$category',
          requests: { $sum: 1 },
          inputTokens: { $sum: '$inputTokens' },
          outputTokens: { $sum: '$outputTokens' },
          embeddingTokens: { $sum: '$embeddingTokens' },
          estimatedCostUsd: { $sum: '$estimatedCostUsd' },
        },
      },
    ]),
    AIUsage.aggregate([
      { $match: { organizationId, monthKey } },
      {
        $group: {
          _id: null,
          requests: { $sum: 1 },
          totalTokens: { $sum: { $add: ['$inputTokens', '$outputTokens', '$embeddingTokens'] } },
          estimatedCostUsd: { $sum: '$estimatedCostUsd' },
          avgLatencyMs: { $avg: '$durationMs' },
        },
      },
    ]),
  ]);

  return {
    monthKey,
    quota,
    totals: totals[0] || { requests: 0, totalTokens: 0, estimatedCostUsd: 0, avgLatencyMs: 0 },
    byCategory,
  };
}

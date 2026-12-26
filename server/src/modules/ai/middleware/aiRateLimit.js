import rateLimit from 'express-rate-limit';

export const aiChatRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  keyGenerator: (req) => `${req.user?.organizationId || 'anon'}:${req.user?.id || req.ip}`,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) =>
    res.status(429).json({
      error: 'Too many AI messages in a minute. Please wait a moment and retry.',
    }),
});

export const aiUploadRateLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 20,
  keyGenerator: (req) => `${req.user?.organizationId || 'anon'}:${req.user?.id || req.ip}`,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) =>
    res.status(429).json({
      error: 'Knowledge upload limit reached. Please wait a few minutes.',
    }),
});

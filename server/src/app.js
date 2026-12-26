import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import rateLimit from "express-rate-limit";
import { isIP } from "node:net";

import api from "./routes/api.js";
import productionV2Router from "./modules/production-v2/routes.js";
import qualityV2Router from "./modules/quality-v2/routes.js";
import maintenanceV2Router from "./modules/maintenance-v2/routes.js";
import toolroomV2Router from "./modules/toolroom-v2/routes.js";
import storesV2Router from "./modules/stores-v2/routes.js";
import financeV2Router from "./modules/finance-v2/routes.js";
import hrV2Router from "./modules/hr-v2/routes.js";
import ownerV2Router from "./modules/owner-v2/routes.js";
import factoryAIRouter from "./modules/ai/routes.js";
import { auth } from "./middleware/auth.js";
import { connectDB } from "./lib/db.js";

const app = express();

app.disable("x-powered-by");
if (process.env.VERCEL) {
  app.set("trust proxy", 1);
}
app.use(helmet());
app.use(compression({ threshold: 512 }));

// Read the exact origins configured by the deployment environment.
// src/app.js mein getConfiguredOrigins() ko isse replace karo:
function getConfiguredOrigins() {
  const raw =
    process.env.CLIENT_ORIGIN ||
    process.env.CLIENT_URL ||
    "http://localhost:5173";
  return raw
    .split(",")
    .map((value) => {
      try {
        return new URL(value.trim()).origin;
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

// In development, allow Vite clients on a private IPv4 network.
// This is deliberately restricted to HTTP + Vite's configured port.
function isPrivateIPv4(hostname) {
  if (isIP(hostname) !== 4) return false;

  const octets = hostname.split(".").map(Number);
  const [a, b] = octets;

  return (
    a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
  );
}

function isAllowedOrigin(origin) {
  // Requests from curl, Postman and server-to-server clients may have no Origin.
  if (!origin) return true;

  let parsedOrigin;

  try {
    parsedOrigin = new URL(origin);
  } catch {
    return false;
  }

  if (getConfiguredOrigins().includes(parsedOrigin.origin)) {
    return true;
  }

  if (process.env.NODE_ENV !== "production") {
    const isLocalDevelopmentOrigin =
      parsedOrigin.protocol === "http:" &&
      parsedOrigin.port === "5173" &&
      (parsedOrigin.hostname === "localhost" ||
        parsedOrigin.hostname === "127.0.0.1" ||
        isPrivateIPv4(parsedOrigin.hostname));

    if (isLocalDevelopmentOrigin) return true;
  }

  return false;
}

// CORS must use the same origin policy as the write-request guard below.
// Do not use '*' because this application uses credentialed cookies.
app.use(
  cors({
    origin(origin, callback) {
      callback(null, isAllowedOrigin(origin));
    },
    credentials: true,
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

app.use(express.json({ limit: "512kb" }));

// Recursively strip MongoDB operator keys ($ / .) from req.query to block NoSQL query injection.
function sanitizeQueryObj(val) {
  if (Array.isArray(val)) return val.map(sanitizeQueryObj);
  if (val && typeof val === "object") {
    const clean = {};
    for (const [k, v] of Object.entries(val)) {
      if (k.startsWith("$") || k.includes(".")) continue;
      clean[k] = sanitizeQueryObj(v);
    }
    return clean;
  }
  return val;
}
app.use((req, res, next) => {
  if (req.query && typeof req.query === "object") {
    for (const k of Object.keys(req.query)) {
      if (k.startsWith("$") || k.includes(".")) delete req.query[k];
      else req.query[k] = sanitizeQueryObj(req.query[k]);
    }
  }
  next();
});

// Protect state-changing requests from unapproved browser origins.
app.use((req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    return next();
  }

  const origin = req.get("origin");

  if (!isAllowedOrigin(origin)) {
    return res.status(403).json({
      error: "Origin not allowed",
      receivedOrigin: origin || null,
    });
  }

  return next();
});

app.use(cookieParser());

// Apply limits to authentication only; the workspace loads many resources concurrently.
app.use(
  "/api/auth",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 120,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (req, res) =>
      res.status(429).json({
        error: "Authentication rate limit reached. Retry after the window.",
      }),
  }),
);

// Protect AI/OCR extraction endpoints from abuse and quota exhaustion
app.use(
  [
    "/api/documents/extract",
    "/api/documents/:id/retry",
    "/api/v2/production/ai/extract",
    "/api/v2/production/ai/ask",
    "/api/v2/quality/ai/draft-capa",
    "/api/v2/quality/ai/inspect-draft",
    "/api/v2/maintenance/ai/breakdown-draft",
    "/api/v2/hr/ai/notice-draft",
    "/api/v2/hr/ai/policy-ask",
    "/api/v2/owner/ask",
  ],
  rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: 60,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (req, res) =>
      res.status(429).json({
        error: "Document / AI rate limit reached. Please wait a few minutes.",
      }),
  }),
);

app.get("/", (req, res) => res.json({ status: "ok" }));
app.get("/api/health", (req, res) => res.json({ status: "ok" }));

app.use("/api", async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (error) {
    next(error);
  }
});

app.use("/api/v2/production", auth, productionV2Router);
app.use("/api/v2/quality", auth, qualityV2Router);
app.use("/api/v2/maintenance", auth, maintenanceV2Router);
app.use("/api/v2/toolroom", auth, toolroomV2Router);
app.use("/api/v2/stores", auth, storesV2Router);
app.use("/api/v2/finance", auth, financeV2Router);
app.use("/api/v2/hr", auth, hrV2Router);
app.use("/api/v2/owner", auth, ownerV2Router);
app.use("/api/ai", auth, factoryAIRouter);
app.use("/api", api);

app.use((req, res) => res.status(404).json({ error: "Route not found" }));

app.use((err, req, res, next) => {
  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0];
    return res.status(409).json({
      error: field
        ? `${field} already exists`
        : "A record with this value already exists",
    });
  }

  if (
    ["ECONNREFUSED", "ENOTFOUND", "ETIMEDOUT", "ECONNRESET"].includes(err.code)
  ) {
    return res.status(503).json({
      error:
        "Database or email service is unreachable. Check the API terminal and service configuration.",
    });
  }

  if (err.name === "ValidationError") {
    return res.status(400).json({ error: err.message });
  }

  if (err.name === "CastError") {
    return res.status(400).json({ error: "Invalid identifier" });
  }

  const status = err.status || 500;

  if (status >= 500) console.error(err);

  return res.status(status).json({
    error: status >= 500 ? "Internal server error" : err.message,
  });
});

export default app;

const DEFAULT_DEV_ORIGINS = new Set([
  "http://localhost:5173",
  "http://localhost:5174",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:5174",
]);

function getAllowedOrigins() {
  const configured = (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim().replace(/\/$/, ""))
    .filter(Boolean);

  if (configured.length > 0) {
    return new Set(configured);
  }

  return process.env.NODE_ENV === "production" ? new Set() : DEFAULT_DEV_ORIGINS;
}

function securityHeaders(_request, response, next) {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("X-XSS-Protection", "0");
  response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  response.setHeader("Cross-Origin-Resource-Policy", "same-site");
  response.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");

  if (process.env.NODE_ENV === "production") {
    response.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }

  return next();
}

function corsMiddleware(request, response, next) {
  const origin = request.get("Origin");
  if (!origin) {
    return next();
  }

  const normalizedOrigin = origin.replace(/\/$/, "");
  const allowedOrigins = getAllowedOrigins();

  if (!allowedOrigins.has(normalizedOrigin)) {
    if (request.method === "OPTIONS") {
      return response.status(403).json({ message: "Origin not allowed" });
    }
    return next();
  }

  response.setHeader("Access-Control-Allow-Origin", normalizedOrigin);
  response.setHeader("Vary", "Origin");
  response.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
  response.setHeader("Access-Control-Max-Age", "600");

  if (request.method === "OPTIONS") {
    return response.status(204).end();
  }

  return next();
}

function createRateLimiter({ windowMs, max, message, keyPrefix = "global" }) {
  const buckets = new Map();

  // Periodically drop expired entries so memory stays bounded.
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of buckets.entries()) {
      if (entry.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }, Math.max(windowMs, 60_000));
  if (typeof cleanupTimer.unref === "function") {
    cleanupTimer.unref();
  }

  return (request, response, next) => {
    const now = Date.now();
    const clientIp = request.ip || request.socket.remoteAddress || "unknown";
    const key = `${keyPrefix}:${clientIp}`;
    let entry = buckets.get(key);

    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, max - entry.count);
    const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

    response.setHeader("X-RateLimit-Limit", String(max));
    response.setHeader("X-RateLimit-Remaining", String(remaining));
    response.setHeader("X-RateLimit-Reset", String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > max) {
      response.setHeader("Retry-After", String(retryAfterSeconds));
      return response.status(429).json({ message });
    }

    return next();
  };
}

function globalErrorHandler(error, _request, response, _next) {
  if (error && error.type === "entity.too.large") {
    return response.status(413).json({ message: "Request body is too large" });
  }

  if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
    return response.status(400).json({ message: "Invalid JSON request body" });
  }

  console.error("Unhandled server error:", error);
  return response.status(500).json({ message: "An unexpected server error occurred" });
}

module.exports = {
  securityHeaders,
  corsMiddleware,
  createRateLimiter,
  globalErrorHandler,
};

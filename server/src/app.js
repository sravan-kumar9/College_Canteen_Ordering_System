const express = require("express");
const authRoutes = require("./routes/auth");
const menuRoutes = require("./routes/menu");
const slotRoutes = require("./routes/slots");
const orderRoutes = require("./routes/orders");
const {
  securityHeaders,
  corsMiddleware,
  createRateLimiter,
  globalErrorHandler,
} = require("./middleware/security");

const app = express();

app.disable("x-powered-by");

if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

app.use(securityHeaders);
app.use(corsMiddleware);
app.use(express.json({
  limit: "100kb",
  verify: (request, _response, buffer) => {
    request.rawBody = buffer;
  },
}));

const generalApiLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 180,
  keyPrefix: "api",
  message: "Too many requests. Please slow down and try again.",
});

const authLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  max: 15,
  keyPrefix: "auth",
  message: "Too many sign-in attempts. Please wait a few minutes and try again.",
});

const checkoutLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  max: 25,
  keyPrefix: "checkout",
  message: "Too many payment attempts. Please wait a few minutes and try again.",
});

const otpVerifyLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  max: 10,
  keyPrefix: "otp",
  message: "Too many OTP verification attempts. Please wait a few minutes and try again.",
});

app.get("/health", (_request, response) => {
  response.json({ status: "ok" });
});

app.use("/api", generalApiLimiter);
app.use("/api/auth/login", authLimiter);
app.use("/api/auth/signup", authLimiter);
app.use("/api/orders/checkout", checkoutLimiter);
app.use("/api/orders/:orderId/verify-payment", checkoutLimiter);
app.use("/api/orders/:orderId/verify-pickup", otpVerifyLimiter);

app.use("/api/auth", authRoutes);
app.use("/api/menu", menuRoutes);
app.use("/api/slots", slotRoutes);
app.use("/api/orders", orderRoutes);

app.use("/api", (_request, response) => {
  response.status(404).json({ message: "API endpoint not found" });
});

app.use(globalErrorHandler);

module.exports = app;

const app = require("./app");
const connectToDatabase = require("./database");
const { cleanupStalePendingOrders } = require("./routes/orders");

const port = Number(process.env.PORT || 3000);

async function startServer() {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET environment variable is required");
  }

  if (process.env.NODE_ENV === "production") {
    const missingProductionValues = ["OTP_SECRET", "ALLOWED_ORIGINS", "RAZORPAY_WEBHOOK_SECRET"]
      .filter((name) => !process.env[name]);
    if (missingProductionValues.length > 0) {
      throw new Error(`Missing production environment variables: ${missingProductionValues.join(", ")}`);
    }
  }

  await connectToDatabase();
  await cleanupStalePendingOrders();
  const cleanupTimer = setInterval(() => {
    cleanupStalePendingOrders().catch((error) => console.error("Pending order cleanup failed:", error));
  }, 5 * 60_000);
  if (typeof cleanupTimer.unref === "function") cleanupTimer.unref();
  app.listen(port, () => {
    console.log(`Server is listening on port ${port}`);
  });
}

startServer().catch((error) => {
  console.error("Could not start the server:", error.message);
  process.exitCode = 1;
});

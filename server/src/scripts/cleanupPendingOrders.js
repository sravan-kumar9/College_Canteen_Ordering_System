const connectToDatabase = require("../database");
const { cleanupStalePendingOrders } = require("../routes/orders");

async function main() {
  await connectToDatabase();
  const cancelledCount = await cleanupStalePendingOrders();
  console.log(`Cancelled ${cancelledCount} stale pending order(s)`);
  process.exitCode = 0;
}

main().catch((error) => {
  console.error("Could not clean pending orders:", error.message);
  process.exitCode = 1;
});

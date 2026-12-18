const app = require("./app");
const connectToDatabase = require("./database");

const port = Number(process.env.PORT || 3000);

async function startServer() {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET environment variable is required");
  }

  await connectToDatabase();
  app.listen(port, () => {
    console.log(`Server is listening on port ${port}`);
  });
}

startServer().catch((error) => {
  console.error("Could not start the server:", error.message);
  process.exitCode = 1;
});

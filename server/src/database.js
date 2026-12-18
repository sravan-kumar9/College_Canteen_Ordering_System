const mongoose = require("mongoose");

async function connectToDatabase() {
  const connectionString = process.env.MONGODB_URI;

  if (!connectionString) {
    throw new Error("MONGODB_URI environment variable is required");
  }

  await mongoose.connect(connectionString);
  console.log("Connected to MongoDB");
}

module.exports = connectToDatabase;

const readline = require("node:readline/promises");
const { stdin, stdout } = require("node:process");
const bcrypt = require("bcrypt");
const mongoose = require("mongoose");
const User = require("../models/User");

function askHidden(question) {
  return new Promise((resolve, reject) => {
    if (!stdin.isTTY || typeof stdin.setRawMode !== "function") {
      reject(new Error("Run this command in an interactive terminal to enter the password securely."));
      return;
    }

    let value = "";
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();

    function finish(error) {
      stdin.setRawMode(false);
      stdin.removeListener("data", onData);
      stdout.write("\n");
      if (error) reject(error);
      else resolve(value);
    }

    function onData(chunk) {
      const input = chunk.toString("utf8");
      if (input === "\u0003") {
        finish(new Error("Cancelled."));
      } else if (input === "\r" || input === "\n") {
        finish();
      } else if (input === "\u007f" || input === "\b") {
        value = value.slice(0, -1);
      } else if (!/[\u0000-\u001f\u007f]/.test(input)) {
        value += input;
      }
    }

    stdin.on("data", onData);
  });
}

async function createOwner() {
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI environment variable is required");
  }

  const prompt = readline.createInterface({ input: stdin, output: stdout });
  const name = (await prompt.question("Owner name: ")).trim();
  const email = (await prompt.question("Owner email: ")).trim().toLowerCase();
  prompt.close();

  if (name.length < 2) throw new Error("Name must have at least 2 characters.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address.");

  const password = await askHidden("Password (8+ characters, hidden): ");
  const confirmation = await askHidden("Confirm password (hidden): ");
  if (password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("Password must be 8 or more characters and at most 72 bytes.");
  }
  if (password !== confirmation) throw new Error("Passwords do not match.");

  await mongoose.connect(process.env.MONGODB_URI);
  const passwordHash = await bcrypt.hash(password, 12);
  await User.create({ name, email, passwordHash, role: "canteen" });
  console.log(`Canteen owner account created for ${email}.`);
}

createOwner()
  .catch((error) => {
    console.error("Could not create canteen owner:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  });

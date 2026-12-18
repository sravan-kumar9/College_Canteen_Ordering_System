const express = require("express");
const authRoutes = require("./routes/auth");

const app = express();

app.use(express.json());

app.get("/health", (_request, response) => {
  response.json({ status: "ok" });
});

app.use("/api/auth", authRoutes);

module.exports = app;

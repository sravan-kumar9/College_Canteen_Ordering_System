const express = require("express");
const authRoutes = require("./routes/auth");
const menuRoutes = require("./routes/menu");
const slotRoutes = require("./routes/slots");
const orderRoutes = require("./routes/orders");

const app = express();

app.use(express.json());

app.get("/health", (_request, response) => {
  response.json({ status: "ok" });
});

app.use("/api/auth", authRoutes);
app.use("/api/menu", menuRoutes);
app.use("/api/slots", slotRoutes);
app.use("/api/orders", orderRoutes);

module.exports = app;

const assert = require("node:assert/strict");
const test = require("node:test");
const ordersRouter = require("../src/routes/orders");

test("payment signatures are deterministic and compare safely", () => {
  const signature = ordersRouter.createSignature("order_123", "pay_456", "test-secret");

  assert.equal(signature.length, 64);
  assert.equal(
    ordersRouter.signaturesMatch(signature, ordersRouter.createSignature("order_123", "pay_456", "test-secret")),
    true,
  );
  assert.equal(
    ordersRouter.signaturesMatch(signature, ordersRouter.createSignature("order_123", "pay_999", "test-secret")),
    false,
  );
});

test("order status can only move forward through the kitchen flow", () => {
  assert.equal(ordersRouter.nextOrderStatus("Paid"), "Preparing");
  assert.equal(ordersRouter.nextOrderStatus("Preparing"), "Ready");
  assert.equal(ordersRouter.nextOrderStatus("Ready"), null);
  assert.equal(ordersRouter.nextOrderStatus("Collected"), null);
});

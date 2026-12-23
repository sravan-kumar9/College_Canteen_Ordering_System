const crypto = require("node:crypto");
const express = require("express");
const mongoose = require("mongoose");
const Razorpay = require("razorpay");
const { z } = require("zod");
const MenuItem = require("../models/MenuItem");
const Order = require("../models/Order");
const PickupTokenCounter = require("../models/PickupTokenCounter");
const Slot = require("../models/Slot");
const requireAuth = require("../middleware/requireAuth");
const requireCanteen = require("../middleware/requireCanteen");

const router = express.Router();

class CheckoutError extends Error {
  constructor(message, statusCode = 409) {
    super(message);
    this.statusCode = statusCode;
  }
}

const checkoutSchema = z.object({
  items: z.array(z.object({
    menuItemId: z.string().regex(/^[0-9a-fA-F]{24}$/),
    quantity: z.number().int().min(1).max(20),
  })).min(1).max(30).refine(
    (items) => new Set(items.map((item) => item.menuItemId)).size === items.length,
    "Each menu item can appear only once",
  ),
});

const paymentVerificationSchema = z.object({
  razorpayPaymentId: z.string().min(1).max(100),
  razorpayOrderId: z.string().min(1).max(100),
  razorpaySignature: z.string().regex(/^[a-f0-9]{64}$/i),
});

const orderStatusSchema = z.object({
  status: z.enum(["Preparing", "Ready"]),
});

const pickupOtpSchema = z.object({
  otp: z.string().regex(/^\d{6}$/, "Enter the six-digit pickup OTP"),
});

function getRazorpay() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) return null;
  return { keyId, client: new Razorpay({ key_id: keyId, key_secret: keySecret }) };
}

function getTodayInIndia() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function getCurrentTimeInIndia() {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date());
}

function createSignature(orderId, paymentId, secret) {
  return crypto.createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");
}

function signaturesMatch(expectedSignature, suppliedSignature) {
  const expected = Buffer.from(expectedSignature, "hex");
  const supplied = Buffer.from(suppliedSignature, "hex");
  return expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);
}

function hashPickupOtp(otp) {
  return crypto.createHmac("sha256", process.env.JWT_SECRET).update(otp).digest("hex");
}

async function cancelPendingOrder(orderId, studentId) {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const order = await Order.findOne({ _id: orderId, studentId, status: "Pending" }).session(session);
      if (!order) return;

      for (const item of order.items) {
        await MenuItem.updateOne(
          { _id: item.menuItemId },
          { $inc: { stockQuantity: item.quantity } },
          { session },
        );
      }

      const slotIncrement = { reservedCount: -1 };
      if (order.pickupCounterNumber) {
        slotIncrement[`counterReservedCounts.${order.pickupCounterNumber - 1}`] = -1;
      }
      await Slot.updateOne(
        { _id: order.slotId, reservedCount: { $gt: 0 } },
        { $inc: slotIncrement },
        { session },
      );
      order.status = "Cancelled";
      order.paymentStatus = "cancelled";
      await order.save({ session });
    });
  } finally {
    await session.endSession();
  }
}

async function reserveOrder(studentId, requestedItems) {
  const session = await mongoose.startSession();
  let order;

  try {
    await session.withTransaction(async () => {
      const menuItems = await MenuItem.find({
        _id: { $in: requestedItems.map((item) => item.menuItemId) },
        isAvailable: true,
      }).session(session);
      const menuById = new Map(menuItems.map((item) => [item._id.toString(), item]));

      if (menuById.size !== requestedItems.length) {
        throw new CheckoutError("One or more menu items are no longer available", 409);
      }

      const orderLines = requestedItems.map((requested) => {
        const item = menuById.get(requested.menuItemId);
        if (!item || item.stockQuantity < requested.quantity) {
          throw new CheckoutError(`${item?.name ?? "A menu item"} does not have enough stock`, 409);
        }
        return {
          menuItemId: item._id,
          name: item.name,
          unitPricePaisa: Math.round(item.price * 100),
          quantity: requested.quantity,
        };
      });

      for (const line of orderLines) {
        const result = await MenuItem.updateOne(
          { _id: line.menuItemId, isAvailable: true, stockQuantity: { $gte: line.quantity } },
          { $inc: { stockQuantity: -line.quantity } },
          { session },
        );
        if (result.modifiedCount !== 1) {
          throw new CheckoutError(`${line.name} no longer has enough stock`, 409);
        }
      }

      const slot = await Slot.findOneAndUpdate(
        {
          isFiveMinuteSlot: true,
          isActive: true,
          $or: [
            { serviceDate: { $gt: getTodayInIndia() } },
            { serviceDate: getTodayInIndia(), startTime: { $gt: getCurrentTimeInIndia() } },
          ],
          $expr: {
            $and: [
              { $lt: ["$reservedCount", "$capacity"] },
              { $lt: [{ $min: "$counterReservedCounts" }, "$counterCapacity"] },
            ],
          },
        },
        [{
          $set: {
            counterReservedCounts: {
              $let: {
                vars: { leastIndex: { $indexOfArray: ["$counterReservedCounts", { $min: "$counterReservedCounts" }] } },
                in: {
                  $map: {
                    input: { $range: [0, 3] },
                    as: "counterIndex",
                    in: {
                      $cond: [
                        { $eq: ["$$counterIndex", "$$leastIndex"] },
                        { $add: [{ $arrayElemAt: ["$counterReservedCounts", "$$counterIndex"] }, 1] },
                        { $arrayElemAt: ["$counterReservedCounts", "$$counterIndex"] },
                      ],
                    },
                  },
                },
              },
            },
            reservedCount: { $add: ["$reservedCount", 1] },
            lastAssignedCounterNumber: {
              $add: [{ $indexOfArray: ["$counterReservedCounts", { $min: "$counterReservedCounts" }] }, 1],
            },
          },
        }],
        { new: true, sort: { serviceDate: 1, startTime: 1 }, session },
      );
      if (!slot) throw new CheckoutError("No pickup capacity is available. Please try again later", 409);

      const totalAmountPaisa = orderLines.reduce(
        (total, line) => total + line.unitPricePaisa * line.quantity,
        0,
      );
      const [createdOrder] = await Order.create([{
        studentId,
        items: orderLines,
        totalAmountPaisa,
        slotId: slot._id,
        pickupCounterNumber: slot.lastAssignedCounterNumber,
      }], { session });
      order = createdOrder;
    });
    return order;
  } finally {
    await session.endSession();
  }
}

function transactionUnavailable(error) {
  return error && typeof error.message === "string" &&
    error.message.includes("Transaction numbers are only allowed");
}

router.get("/manage", requireCanteen, async (_request, response) => {
  try {
    const orders = await Order.find({ status: { $in: ["Paid", "Preparing", "Ready", "Collected"] } })
      .sort({ createdAt: -1 })
      .limit(100)
      .select("items totalAmountPaisa status pickupTokenNumber pickupTokenDate pickupCounterNumber createdAt")
      .populate("studentId", "name email")
      .populate("slotId", "serviceDate startTime endTime");
    return response.json({ orders });
  } catch (error) {
    console.error("Loading the order queue failed:", error);
    return response.status(500).json({ message: "Could not load the order queue" });
  }
});

router.patch("/:orderId/status", requireCanteen, async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.orderId)) {
    return response.status(400).json({ message: "Order id is invalid" });
  }

  const result = orderStatusSchema.safeParse(request.body);
  if (!result.success) {
    return response.status(400).json({ message: "Order status is invalid", errors: result.error.flatten().fieldErrors });
  }

  try {
    const order = await Order.findById(request.params.orderId);
    if (!order) return response.status(404).json({ message: "Order was not found" });
    if (order.status === result.data.status) return response.json({ order });

    const currentStatus = order.status;
    const allowedNextStatus = currentStatus === "Paid" ? "Preparing" : currentStatus === "Preparing" ? "Ready" : null;
    if (allowedNextStatus !== result.data.status) {
      return response.status(409).json({ message: "Orders must move from Paid to Preparing, then to Ready" });
    }

    const updatedOrder = await Order.findOneAndUpdate(
      { _id: order._id, status: currentStatus },
      { $set: { status: result.data.status } },
      { new: true },
    );
    if (!updatedOrder) return response.status(409).json({ message: "This order was updated by another staff member" });
    return response.json({ order: updatedOrder });
  } catch (error) {
    console.error("Updating order status failed:", error);
    return response.status(500).json({ message: "Could not update order status" });
  }
});

router.post("/:orderId/verify-pickup", requireCanteen, async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.orderId)) {
    return response.status(400).json({ message: "Order id is invalid" });
  }

  const result = pickupOtpSchema.safeParse(request.body);
  if (!result.success) {
    return response.status(400).json({ message: "Pickup OTP must be six digits", errors: result.error.flatten().fieldErrors });
  }

  try {
    const candidate = await Order.findOne({
      _id: request.params.orderId,
      status: "Ready",
      pickupOtpUsedAt: null,
    }).select("+pickupOtpHash");
    if (!candidate?.pickupOtpHash || !signaturesMatch(candidate.pickupOtpHash, hashPickupOtp(result.data.otp))) {
      return response.status(409).json({ message: "OTP is incorrect, already used, or the order is not ready" });
    }

    const collectedOrder = await Order.findOneAndUpdate(
      {
        _id: candidate._id,
        status: "Ready",
        pickupOtpHash: candidate.pickupOtpHash,
        pickupOtpUsedAt: null,
      },
      { $set: { status: "Collected", pickupOtpUsedAt: new Date() } },
      { new: true },
    ).select("status pickupTokenNumber pickupCounterNumber");
    if (!collectedOrder) {
      return response.status(409).json({ message: "This pickup OTP has already been used" });
    }

    return response.json({ status: collectedOrder.status });
  } catch (error) {
    console.error("Verifying pickup OTP failed:", error);
    return response.status(500).json({ message: "Could not verify the pickup OTP" });
  }
});

router.post("/checkout", requireAuth, async (request, response) => {
  const result = checkoutSchema.safeParse(request.body);
  if (!result.success) {
    return response.status(400).json({ message: "Please check the items in your tray", errors: result.error.flatten().fieldErrors });
  }

  const payment = getRazorpay();
  if (!payment) {
    return response.status(503).json({ message: "Razorpay test keys are not configured on the server" });
  }

  let order;
  try {
    order = await reserveOrder(response.locals.userId, result.data.items);
    const razorpayOrder = await payment.client.orders.create({
      amount: order.totalAmountPaisa,
      currency: "INR",
      receipt: order._id.toString(),
    });
    order.razorpayOrderId = razorpayOrder.id;
    await order.save();

    return response.status(201).json({
      orderId: order._id.toString(),
      razorpayOrderId: razorpayOrder.id,
      keyId: payment.keyId,
      amount: order.totalAmountPaisa,
      currency: "INR",
    });
  } catch (error) {
    if (order) {
      try {
        await cancelPendingOrder(order._id, response.locals.userId);
      } catch (releaseError) {
        console.error("Releasing failed checkout reservation failed:", releaseError);
      }
    }
    if (error instanceof CheckoutError) {
      return response.status(error.statusCode).json({ message: error.message });
    }
    if (transactionUnavailable(error)) {
      return response.status(503).json({ message: "Checkout requires MongoDB Atlas or a replica-set database" });
    }
    console.error("Starting checkout failed:", error);
    return response.status(500).json({ message: "Could not start checkout" });
  }
});

router.post("/:orderId/verify-payment", requireAuth, async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.orderId)) {
    return response.status(400).json({ message: "Order id is invalid" });
  }

  const result = paymentVerificationSchema.safeParse(request.body);
  if (!result.success) {
    return response.status(400).json({ message: "Payment verification details are invalid" });
  }

  const payment = getRazorpay();
  if (!payment) {
    return response.status(503).json({ message: "Razorpay test keys are not configured on the server" });
  }

  try {
    const order = await Order.findOne({ _id: request.params.orderId, studentId: response.locals.userId });
    if (!order) return response.status(404).json({ message: "Order was not found" });

    if (order.status === "Paid" && order.razorpayPaymentId === result.data.razorpayPaymentId) {
      const slot = await Slot.findById(order.slotId).select("serviceDate startTime endTime");
      return response.json({
        status: order.status,
        pickupToken: order.pickupTokenNumber ? `VB-${String(order.pickupTokenNumber).padStart(3, "0")}` : undefined,
        counterNumber: order.pickupCounterNumber,
        slot,
        message: "Payment was already confirmed. The pickup OTP was returned only with the original confirmation.",
      });
    }
    if (order.status !== "Pending" || order.razorpayOrderId !== result.data.razorpayOrderId) {
      return response.status(409).json({ message: "This payment does not match a pending order" });
    }

    const expectedSignature = createSignature(
      order.razorpayOrderId,
      result.data.razorpayPaymentId,
      process.env.RAZORPAY_KEY_SECRET,
    );
    if (!signaturesMatch(expectedSignature, result.data.razorpaySignature)) {
      return response.status(400).json({ message: "Payment signature could not be verified" });
    }

    const razorpayPayment = await payment.client.payments.fetch(result.data.razorpayPaymentId);
    if (
      razorpayPayment.order_id !== order.razorpayOrderId ||
      razorpayPayment.amount !== order.totalAmountPaisa ||
      razorpayPayment.currency !== "INR" ||
      razorpayPayment.status !== "captured"
    ) {
      return response.status(409).json({ message: "Payment has not been captured yet" });
    }

    const pickupOtp = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
    let pickupTokenNumber;
    let confirmedInThisRequest = false;
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const currentOrder = await Order.findOne({ _id: order._id, studentId: response.locals.userId }).session(session);
        if (!currentOrder) throw new CheckoutError("Order was not found", 404);
        if (currentOrder.status === "Paid" && currentOrder.razorpayPaymentId === result.data.razorpayPaymentId) return;
        if (currentOrder.status !== "Pending") throw new CheckoutError("Order is no longer pending", 409);

        const pickupTokenDate = getTodayInIndia();
        const tokenCounter = await PickupTokenCounter.findOneAndUpdate(
          { serviceDate: pickupTokenDate },
          { $inc: { sequence: 1 } },
          { new: true, upsert: true, setDefaultsOnInsert: true, session },
        );
        pickupTokenNumber = tokenCounter.sequence;

        currentOrder.status = "Paid";
        currentOrder.paymentStatus = "captured";
        currentOrder.razorpayPaymentId = result.data.razorpayPaymentId;
        currentOrder.pickupTokenNumber = tokenCounter.sequence;
        currentOrder.pickupTokenDate = pickupTokenDate;
        currentOrder.pickupOtpHash = hashPickupOtp(pickupOtp);
        currentOrder.pickupOtpUsedAt = undefined;
        await currentOrder.save({ session });
        confirmedInThisRequest = true;
      });
    } finally {
      await session.endSession();
    }

    const slot = await Slot.findById(order.slotId).select("serviceDate startTime endTime");
    if (!confirmedInThisRequest || !pickupTokenNumber) {
      const confirmedOrder = await Order.findById(order._id).select("pickupTokenNumber");
      return response.json({
        status: "Paid",
        pickupToken: confirmedOrder?.pickupTokenNumber
          ? `VB-${String(confirmedOrder.pickupTokenNumber).padStart(3, "0")}`
          : undefined,
        counterNumber: order.pickupCounterNumber,
        slot,
        message: "Payment was already confirmed. The pickup OTP was returned only with the original confirmation.",
      });
    }
    return response.json({
      status: "Paid",
      pickupToken: `VB-${String(pickupTokenNumber).padStart(3, "0")}`,
      pickupOtp,
      counterNumber: order.pickupCounterNumber,
      slot,
    });
  } catch (error) {
    if (error instanceof CheckoutError) {
      return response.status(error.statusCode).json({ message: error.message });
    }
    if (transactionUnavailable(error)) {
      return response.status(503).json({ message: "Payment confirmation requires MongoDB Atlas or a replica-set database" });
    }
    console.error("Verifying payment failed:", error);
    return response.status(500).json({ message: "Could not verify payment" });
  }
});

router.post("/:orderId/cancel", requireAuth, async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.orderId)) {
    return response.status(400).json({ message: "Order id is invalid" });
  }

  try {
    await cancelPendingOrder(request.params.orderId, response.locals.userId);
    return response.json({ message: "Pending checkout reservation released" });
  } catch (error) {
    if (transactionUnavailable(error)) {
      return response.status(503).json({ message: "Checkout cancellation requires MongoDB Atlas or a replica-set database" });
    }
    console.error("Cancelling checkout failed:", error);
    return response.status(500).json({ message: "Could not cancel checkout" });
  }
});

module.exports = router;

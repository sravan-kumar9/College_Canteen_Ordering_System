const mongoose = require("mongoose");

const orderItemSchema = new mongoose.Schema(
  {
    menuItemId: { type: mongoose.Schema.Types.ObjectId, ref: "MenuItem", required: true },
    name: { type: String, required: true },
    unitPricePaisa: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1, validate: Number.isInteger },
  },
  { _id: false },
);

const orderSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    items: { type: [orderItemSchema], required: true, validate: (items) => items.length > 0 },
    totalAmountPaisa: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: ["Pending", "Paid", "Preparing", "Ready", "Collected", "Cancelled"],
      required: true,
      default: "Pending",
    },
    paymentStatus: {
      type: String,
      enum: ["pending", "captured", "failed", "cancelled"],
      required: true,
      default: "pending",
    },
    slotId: { type: mongoose.Schema.Types.ObjectId, ref: "Slot", required: true },
    pickupTokenNumber: { type: Number, min: 1 },
    pickupTokenDate: { type: String },
    pickupCounterNumber: { type: Number, min: 1, max: 3 },
    pickupOtpHash: { type: String, select: false },
    pickupOtpUsedAt: { type: Date },
    razorpayOrderId: { type: String, unique: true, sparse: true },
    razorpayPaymentId: { type: String, unique: true, sparse: true },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Order", orderSchema);

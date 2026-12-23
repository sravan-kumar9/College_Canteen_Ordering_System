const mongoose = require("mongoose");

const slotSchema = new mongoose.Schema(
  {
    serviceDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    startTime: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
    endTime: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
    capacity: { type: Number, required: true, min: 1, max: 1000, validate: Number.isInteger },
    counterCapacity: { type: Number, required: true, min: 1, max: 10, default: 10, validate: Number.isInteger },
    counterReservedCounts: {
      type: [Number],
      required: true,
      default: () => [0, 0, 0],
      validate: (counts) => counts.length === 3 && counts.every(Number.isInteger),
    },
    isFiveMinuteSlot: { type: Boolean, required: true, default: false },
    lastAssignedCounterNumber: { type: Number, min: 1, max: 3 },
    reservedCount: { type: Number, required: true, default: 0, min: 0, validate: Number.isInteger },
    isActive: { type: Boolean, required: true, default: true },
  },
  { timestamps: true },
);

slotSchema.index({ serviceDate: 1, startTime: 1, endTime: 1 }, { unique: true });

module.exports = mongoose.model("Slot", slotSchema);

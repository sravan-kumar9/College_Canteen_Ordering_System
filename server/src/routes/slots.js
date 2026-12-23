const express = require("express");
const mongoose = require("mongoose");
const { z } = require("zod");
const Slot = require("../models/Slot");
const requireCanteen = require("../middleware/requireCanteen");

const router = express.Router();
const counterCount = 3;
const pickupWindows = new Set(["12:30-13:45", "15:20-16:30"]);

const createSlotSchema = z.object({
  serviceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  endTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  capacity: z.number().int().min(1).max(10),
}).refine((slot) => slot.endTime > slot.startTime, {
  path: ["endTime"],
  message: "End time must be after start time",
}).refine((slot) => pickupWindows.has(`${slot.startTime}-${slot.endTime}`), {
  path: ["startTime"],
  message: "Choose one of the fixed pickup windows",
});

const updateSlotSchema = z.object({
  counterCapacity: z.number().int().min(1).max(10).optional(),
  isActive: z.boolean().optional(),
}).refine((slot) => Object.keys(slot).length > 0, "At least one slot field is required");

router.get("/manage", requireCanteen, async (_request, response) => {
  try {
    const slots = await Slot.find({ isFiveMinuteSlot: true }).sort({ serviceDate: 1, startTime: 1 });
    return response.json({ slots });
  } catch (error) {
    console.error("Loading pickup slots failed:", error);
    return response.status(500).json({ message: "Could not load pickup slots" });
  }
});

router.post("/", requireCanteen, async (request, response) => {
  const result = createSlotSchema.safeParse(request.body);
  if (!result.success) {
    return response.status(400).json({ message: "Please check the pickup slot details", errors: result.error.flatten().fieldErrors });
  }

  try {
    const { serviceDate, startTime, endTime, capacity: counterCapacity } = result.data;
    const existingSlot = await Slot.findOne({ isFiveMinuteSlot: true, serviceDate, startTime: { $gte: startTime, $lt: endTime } });
    if (existingSlot) return response.status(409).json({ message: "Pickup slots already exist for that date and window" });

    const slots = [];
    let currentTime = startTime;
    while (currentTime < endTime) {
      const [hour, minute] = currentTime.split(":").map(Number);
      const nextMinute = hour * 60 + minute + 5;
      const nextTime = `${String(Math.floor(nextMinute / 60)).padStart(2, "0")}:${String(nextMinute % 60).padStart(2, "0")}`;
      slots.push({
        serviceDate,
        startTime: currentTime,
        endTime: nextTime,
        counterCapacity,
        capacity: counterCount * counterCapacity,
        counterReservedCounts: [0, 0, 0],
        isFiveMinuteSlot: true,
      });
      currentTime = nextTime;
    }

    const createdSlots = await Slot.insertMany(slots);
    return response.status(201).json({ slotsCreated: createdSlots.length });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) {
      return response.status(409).json({ message: "That pickup window already exists" });
    }
    console.error("Creating pickup slot failed:", error);
    return response.status(500).json({ message: "Could not create pickup slot" });
  }
});

router.patch("/:id", requireCanteen, async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) {
    return response.status(400).json({ message: "Pickup slot id is invalid" });
  }

  const result = updateSlotSchema.safeParse(request.body);
  if (!result.success) {
    return response.status(400).json({ message: "Please check the pickup slot details", errors: result.error.flatten().fieldErrors });
  }

  try {
    const slot = await Slot.findById(request.params.id);
    if (!slot) return response.status(404).json({ message: "Pickup slot was not found" });
    if (result.data.counterCapacity !== undefined && slot.counterReservedCounts.some((count) => count > result.data.counterCapacity)) {
      return response.status(409).json({ message: "Capacity cannot be lower than orders already assigned to a counter" });
    }

    if (result.data.counterCapacity !== undefined) {
      slot.counterCapacity = result.data.counterCapacity;
      slot.capacity = counterCount * result.data.counterCapacity;
    }
    if (result.data.isActive !== undefined) slot.isActive = result.data.isActive;
    await slot.save();
    return response.json({ slot });
  } catch (error) {
    console.error("Updating pickup slot failed:", error);
    return response.status(500).json({ message: "Could not update pickup slot" });
  }
});

module.exports = router;

const express = require("express");
const mongoose = require("mongoose");
const { z } = require("zod");
const MenuItem = require("../models/MenuItem");
const requireCanteen = require("../middleware/requireCanteen");

const router = express.Router();
const menuItemFields = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(300).optional(),
  price: z.number().finite().min(0),
  stockQuantity: z.number().int().min(0),
  category: z.enum(["tiffins", "lunch", "puffs-snacks", "drinks"]),
  dietaryType: z.enum(["Veg", "Egg", "Non-Veg"]).optional(),
  imageUrl: z
    .string()
    .trim()
    .url()
    .refine((value) => /^https?:\/\//i.test(value), "Image URL must start with http:// or https://")
    .optional()
    .or(z.literal("")),
  isAvailable: z.boolean().default(true),
});
const menuItemSchema = menuItemFields.superRefine((item, context) => {
  if (item.category === "drinks" && item.dietaryType) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["dietaryType"], message: "Drinks do not use a dietary type" });
  }
  if (item.category !== "drinks" && !item.dietaryType) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["dietaryType"], message: "Choose a dietary type" });
  }
});
const menuItemUpdateSchema = menuItemFields.partial().refine(
  (item) => Object.keys(item).length > 0,
  "At least one menu field is required",
);

router.get("/", async (_request, response) => {
  try {
    const items = await MenuItem.find({ isAvailable: true })
      .sort({ category: 1, name: 1 })
      .select("name description price stockQuantity category dietaryType imageUrl isAvailable");

    return response.json({ items });
  } catch (error) {
    console.error("Loading menu failed:", error);
    return response.status(500).json({ message: "Could not load the menu" });
  }
});

router.get("/manage", requireCanteen, async (_request, response) => {
  try {
    const items = await MenuItem.find().sort({ category: 1, name: 1 });
    return response.json({ items });
  } catch (error) {
    console.error("Loading owner menu failed:", error);
    return response.status(500).json({ message: "Could not load menu items" });
  }
});

router.post("/", requireCanteen, async (request, response) => {
  const result = menuItemSchema.safeParse(request.body);
  if (!result.success) {
    return response.status(400).json({ message: "Please check the menu item details", errors: result.error.flatten().fieldErrors });
  }

  try {
    const item = await MenuItem.create(result.data);
    return response.status(201).json({ item });
  } catch (error) {
    console.error("Creating menu item failed:", error);
    return response.status(500).json({ message: "Could not create menu item" });
  }
});

router.patch("/:id", requireCanteen, async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) {
    return response.status(400).json({ message: "Menu item id is invalid" });
  }

  const result = menuItemUpdateSchema.safeParse(request.body);
  if (!result.success) {
    return response.status(400).json({ message: "Please check the menu item details", errors: result.error.flatten().fieldErrors });
  }

  try {
    const item = await MenuItem.findById(request.params.id);

    if (!item) {
      return response.status(404).json({ message: "Menu item was not found" });
    }

    item.set(result.data);
    if (item.category === "drinks") {
      item.dietaryType = undefined;
    } else if (!item.dietaryType) {
      return response.status(400).json({
        message: "Choose a dietary type",
        errors: { dietaryType: ["Choose a dietary type"] },
      });
    }
    await item.save();

    return response.json({ item });
  } catch (error) {
    console.error("Updating menu item failed:", error);
    return response.status(500).json({ message: "Could not update menu item" });
  }
});

router.delete("/:id", requireCanteen, async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) {
    return response.status(400).json({ message: "Menu item id is invalid" });
  }

  try {
    const item = await MenuItem.findByIdAndDelete(request.params.id);
    if (!item) return response.status(404).json({ message: "Menu item was not found" });
    return response.json({ message: "Menu item deleted" });
  } catch (error) {
    console.error("Deleting menu item failed:", error);
    return response.status(500).json({ message: "Could not delete menu item" });
  }
});

module.exports = router;

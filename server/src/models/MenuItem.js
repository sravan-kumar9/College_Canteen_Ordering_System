const mongoose = require("mongoose");

const menuItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true, maxlength: 300 },
    price: { type: Number, required: true, min: 0 },
    stockQuantity: { type: Number, required: true, min: 0, default: 0 },
    category: {
      type: String,
      enum: ["tiffins", "lunch", "puffs-snacks", "drinks"],
      required: true,
    },
    dietaryType: {
      type: String,
      enum: ["Veg", "Egg", "Non-Veg"],
      required: function () {
        return this.category !== "drinks";
      },
    },
    imageUrl: { type: String, trim: true },
    isAvailable: { type: Boolean, default: true },
  },
  { timestamps: true },
);

module.exports = mongoose.model("MenuItem", menuItemSchema);

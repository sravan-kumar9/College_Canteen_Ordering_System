const express = require("express");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { z } = require("zod");
const User = require("../models/User");
const requireAuth = require("../middleware/requireAuth");

const router = express.Router();

const signupSchema = z.object({
  name: z.string().trim().min(2, "Name must have at least 2 characters").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z
    .string()
    .min(8, "Password must have at least 8 characters")
    .refine(
      (password) => Buffer.byteLength(password, "utf8") <= 72,
      "Password must be 72 bytes or fewer",
    ),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

function createToken(user) {
  return jwt.sign({ role: user.role }, process.env.JWT_SECRET, {
    subject: user._id.toString(),
    expiresIn: "24h",
  });
}

function publicUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

function isDuplicateEmailError(error) {
  return error && typeof error === "object" && "code" in error && error.code === 11000;
}

router.post("/signup", async (request, response) => {
  const result = signupSchema.safeParse(request.body);

  if (!result.success) {
    return response.status(400).json({
      message: "Please check the signup details",
      errors: result.error.flatten().fieldErrors,
    });
  }

  try {
    const { name, email, password } = result.data;
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({
      name,
      email,
      passwordHash,
      role: "student",
    });

    return response.status(201).json({
      message: "Student account created",
      token: createToken(user),
      user: publicUser(user),
    });
  } catch (error) {
    if (isDuplicateEmailError(error)) {
      return response.status(409).json({ message: "An account with that email already exists" });
    }

    console.error("Signup failed:", error);
    return response.status(500).json({ message: "Could not create the account" });
  }
});

router.post("/login", async (request, response) => {
  const result = loginSchema.safeParse(request.body);

  if (!result.success) {
    return response.status(400).json({
      message: "Please check the login details",
      errors: result.error.flatten().fieldErrors,
    });
  }

  try {
    const { email, password } = result.data;
    const user = await User.findOne({ email }).select("+passwordHash");

    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return response.status(401).json({ message: "Email or password is incorrect" });
    }

    return response.json({
      message: "Signed in successfully",
      token: createToken(user),
      user: publicUser(user),
    });
  } catch (error) {
    console.error("Login failed:", error);
    return response.status(500).json({ message: "Could not sign in" });
  }
});

router.get("/me", requireAuth, async (_request, response) => {
  try {
    const user = await User.findById(response.locals.userId).select("name email role");

    if (!user) {
      return response.status(404).json({ message: "Student account was not found" });
    }

    return response.json({ user: publicUser(user) });
  } catch (error) {
    console.error("Loading signed-in student failed:", error);
    return response.status(500).json({ message: "Could not load the student account" });
  }
});

module.exports = router;

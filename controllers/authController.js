import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { getContainers } from "../config/db.js";
import { getSecret } from "../config/secrets.js";
import { logActivity } from "../utils/activityLogger.js";
import { createDocumentId, getUserDocumentId } from "../utils/identity.js";
import { isObjectBody } from "../utils/validation.js";

const publicUser = ({ id, name, email, created_at }) => ({
  id,
  name,
  email,
  created_at,
});

const generateToken = (userId) =>
  jwt.sign({ id: userId }, getSecret("JWT-SECRET"), {
    expiresIn: process.env.JWT_EXPIRES_IN || "1d",
    algorithm: "HS256",
  });

export const signup = async (req, res, next) => {
  try {
    if (!isObjectBody(req.body)) {
      return res.status(400).json({
        message: "A valid signup request body is required",
      });
    }

    const { name, email, password } = req.body;
    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string" ||
      !name.trim() ||
      !email.trim()
    ) {
      return res.status(400).json({
        message: "Name, email and password are required",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (
      name.trim().length > 100 ||
      normalizedEmail.length > 255 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
    ) {
      return res.status(400).json({
        message: "Invalid name or email address",
      });
    }
    if (
      password.length < 8 ||
      Buffer.byteLength(password, "utf8") > 72
    ) {
      return res.status(400).json({
        message: "Password must be at least 8 characters and at most 72 bytes",
      });
    }

    const user = {
      id: getUserDocumentId(normalizedEmail),
      name: name.trim(),
      email: normalizedEmail,
      password_hash: await bcrypt.hash(password, 12),
      created_at: new Date().toISOString(),
      activities: [
        {
          id: createDocumentId(),
          action: "Account created",
          created_at: new Date().toISOString(),
        },
      ],
    };

    try {
      await getContainers().users.items.create(user);
    } catch (error) {
      if (error.statusCode === 409) {
        return res.status(409).json({
          message: "Email is already registered",
        });
      }
      throw error;
    }

    return res.status(201).json({
      message: "Account created successfully",
      token: generateToken(user.id),
      user: publicUser(user),
    });
  } catch (error) {
    return next(error);
  }
};

export const login = async (req, res, next) => {
  try {
    if (!isObjectBody(req.body)) {
      return res.status(400).json({
        message: "A valid login request body is required",
      });
    }

    const { email, password } = req.body;
    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password ||
      Buffer.byteLength(password, "utf8") > 72
    ) {
      return res.status(400).json({
        message: "Valid email and password are required",
      });
    }

    const id = getUserDocumentId(email);
    let user;
    try {
      ({ resource: user } = await getContainers().users.item(id, id).read());
    } catch (error) {
      if (error.statusCode !== 404) {
        throw error;
      }
    }

    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    const token = generateToken(user.id);
    await logActivity(user.id, "User logged in");

    return res.status(200).json({
      message: "Login successful",
      token,
      user: publicUser(user),
    });
  } catch (error) {
    return next(error);
  }
};

export const getMe = async (req, res, next) => {
  try {
    let user;
    try {
      ({ resource: user } = await getContainers()
        .users.item(req.user.id, req.user.id)
        .read());
    } catch (error) {
      if (error.statusCode !== 404) {
        throw error;
      }
    }

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    return res.status(200).json({ user: publicUser(user) });
  } catch (error) {
    return next(error);
  }
};

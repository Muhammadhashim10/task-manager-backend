
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import os from "node:os";
import pool, { testConnection } from "./config/db.js";
import authRoutes from "./routes/authRoutes.js";
import projectRoutes from "./routes/projectRoutes.js";
import taskRoutes from "./routes/taskRoutes.js";
import activityRoutes from "./routes/activityRoutes.js";
import {
  errorHandler,
  notFoundHandler,
} from "./middleware/errorMiddleware.js";
dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Security middleware
app.use(helmet());

// CORS configuration
const allowedOrigins = (
  process.env.CLIENT_URL || "http://localhost:5173"
)
  .split(",")
  .map((origin) => origin.trim());

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      const error = new Error("Origin not allowed by CORS");
      error.code = "CORS_ORIGIN_NOT_ALLOWED";
      callback(error);
    },
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

// Parse incoming requests
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: true }));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: "Too many requests. Please try again later.",
  },
});

app.use("/api", limiter);

// Root endpoint
app.get("/", (req, res) => {
  res.json({
    message: "TaskFlow Backend API is running",
    version: "1.0.0",
    status: "online",
  });
});

// Temporary health endpoint

app.get("/api/health", async (req, res) => {
  let databaseStatus = false;

  try {
    await pool.query("SELECT 1");
    databaseStatus = true;
  } catch (error) {
    console.error(
      "Database health check failed:",
      error.message
    );
  }

  res.status(databaseStatus ? 200 : 503).json({
    online: true,
    server: os.hostname(),
    database: databaseStatus,
    environment: process.env.NODE_ENV || "development",
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

// Authentication routes
app.use("/api/auth", authRoutes);
app.use("/api/projects", projectRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/activity", activityRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

app.listen(PORT, "0.0.0.0", async () => {
  console.log("-----------------------------------");
  console.log("TaskFlow Backend Server");
  console.log("-----------------------------------");
  console.log(`Port: ${PORT}`);
  console.log(`Environment: ${process.env.NODE_ENV}`);
  console.log(`Server: ${os.hostname()}`);
  console.log(`URL: http://localhost:${PORT}`);

  await testConnection();

  console.log("-----------------------------------");
});

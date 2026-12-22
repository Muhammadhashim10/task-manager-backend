import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { pathToFileURL } from "node:url";
import { checkCosmosConnection, initializeDatabase } from "./config/db.js";
import {
  initializeSecrets,
  isKeyVaultInitialized,
} from "./config/secrets.js";
import authRoutes from "./routes/authRoutes.js";
import projectRoutes from "./routes/projectRoutes.js";
import taskRoutes from "./routes/taskRoutes.js";
import activityRoutes from "./routes/activityRoutes.js";
import {
  errorHandler,
  notFoundHandler,
} from "./middleware/errorMiddleware.js";

const app = express();
const PORT = Number(process.env.PORT || 3000);

const getAllowedOrigins = () => {
  const configuredOrigins = process.env.FRONTEND_URL;
  if (!configuredOrigins && process.env.NODE_ENV === "production") {
    throw new Error("FRONTEND_URL must be configured in production");
  }

  const origins = (configuredOrigins || "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean)
    .map((origin) => {
      const parsed = new URL(origin);
      if (!["http:", "https:"].includes(parsed.protocol)) {
        throw new Error("FRONTEND_URL must contain HTTP(S) origins");
      }
      return parsed.origin;
    });

  if (origins.length === 0) {
    throw new Error("At least one FRONTEND_URL origin is required");
  }
  return origins;
};

app.set("trust proxy", 1);
app.use(helmet());
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || getAllowedOrigins().includes(origin)) {
        return callback(null, true);
      }

      const error = new Error("Origin not allowed by CORS");
      error.code = "CORS_ORIGIN_NOT_ALLOWED";
      return callback(error);
    },
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: true }));
app.use(
  "/api",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: "Too many requests. Please try again later." },
  })
);

app.get("/", (req, res) => {
  res.json({
    message: "TaskFlow Backend API is running",
    version: "1.0.0",
    status: "online",
  });
});

app.get("/api/health", async (req, res) => {
  let cosmosDb = false;
  try {
    cosmosDb = await checkCosmosConnection();
  } catch {
    cosmosDb = false;
  }

  const keyVault = isKeyVaultInitialized();
  const online = cosmosDb && keyVault;
  return res.status(online ? 200 : 503).json({
    online: true,
    cosmosDb,
    keyVault,
    environment: process.env.NODE_ENV || "development",
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/projects", projectRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/activity", activityRoutes);
app.use(notFoundHandler);
app.use(errorHandler);

export const startServer = async () => {
  if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
    throw new Error("PORT must be a valid TCP port");
  }

  getAllowedOrigins();
  await initializeSecrets();
  initializeDatabase();

  return app.listen(PORT, "0.0.0.0", () => {
    console.log(`TaskFlow API listening on port ${PORT}`);
  });
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startServer().catch(() => {
    console.error(
      "Application startup failed. Check Key Vault access and bootstrap configuration."
    );
    process.exitCode = 1;
  });
}

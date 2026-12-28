
import "dotenv/config";

import express from "express";
import mongoose from "mongoose";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import jwt from "jsonwebtoken";
import { createServer } from "http";
import { Server } from "socket.io";

import { logger } from "./utils/logger.js";

import {
  apiLimiter,
  authLimiter,
} from "./middleware/rateLimiter.js";

import { errorHandler } from "./middleware/errorMiddleware.js";
import { protect } from "./middleware/authMiddleware.js";

import User from "./models/User.js";
import Driver from "./models/Driver.js";
import EmergencyRequest from "./models/EmergencyRequest.js";

import authRoutes from "./routes/authRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import driverRoutes from "./routes/driverRoutes.js";
import requestRoutes from "./routes/requestRoutes.js";

import {
  processExpiredDriverOffers,
} from "./controllers/requestController.js";

import {
  getAIServiceStatus,
} from "./services/ai.service.js";

import driverApplicationRoutes from "./routes/driverApplicationRoutes.js";
// ==========================================
// EXPRESS AND HTTP SERVER
// ==========================================

const app = express();
const httpServer = createServer(app);

const PORT = Number(process.env.PORT || 5000);

const DISPATCH_WORKER_INTERVAL_MS = 5000;

// ==========================================
// CORS CONFIGURATION
// ==========================================

const allowedOrigins = (
  process.env.CLIENT_ORIGINS ||
  "http://localhost:5173,http://localhost:5174"
)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const corsOptions = {
  origin(origin, callback) {
    // Allow requests without an Origin header,
    // for example server-to-server requests.
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    const error = new Error(
      "Origin is not allowed by CORS"
    );

    error.statusCode = 403;

    return callback(error);
  },

  credentials: true,

  methods: [
    "GET",
    "POST",
    "PATCH",
    "PUT",
    "DELETE",
    "OPTIONS",
  ],
};

// ==========================================
// EXPRESS MIDDLEWARE
// ==========================================

app.use(
  helmet({
    contentSecurityPolicy: false,
  })
);

app.use(cors(corsOptions));

app.use(
  express.json({
    limit: "1mb",
  })
);

app.use(
  express.urlencoded({
    extended: true,
    limit: "1mb",
  })
);

app.use(
  morgan(
    process.env.NODE_ENV === "production"
      ? "combined"
      : "dev"
  )
);

// ==========================================
// API RATE LIMITING
// ==========================================

app.use("/api", apiLimiter);
app.use("/api/auth", authLimiter);

// ==========================================
// SOCKET.IO INITIALIZATION
// ==========================================

const io = new Server(httpServer, {
  cors: corsOptions,

  transports: [
    "websocket",
    "polling",
  ],

  pingTimeout: 20000,
  pingInterval: 25000,
});

// Make Socket.IO available to Express controllers.
app.set("io", io);

// Make Socket.IO available to the dispatch worker.
globalThis.__ambulanceIO = io;

// ==========================================
// SOCKET ROOM HELPERS
// ==========================================

const userRoom = (userId) =>
  `user:${userId}`;

const driverRoom = (driverId) =>
  `driver:${driverId}`;

const ADMIN_ROOM = "admin";

// ==========================================
// SOCKET.IO JWT AUTHENTICATION
// ==========================================

io.use(async (socket, next) => {
  try {
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.authorization?.replace(
        /^Bearer\s+/i,
        ""
      );

    if (!token) {
      return next(
        new Error("Authentication required")
      );
    }

    if (!process.env.JWT_SECRET) {
      return next(
        new Error(
          "Server authentication configuration error"
        )
      );
    }

    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET
    );

    if (!decoded.id || !decoded.role) {
      return next(
        new Error("Invalid authentication token")
      );
    }

    const user = await User.findById(decoded.id)
      .select("_id name email role isActive");

    if (!user) {
      return next(
        new Error("Authenticated user not found")
      );
    }

    if (user.isActive === false) {
      return next(
        new Error("Account is deactivated")
      );
    }

    // Always verify the current database role.
    if (decoded.role !== user.role) {
      return next(
        new Error(
          "Account permissions have changed"
        )
      );
    }

    socket.data.user = {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
    };

    // ======================================
    // DRIVER APPROVAL VERIFICATION
    // ======================================

    if (user.role === "DRIVER") {
      const driver = await Driver.findOne({
        user: user._id,
      }).select("_id approvalStatus");

      if (!driver) {
        return next(
          new Error("Driver profile not found")
        );
      }

      socket.data.driverId =
        driver._id.toString();

      socket.data.driverApprovalStatus =
        driver.approvalStatus;
    }

    return next();
  } catch (error) {
    logger.error(
      `Socket authentication failed: ${error.message}`
    );

    return next(
      new Error("Invalid socket authentication")
    );
  }
});

// ==========================================
// AUTHENTICATED SOCKET CONNECTION
// ==========================================

io.on("connection", (socket) => {
  const user = socket.data.user;

  if (!user) {
    socket.disconnect(true);
    return;
  }

  const userId = user.id;

  logger.info(
    `Socket connected: ${socket.id}, role: ${user.role}`
  );

  // Every authenticated user joins their own room.
  socket.join(userRoom(userId));

  // Admin room.
  if (user.role === "ADMIN") {
    socket.join(ADMIN_ROOM);
  }

  // Only approved drivers join operational rooms.
  if (
    user.role === "DRIVER" &&
    socket.data.driverApprovalStatus === "APPROVED" &&
    socket.data.driverId
  ) {
    socket.join(
      driverRoom(socket.data.driverId)
    );
  }

  socket.on("disconnect", (reason) => {
    logger.info(
      `Socket disconnected: ${socket.id}, reason: ${reason}`
    );
  });
});

// ==========================================
// SOCKET EMISSION HELPERS
// ==========================================

export const emitDriverLocation = async ({
  requestId,
  driverId,
  latitude,
  longitude,
}) => {
  try {
    if (
      !requestId ||
      !driverId ||
      !Number.isFinite(Number(latitude)) ||
      !Number.isFinite(Number(longitude))
    ) {
      return false;
    }

    const lat = Number(latitude);
    const lng = Number(longitude);

    if (
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return false;
    }

    const emergencyRequest =
      await EmergencyRequest.findById(requestId)
        .select("userId assignedDriverId");

    if (!emergencyRequest) {
      return false;
    }

    const ownerId = emergencyRequest.userId;

    const assignedDriverId =
      emergencyRequest.assignedDriverId;

    // Only the currently assigned driver can publish
    // a location update for this request.
    if (
      !ownerId ||
      !assignedDriverId ||
      String(assignedDriverId) !== String(driverId)
    ) {
      return false;
    }

    const payload = {
      requestId: String(requestId),
      driverId: String(driverId),

      latitude: lat,
      longitude: lng,

      coordinates: [
        lng,
        lat,
      ],

      timestamp: new Date().toISOString(),
    };

    // Send location only to the request owner.
    io.to(userRoom(String(ownerId))).emit(
      "location_update",
      payload
    );

    // Send location to administrators.
    io.to(ADMIN_ROOM).emit(
      "location_update",
      payload
    );

    return true;
  } catch (error) {
    logger.error(
      `Driver location emission failed: ${error.message}`
    );

    return false;
  }
};

// ==========================================
// HEALTH CHECK
// ==========================================

app.get("/api/health", (_req, res) => {
  const aiStatus = getAIServiceStatus();

  return res.status(200).json({
    success: true,

    service: "lifeline-api",

    database:
      mongoose.connection.readyState === 1
        ? "connected"
        : "disconnected",

    socket: "running",

    ai: {
      provider: aiStatus.provider,
      status: aiStatus.status,
      available: aiStatus.available,
    },

    timestamp: new Date().toISOString(),
  });
});

// ==========================================
// PROTECTED ROUTE
// ==========================================

app.get(
  "/api/protected",
  protect,
  (req, res) => {
    return res.status(200).json({
      success: true,

      user: {
        id: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role,
      },
    });
  }
);

// ==========================================
// API ROUTES
// ==========================================

app.use("/api/auth", authRoutes);

app.use("/api/admin", adminRoutes);

app.use(
  "/api/driver-applications",
  driverApplicationRoutes
);

app.use("/api/drivers", driverRoutes);

app.use("/api/requests", requestRoutes);

// ==========================================
// ROOT ROUTE
// ==========================================

app.get("/", (_req, res) => {
  return res.status(200).send(
    "LifeLine Ambulance Dispatch API is running"
  );
});

// ==========================================
// 404 HANDLER
// ==========================================

app.use((_req, res) => {
  return res.status(404).json({
    success: false,
    message: "Route not found",
  });
});

// ==========================================
// GLOBAL ERROR HANDLER
// ==========================================

app.use(errorHandler);

// ==========================================
// DATABASE AND SERVER STARTUP
// ==========================================

let dispatchWorkerTimer = null;
let dispatchWorkerRunning = null;

let shuttingDown = false;
let serverStarted = false;

// ==========================================
// DISPATCH WORKER
// ==========================================

// Schedule the next worker execution only after
// the current execution has completed.
// This prevents overlapping worker executions.

const scheduleDispatchWorker = () => {
  if (shuttingDown) return;

  if (dispatchWorkerTimer) {
    clearTimeout(dispatchWorkerTimer);
  }

  dispatchWorkerTimer = setTimeout(
    runDispatchWorker,
    DISPATCH_WORKER_INTERVAL_MS
  );
};

const runDispatchWorker = async () => {
  dispatchWorkerTimer = null;

  if (shuttingDown) return;

  dispatchWorkerRunning = (async () => {
    try {
      await processExpiredDriverOffers();
    } catch (error) {
      logger.error(
        `Dispatch worker failed: ${error.message}`
      );
    }
  })();

  try {
    await dispatchWorkerRunning;
  } finally {
    dispatchWorkerRunning = null;

    if (!shuttingDown) {
      scheduleDispatchWorker();
    }
  }
};

// ==========================================
// START SERVER
// ==========================================

const start = async () => {
  // Validate JWT configuration.
  if (
    !process.env.JWT_SECRET ||
    process.env.JWT_SECRET.length < 32
  ) {
    throw new Error(
      "JWT_SECRET must contain at least 32 characters"
    );
  }

  // Validate MongoDB configuration.
  if (!process.env.MONGO_URI) {
    throw new Error(
      "MONGO_URI is required"
    );
  }

  // Connect MongoDB before accepting requests.
  await mongoose.connect(
    process.env.MONGO_URI
  );

  logger.info("MongoDB connected");

  // Start HTTP server.
  await new Promise((resolve, reject) => {
    const onError = (error) => {
      httpServer.off("listening", onListening);
      reject(error);
    };

    const onListening = () => {
      httpServer.off("error", onError);
      resolve();
    };

    httpServer.once("error", onError);
    httpServer.once("listening", onListening);

    httpServer.listen(PORT);
  });

  serverStarted = true;

  logger.info(
    `LifeLine API listening on port ${PORT}`
  );

  // Start the dispatch worker only after
  // MongoDB and the HTTP server are ready.
  scheduleDispatchWorker();

  logger.info(
    "Dispatch expiry worker scheduled"
  );
};

// ==========================================
// STARTUP ERROR HANDLING
// ==========================================

start().catch(async (error) => {
  logger.error(
    `Startup failed: ${error.message}`
  );

  try {
    // Stop any pending worker timer.
    if (dispatchWorkerTimer) {
      clearTimeout(dispatchWorkerTimer);
      dispatchWorkerTimer = null;
    }

    // Close the HTTP server if it started.
    if (httpServer.listening) {
      await new Promise((resolve, reject) => {
        httpServer.close((closeError) => {
          if (closeError) reject(closeError);
          else resolve();
        });
      });
    }

    // Disconnect MongoDB.
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  } catch (cleanupError) {
    logger.error(
      `Startup cleanup failed: ${cleanupError.message}`
    );
  }

  process.exit(1);
});

// ==========================================
// GRACEFUL SHUTDOWN
// ==========================================

const shutdown = async (signal) => {
  if (shuttingDown) return;

  shuttingDown = true;

  logger.info(
    `${signal} received; shutting down`
  );

  try {
    // Stop scheduling new dispatch work.
    if (dispatchWorkerTimer) {
      clearTimeout(dispatchWorkerTimer);
      dispatchWorkerTimer = null;
    }

    // Wait for the currently running worker.
    if (dispatchWorkerRunning) {
      await dispatchWorkerRunning;
    }

    // Socket.IO closes its attached HTTP server.
    // Avoid closing the same server twice.
    if (serverStarted) {
      await new Promise((resolve) => {
        io.close(() => resolve());
      });

      serverStarted = false;
    } else if (httpServer.listening) {
      await new Promise((resolve, reject) => {
        httpServer.close((error) => {
          if (error) {
            reject(error);
          } else {
            resolve();
          }
        });
      });
    }

    // Disconnect MongoDB after server shutdown.
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }

    // Remove global Socket.IO reference.
    if (globalThis.__ambulanceIO === io) {
      delete globalThis.__ambulanceIO;
    }

    logger.info("LifeLine server stopped");

    process.exit(0);
  } catch (error) {
    logger.error(
      `Shutdown failed: ${error.message}`
    );

    process.exit(1);
  }
};

// ==========================================
// PROCESS SIGNAL HANDLERS
// ==========================================

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

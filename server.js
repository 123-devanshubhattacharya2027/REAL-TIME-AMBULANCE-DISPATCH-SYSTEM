import express from "express";
import mongoose from "mongoose";
import dotenv from "dotenv";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { createServer } from "http";
import { Server } from "socket.io";

// ✅ Logger
import { logger } from "./utils/logger.js";

// ✅ Routes
import authRoutes from "./routes/authRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import driverRoutes from "./routes/driverRoutes.js";
import requestRoutes from "./routes/requestRoutes.js";

import { protect } from "./middleware/authMiddleware.js";
import { errorHandler } from "./middleware/errorMiddleware.js";

dotenv.config();

// ==============================
// 🚀 APP INIT
// ==============================
const app = express();
const httpServer = createServer(app);

// ==============================
// 🔥 SOCKET.IO SETUP (IMPROVED)
// ==============================
const io = new Server(httpServer, {
    cors: {
        origin: process.env.CLIENT_URL || "*",
        methods: ["GET", "POST", "PATCH", "DELETE"],
    },
});

// make io globally accessible
app.set("io", io);

// ==============================
// 🔌 SOCKET CONNECTION
// ==============================
io.on("connection", (socket) => {
    logger.info(`🔌 Socket connected: ${socket.id}`);

    // ==============================
    // 🧑‍💻 ADMIN ROOM
    // ==============================
    socket.on("join_admin", () => {
        socket.join("admin");
        logger.info("👨‍💻 Admin joined");
    });

    // ==============================
    // 🚑 DRIVER ROOM
    // ==============================
    socket.on("join_driver", (driverId) => {
        socket.join(`driver:${driverId}`);
        logger.info(`🚑 Driver joined: ${driverId}`);
    });

    // ==============================
    // 👤 USER ROOM
    // ==============================
    socket.on("join_user", (userId) => {
        socket.join(`user:${userId}`);
        logger.info(`👤 User joined: ${userId}`);
    });

    // ==============================
    // 🚑 DRIVER LOCATION UPDATE
    // ==============================
    socket.on("driver_location_update", (data) => {
        const { driverId, coordinates, requestId, userId } = data;

        logger.info(`📍 Driver ${driverId} location: ${coordinates}`);

        // 🔥 Send to specific user (BEST PRACTICE)
        if (userId) {
            io.to(`user:${userId}`).emit("location_update", {
                driverId,
                coordinates,
            });
        }

        // 🔥 Send to admin dashboard
        io.to("admin").emit("location_update", {
            driverId,
            coordinates,
        });

        // 🔥 Optional: send to driver's own room
        io.to(`driver:${driverId}`).emit("location_update", {
            driverId,
            coordinates,
        });
    });

    // ==============================
    // ❌ DISCONNECT
    // ==============================
    socket.on("disconnect", () => {
        logger.info(`❌ Socket disconnected: ${socket.id}`);
    });
});

// ==============================
// 🧱 MIDDLEWARES
// ==============================
app.use(cors({
    origin: process.env.CLIENT_URL || "*",
    credentials: true,
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(
    helmet({
        contentSecurityPolicy: false,
    })
);

app.use(morgan("dev"));

// ==============================
// ❤️ HEALTH CHECK
// ==============================
app.get("/api/health", (req, res) => {
    res.status(200).json({
        success: true,
        message: "Server is running 🚑",
        socketConnections: io.engine.clientsCount,
    });
});

// ==============================
// 🔌 DATABASE CONNECTION
// ==============================
mongoose
    .connect(process.env.MONGO_URI || "mongodb://localhost:27017/ambulanceDB")
    .then(() => logger.info("MongoDB Connected"))
    .catch((err) => logger.error(`MongoDB Error: ${err.message}`));

// ==============================
// 🔐 PROTECTED TEST ROUTE
// ==============================
app.get("/api/protected", protect, (req, res) => {
    res.json({
        success: true,
        message: "Protected route accessed successfully",
        user: req.user,
    });
});

// ==============================
// 📌 ROUTES
// ==============================
app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/driver", driverRoutes);
app.use("/api/requests", requestRoutes);

// ==============================
// 🏠 ROOT ROUTE
// ==============================
app.get("/", (req, res) => {
    res.send("AI Ambulance Backend Running 🚑");
});

// ==============================
// ❌ 404 HANDLER
// ==============================
app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: "Route not found",
    });
});

// ==============================
// 🔥 GLOBAL ERROR HANDLER
// ==============================
app.use(errorHandler);

// ==============================
// 🚀 START SERVER
// ==============================
const PORT = process.env.PORT || 5000;

httpServer.listen(PORT, () => {
    logger.info(`🚀 Server running on port ${PORT}`);
    logger.info("📡 Socket.IO ready");
});
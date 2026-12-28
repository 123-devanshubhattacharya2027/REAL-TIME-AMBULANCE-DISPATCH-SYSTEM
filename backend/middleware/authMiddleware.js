


import jwt from "jsonwebtoken";
import User from "../models/User.js";
import Driver from "../models/Driver.js";
import { logger } from "../utils/logger.js";

// ==========================================
// AUTHENTICATE USER THROUGH JWT
// ==========================================

export const protect = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;

        if (
            !authHeader ||
            !authHeader.startsWith("Bearer ")
        ) {
            return res.status(401).json({
                success: false,
                message:
                    "Not authorized. Authentication token is required.",
            });
        }

        const token = authHeader.split(" ")[1];

        if (!token) {
            return res.status(401).json({
                success: false,
                message: "Authentication token is missing.",
            });
        }

        if (
            !process.env.JWT_SECRET ||
            process.env.JWT_SECRET.length < 32
        ) {
            throw new Error(
                "JWT_SECRET is missing or invalid."
            );
        }

        // Verify token signature and expiry.
        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        if (
            !decoded.id ||
            !decoded.role
        ) {
            return res.status(401).json({
                success: false,
                message: "Invalid authentication token.",
            });
        }

        // Fetch current user from database.
        const user = await User.findById(
            decoded.id
        ).select("-password");

        if (!user) {
            return res.status(401).json({
                success: false,
                message: "Account not found.",
            });
        }

        // Check account status.
        if (user.isActive === false) {
            return res.status(403).json({
                success: false,
                message: "Your account has been deactivated.",
            });
        }

        // Ensure JWT role still matches database role.
        if (decoded.role !== user.role) {
            return res.status(401).json({
                success: false,
                message:
                    "Account permissions have changed. Please log in again.",
            });
        }
        // ==========================================
        // FORCE DRIVER TO CHANGE TEMPORARY PASSWORD
        // ==========================================

        const currentPath = req.originalUrl.split("?")[0];

        const isChangePasswordRequest =
            currentPath === "/api/auth/change-password";

        if (
            user.role === "DRIVER" &&
            user.mustChangePassword === true &&
            !isChangePasswordRequest
        ) {
            return res.status(403).json({
                success: false,
                code: "PASSWORD_CHANGE_REQUIRED",
                message:
                    "Your temporary password must be changed before accessing the dashboard.",
            });
        }
        // Attach authenticated user to request.
        req.user = user;

        // Load driver profile for driver requests.
        // This does not approve the driver.
        if (user.role === "DRIVER") {
            const driver = await Driver.findOne({
                user: user._id,
            }).select(
                "_id user approvalStatus availabilityStatus isAvailable isOnDuty currentRequestId verificationNotes"
            );

            if (!driver) {
                return res.status(403).json({
                    success: false,
                    message: "Driver profile not found.",
                });
            }

            // Pending drivers can use routes protected
            // only by protect, such as their profile and
            // document submission routes.
            req.driver = driver;
        }

        return next();

    } catch (error) {
        logger.error(
            `Authentication Error: ${error.message}`
        );

        if (error.name === "TokenExpiredError") {
            return res.status(401).json({
                success: false,
                message:
                    "Session expired. Please log in again.",
            });
        }

        if (
            error.name === "JsonWebTokenError" ||
            error.name === "NotBeforeError"
        ) {
            return res.status(401).json({
                success: false,
                message:
                    "Invalid or expired authentication token.",
            });
        }

        return res.status(500).json({
            success: false,
            message:
                "Unable to authenticate your account.",
        });
    }
};

// ==========================================
// ROLE-BASED AUTHORIZATION
// ==========================================

export const authorize = (...allowedRoles) => {
    return async (req, res, next) => {
        try {
            if (!req.user) {
                return res.status(401).json({
                    success: false,
                    message: "Authentication required.",
                });
            }

            if (!allowedRoles.includes(req.user.role)) {
                return res.status(403).json({
                    success: false,
                    message:
                        "You do not have permission to access this resource.",
                });
            }

            // ======================================
            // DRIVER APPROVAL VERIFICATION
            // ======================================

            if (req.user.role === "DRIVER") {
                // Recheck approval on every operational
                // driver request. Do not rely only on JWT.
                const driver = await Driver.findOne({
                    user: req.user._id,
                }).select(
                    "_id user approvalStatus availabilityStatus isAvailable isOnDuty currentRequestId verificationNotes"
                );

                if (!driver) {
                    return res.status(403).json({
                        success: false,
                        message: "Driver profile not found.",
                    });
                }

                if (
                    driver.approvalStatus !== "APPROVED"
                ) {
                    const messages = {
                        PENDING:
                            "Your driver application is awaiting admin approval.",

                        REJECTED:
                            "Your driver application has been rejected.",

                        SUSPENDED:
                            "Your driver account is suspended.",
                    };

                    return res.status(403).json({
                        success: false,

                        message:
                            messages[driver.approvalStatus] ||
                            "Driver access is not approved.",

                        approvalStatus: driver.approvalStatus,
                    });
                }

                req.driver = driver;
            }

            return next();

        } catch (error) {
            logger.error(
                `Authorization Error: ${error.message}`
            );

            return res.status(500).json({
                success: false,
                message:
                    "Unable to verify account permissions.",
            });
        }
    };
};

// ==========================================
// CONVENIENCE ROLE MIDDLEWARE
// ==========================================

export const adminOnly = authorize("ADMIN");

export const driverOnly = authorize("DRIVER");

export const userOnly = authorize("USER");

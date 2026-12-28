
import { logger } from "../utils/logger.js";

export const errorHandler = (err, req, res, next) => {

    // If response has already started, pass error to Express.
    if (res.headersSent) {
        return next(err);
    }

    let statusCode = err.statusCode || err.status || 500;
    let message = err.message || "Internal Server Error";

    // ==========================================
    // MONGODB ERRORS
    // ==========================================

    // Invalid MongoDB ObjectId
    if (err.name === "CastError") {
        statusCode = 400;
        message = "Invalid ID format";
    }

    // Duplicate database field
    if (err.code === 11000) {
        statusCode = 409;
        const field = Object.keys(err.keyValue || {})[0];
        message = field
            ? `${field} already exists`
            : "Duplicate field value entered";
    }

    // MongoDB validation error
    if (err.name === "ValidationError") {
        statusCode = 400;
        message = Object.values(err.errors || {})
            .map(error => error.message)
            .join(", ");
    }

    // ==========================================
    // JWT ERRORS
    // ==========================================

    if (err.name === "JsonWebTokenError") {
        statusCode = 401;
        message = "Invalid authentication token";
    }

    if (err.name === "TokenExpiredError") {
        statusCode = 401;
        message = "Authentication session expired";
    }

    // ==========================================
    // ZOD VALIDATION ERRORS
    // ==========================================

    if (err.name === "ZodError") {
        statusCode = 400;

        const issues = err.issues || err.errors || [];

        message = issues
            .map(issue => issue.message)
            .join(", ") || "Invalid request data";
    }

    // ==========================================
    // HTTP STATUS VALIDATION
    // ==========================================

    if (
        !Number.isInteger(statusCode) ||
        statusCode < 400 ||
        statusCode > 599
    ) {
        statusCode = 500;
    }

    // ==========================================
    // ERROR LOGGING
    // ==========================================

    logger.error({
        message: err.message,
        stack: err.stack,
        statusCode,
        method: req.method,
        url: req.originalUrl,
    });

    // ==========================================
    // SEND ERROR RESPONSE
    // ==========================================

    return res.status(statusCode).json({
        success: false,
        message,
        ...(process.env.NODE_ENV === "development" && {
            stack: err.stack,
        }),
    });
};

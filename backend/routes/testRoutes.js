
import express from "express";

import {
    protect,
    authorize,
} from "../middleware/authMiddleware.js";

const router = express.Router();

// ==========================================
// AUTHENTICATED USER TEST
// ==========================================

// Any logged-in user can access their profile
router.get("/profile", protect, (req, res) => {
    return res.status(200).json({
        success: true,
        message: "Profile accessed successfully",
        user: {
            id: req.user._id,
            name: req.user.name,
            email: req.user.email,
            role: req.user.role,
        },
    });
});

// ==========================================
// ADMIN AUTHORIZATION TEST
// ==========================================

// Only ADMIN can access this endpoint
router.get(
    "/admin-only",
    protect,
    authorize("ADMIN"),
    (req, res) => {
        return res.status(200).json({
            success: true,
            message: "Welcome Admin",
        });
    }
);

export default router;

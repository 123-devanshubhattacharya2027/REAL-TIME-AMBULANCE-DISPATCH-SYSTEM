
import express from "express";

import {
    register,
    login,
    changePassword,
} from "../controllers/authController.js";

import {
    protect,
} from "../middleware/authMiddleware.js";

const router = express.Router();

router.post("/register", register);

router.post("/login", login);

// Authenticated users can change their password.
// Includes drivers using temporary credentials.
router.post(
    "/change-password",
    protect,
    changePassword
);

export default router;

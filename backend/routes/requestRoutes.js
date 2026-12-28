
import express from "express";

import {
    protect,
    authorize,
    userOnly,
    adminOnly,
    driverOnly,
} from "../middleware/authMiddleware.js";

import {
    createRequest,
    getMyRequests,
    getAllRequests,
    updateRequestStatus,
    cancelRequest,
    assignDriver,
    acceptDriverOffer,
    rejectDriverOffer,
    selectHospital,
} from "../controllers/requestController.js";

const router = express.Router();

// ==========================================
// USER / PATIENT / FAMILY ROUTES
// ==========================================

// Create emergency booking
router.post(
    "/",
    protect,
    userOnly,
    createRequest
);

// Get logged-in user's emergency bookings
router.get(
    "/my",
    protect,
    userOnly,
    getMyRequests
);

// Select a recommended hospital
router.patch(
    "/:id/hospital/:hospitalId",
    protect,
    userOnly,
    selectHospital
);

// Cancel booking (USER or ADMIN)
router.patch(
    "/:id/cancel",
    protect,
    authorize("USER", "ADMIN"),
    cancelRequest
);

// ==========================================
// ADMIN ROUTES
// ==========================================

// Get all emergency bookings
router.get(
    "/",
    protect,
    adminOnly,
    getAllRequests
);

// Manually assign an ambulance
router.patch(
    "/:id/assign-driver",
    protect,
    adminOnly,
    assignDriver
);

// ==========================================
// APPROVED DRIVER OFFER ROUTES
// ==========================================

// Accept an ambulance offer
router.patch(
    "/:id/accept",
    protect,
    driverOnly,
    acceptDriverOffer
);

// Reject an ambulance offer
router.patch(
    "/:id/reject",
    protect,
    driverOnly,
    rejectDriverOffer
);

// ==========================================
// REQUEST STATUS MANAGEMENT
// ADMIN OR APPROVED DRIVER
// ==========================================

router.patch(
    "/:id/status",
    protect,
    authorize("ADMIN", "DRIVER"),
    updateRequestStatus
);

export default router;

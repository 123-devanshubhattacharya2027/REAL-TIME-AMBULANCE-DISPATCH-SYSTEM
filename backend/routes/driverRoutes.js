
import express from "express";

import {
    protect,
    adminOnly,
    driverOnly,
} from "../middleware/authMiddleware.js";

import { validateLocation } from "../middleware/validateLocation.js";

import {
    createDriver,
    getMyDriverProfile,
    updateDriverLocation,
    toggleAvailability,
    getAssignedRequests,
    getMyPendingOffer,
    getDrivers,

    // Driver verification controllers
    submitDriverDocuments,
    getPendingDriverApplications,
    getDriverVerificationDetails,
    reviewDriverApplication,
} from "../controllers/driverController.js";

const router = express.Router();

// ========================================
// ADMIN ROUTES
// ========================================

// Create driver profile.
router.post(
    "/",
    protect,
    adminOnly,
    createDriver
);

// Get all driver profiles.
router.get(
    "/",
    protect,
    adminOnly,
    getDrivers
);

// ========================================
// DRIVER VERIFICATION ROUTES
// ========================================

// Submit driver verification documents.
// Pending drivers are allowed to submit documents.
router.post(
    "/me/documents",
    protect,
    driverOnly,
    submitDriverDocuments
);

// Get pending driver applications.
router.get(
    "/verification/pending",
    protect,
    adminOnly,
    getPendingDriverApplications
);

// Get individual driver verification details.
router.get(
    "/verification/:id",
    protect,
    adminOnly,
    getDriverVerificationDetails
);

// Approve, reject or suspend driver application.
router.patch(
    "/verification/:id/review",
    protect,
    adminOnly,
    reviewDriverApplication
);

// ========================================
// DRIVER PROFILE ROUTES
// ========================================

// Get current driver's profile.
// Keep protect without driverOnly if pending drivers
// are allowed to view their verification status.
router.get(
    "/me",
    protect,
    getMyDriverProfile
);

// ========================================
// APPROVED DRIVER OPERATIONAL ROUTES
// ========================================

// Recover pending offer after dashboard refresh/login.
router.get(
    "/me/offers",
    protect,
    driverOnly,
    getMyPendingOffer
);

// Update driver's GPS location.
router.patch(
    "/me/location",
    protect,
    driverOnly,
    validateLocation,
    updateDriverLocation
);

// Toggle driver online/offline availability.
router.patch(
    "/me/availability",
    protect,
    driverOnly,
    toggleAvailability
);

// Get driver's assigned emergency requests.
router.get(
    "/me/requests",
    protect,
    driverOnly,
    getAssignedRequests
);

export default router;

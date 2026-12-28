
import express from "express";

import {
    protect,
    adminOnly,
} from "../middleware/authMiddleware.js";

import {
    getAllRequests,
    getRequestById,
    assignDriver,
} from "../controllers/adminController.js";

import {
    getDriverApplications,
    getDriverApplicationById,
    previewDriverApplicationDocument,
    reviewDriverApplication,
    resendDriverCredentials,
} from "../controllers/adminDriverApplicationController.js";

const router = express.Router();

// ==========================================
// EMERGENCY REQUEST MANAGEMENT
// ==========================================

// Get all emergency requests
router.get(
    "/requests",
    protect,
    adminOnly,
    getAllRequests
);

// Get an individual emergency request
router.get(
    "/requests/:id",
    protect,
    adminOnly,
    getRequestById
);

// Assign a driver to an emergency request
router.patch(
    "/requests/:id/assign-driver",
    protect,
    adminOnly,
    assignDriver
);

// ==========================================
// DRIVER APPLICATION MANAGEMENT
// ==========================================

// Get driver applications
// Optional query: ?status=PENDING
router.get(
    "/driver-applications",
    protect,
    adminOnly,
    getDriverApplications
);

// Get individual application details
router.get(
    "/driver-applications/:id",
    protect,
    adminOnly,
    getDriverApplicationById
);

// Secure document preview
router.get(
    "/driver-applications/:id/documents/:documentId",
    protect,
    adminOnly,
    previewDriverApplicationDocument
);

// Approve or reject driver application
router.patch(
    "/driver-applications/:id/review",
    protect,
    adminOnly,
    reviewDriverApplication
);

// Resend temporary driver credentials
router.post(
    "/driver-applications/:id/resend-credentials",
    protect,
    adminOnly,
    resendDriverCredentials
);

export default router;

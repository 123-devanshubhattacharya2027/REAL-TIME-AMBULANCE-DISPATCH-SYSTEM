
import express from "express";

import {
    uploadDriverDocuments,
} from "../middleware/driverApplicationUpload.js";

import {
    submitDriverApplication,
} from "../controllers/driverApplicationController.js";

const router = express.Router();

// Public driver application submission.
// No login or JWT required.
router.post(
    "/",
    uploadDriverDocuments,
    submitDriverApplication
);

export default router;

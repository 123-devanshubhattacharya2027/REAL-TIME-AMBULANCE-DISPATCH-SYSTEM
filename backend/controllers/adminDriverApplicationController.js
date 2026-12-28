
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import nodemailer from "nodemailer";

import DriverApplication from "../models/DriverApplication.js";
import User from "../models/User.js";
import Driver from "../models/Driver.js";

import {
    DRIVER_APPROVAL_STATUS,
    DRIVER_AVAILABILITY,
} from "../constants/enums.js";

const PRIVATE_UPLOAD_DIR = path.resolve(
    process.cwd(),
    "private",
    "driver-applications"
);

// ==========================================
// EMAIL SERVICE
// ==========================================

const sendCredentialsEmail = async ({
    name,
    email,
    temporaryPassword,
}) => {
    if (
        !process.env.SMTP_HOST ||
        !process.env.SMTP_USER ||
        !process.env.SMTP_PASS
    ) {
        throw new Error("SMTP configuration is missing.");
    }

    const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        secure: Number(process.env.SMTP_PORT) === 465,
        auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS.replace(/\s/g, ""),
        },
    });

    await transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to: email,
        subject: "LifeLine Driver Account Approved",
        text: `
Hello ${name},

Congratulations! Your LifeLine driver application has been approved.

Your login credentials are:

Email: ${email}
Temporary password: ${temporaryPassword}

Please sign in and change your password immediately.

Keep these credentials confidential.

LifeLine Emergency Network
        `,
    });
};

const generateTemporaryPassword = () => {
    return crypto.randomBytes(12).toString("base64url");
};

const createPasswordHash = async (password) => {
    return bcrypt.hash(password, 12);
};

// ==========================================
// GET ALL DRIVER APPLICATIONS
// GET /api/admin/driver-applications
// ==========================================

export const getDriverApplications = async (req, res, next) => {
    try {
        const page = Math.max(
            1,
            Number.parseInt(req.query.page, 10) || 1
        );

        const limit = Math.min(
            50,
            Math.max(1, Number.parseInt(req.query.limit, 10) || 10)
        );

        const filter = {};

        if (req.query.status) {
            if (
                !["PENDING", "APPROVED", "REJECTED"].includes(
                    req.query.status
                )
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid application status.",
                });
            }

            filter.status = req.query.status;
        }

        const [applications, total] = await Promise.all([
            DriverApplication.find(filter)
                .select("-documents.storagePath")
                .populate("reviewedBy", "name email")
                .sort({ createdAt: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),

            DriverApplication.countDocuments(filter),
        ]);

        return res.status(200).json({
            success: true,
            data: {
                applications,
                total,
                page,
                limit,
                totalPages: Math.ceil(total / limit),
            },
        });
    } catch (error) {
        return next(error);
    }
};

// ==========================================
// GET SINGLE DRIVER APPLICATION
// GET /api/admin/driver-applications/:id
// ==========================================

export const getDriverApplicationById = async (
    req,
    res,
    next
) => {
    try {
        if (!/^[a-f\d]{24}$/i.test(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid application ID.",
            });
        }

        const application = await DriverApplication.findById(
            req.params.id
        )
            .select("-documents.storagePath")
            .populate("reviewedBy", "name email")
            .populate("createdDriverUser", "name email")
            .lean();

        if (!application) {
            return res.status(404).json({
                success: false,
                message: "Driver application not found.",
            });
        }

        return res.status(200).json({
            success: true,
            data: application,
        });
    } catch (error) {
        return next(error);
    }
};

// ==========================================
// PRIVATE DOCUMENT PREVIEW
// GET /api/admin/driver-applications/:id/documents/:documentId
// ==========================================

export const previewDriverApplicationDocument = async (
    req,
    res,
    next
) => {
    try {
        const { id, documentId } = req.params;

        if (
            !/^[a-f\d]{24}$/i.test(id) ||
            !/^[a-f\d]{24}$/i.test(documentId)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid document or application ID.",
            });
        }

        const application = await DriverApplication.findById(id)
            .select("+documents.storagePath");

        if (!application) {
            return res.status(404).json({
                success: false,
                message: "Application not found.",
            });
        }

        const document = application.documents.id(documentId);

        if (!document || !document.storagePath) {
            return res.status(404).json({
                success: false,
                message: "Document not found.",
            });
        }

        const filename = path.basename(document.storagePath);

        if (filename !== document.storagePath) {
            return res.status(400).json({
                success: false,
                message: "Invalid document path.",
            });
        }

        const filePath = path.resolve(
            PRIVATE_UPLOAD_DIR,
            filename
        );

        const stats = await fs.stat(filePath);

        if (!stats.isFile()) {
            return res.status(404).json({
                success: false,
                message: "Document file not found.",
            });
        }

        res.setHeader("Content-Type", document.mimeType);
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Cache-Control", "private, no-store");
        res.setHeader("Content-Disposition", "inline");

        return res.sendFile(filePath);
    } catch (error) {
        if (error.code === "ENOENT") {
            return res.status(404).json({
                success: false,
                message: "Document file not found.",
            });
        }

        return next(error);
    }
};

// ==========================================
// APPROVE OR REJECT DRIVER APPLICATION
// PATCH /api/admin/driver-applications/:id/review
// ==========================================

export const reviewDriverApplication = async (
    req,
    res,
    next
) => {
    let createdUser = null;
    let createdDriver = null;
    let applicationCommitted = false;

    try {
        const { id } = req.params;
        const { status, documentReviews, adminNotes } = req.body;

        if (!/^[a-f\d]{24}$/i.test(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid application ID.",
            });
        }

        if (!["APPROVED", "REJECTED"].includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Status must be APPROVED or REJECTED.",
            });
        }

        const application = await DriverApplication.findById(id)
            .select("+documents.storagePath");

        if (!application) {
            return res.status(404).json({
                success: false,
                message: "Application not found.",
            });
        }

        if (application.status !== "PENDING") {
            return res.status(409).json({
                success: false,
                message: "This application has already been reviewed.",
            });
        }

        // --------------------------------------
        // UPDATE DOCUMENT VERIFICATION
        // --------------------------------------

        if (
            documentReviews !== undefined &&
            !Array.isArray(documentReviews)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid document review information.",
            });
        }

        for (const review of documentReviews || []) {
            if (!/^[a-f\d]{24}$/i.test(review.documentId || "")) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid document ID in review.",
                });
            }

            const document = application.documents.id(
                review.documentId
            );

            if (!document) {
                return res.status(400).json({
                    success: false,
                    message:
                        "A reviewed document does not belong to this application.",
                });
            }

            document.verified = review.verified === true;

            document.verificationNotes = String(
                review.notes || ""
            )
                .trim()
                .slice(0, 500);

            document.verifiedAt = document.verified
                ? new Date()
                : null;
        }

        // --------------------------------------
        // REJECTION
        // --------------------------------------

        if (status === "REJECTED") {
            if (!String(adminNotes || "").trim()) {
                return res.status(400).json({
                    success: false,
                    message: "Please provide a rejection reason.",
                });
            }

            application.status = "REJECTED";

            application.adminNotes = String(adminNotes)
                .trim()
                .slice(0, 2000);

            application.reviewedBy = req.user._id;
            application.reviewedAt = new Date();

            await application.save();

            return res.status(200).json({
                success: true,
                message: "Driver application rejected.",
                data: {
                    applicationId: application._id,
                    status: application.status,
                },
            });
        }

        // --------------------------------------
        // APPROVAL DOCUMENT VALIDATION
        // --------------------------------------

        const requiredDocuments = [
            "DRIVING_LICENSE",
            "IDENTITY_PROOF",
            "VEHICLE_REGISTRATION",
            "INSURANCE",
        ];

        const allDocumentsVerified = requiredDocuments.every(
            (type) =>
                application.documents.some(
                    (document) =>
                        document.documentType === type &&
                        document.verified === true
                )
        );

        if (!allDocumentsVerified) {
            return res.status(400).json({
                success: false,
                message:
                    "All four required documents must be individually verified before approval.",
            });
        }

        // --------------------------------------
        // CHECK DUPLICATE USER / VEHICLE
        // --------------------------------------

        const [existingUser, existingDriver] = await Promise.all([
            User.findOne({ email: application.email }),
            Driver.findOne({
                vehicleNumber: application.vehicleNumber,
            }),
        ]);

        if (existingUser || existingDriver) {
            return res.status(409).json({
                success: false,
                message:
                    "An account or driver profile already exists with this email or vehicle number.",
            });
        }

        // --------------------------------------
        // CREATE DRIVER USER ACCOUNT
        // --------------------------------------

        const temporaryPassword = generateTemporaryPassword();

        const hashedPassword = await createPasswordHash(
            temporaryPassword
        );

        createdUser = await User.create({
            name: application.name,
            email: application.email,
            phone: application.phone,
            password: hashedPassword,
            role: "DRIVER",
            isActive: true,
            isEmailVerified: false,
            mustChangePassword: true,
        });

        // --------------------------------------
        // CREATE APPROVED DRIVER PROFILE
        // --------------------------------------

        const verifiedAt = new Date();

        createdDriver = await Driver.create({
            user: createdUser._id,

            vehicleNumber: application.vehicleNumber,
            vehicleType: application.vehicleType,
            vehicleModel: application.vehicleModel,

            approvalStatus: DRIVER_APPROVAL_STATUS.APPROVED,

            documents: application.documents.map((document) => ({
                documentType: document.documentType,

                // Original files remain private.
                // Admin preview uses the protected application endpoint.
                documentUrl:
                    `/api/admin/driver-applications/${application._id}/documents/${document._id}`,

                verified: true,
                verifiedAt,
            })),

            verificationNotes: String(adminNotes || "")
                .trim()
                .slice(0, 500),

            verifiedAt,

            isAvailable: false,
            availabilityStatus: DRIVER_AVAILABILITY.OFFLINE,
            isOnDuty: false,

            location: {
                type: "Point",
                coordinates: [0, 0],
            },
        });

        // --------------------------------------
        // COMMIT APPLICATION APPROVAL
        // --------------------------------------

        application.status = "APPROVED";

        application.adminNotes = String(adminNotes || "")
            .trim()
            .slice(0, 2000);

        application.reviewedBy = req.user._id;
        application.reviewedAt = verifiedAt;

        application.createdDriverUser = createdUser._id;
        application.createdDriverProfile = createdDriver._id;

        await application.save();

        // IMPORTANT:
        // The application is now APPROVED and linked to its accounts.
        // Do not delete these accounts if a later operation fails.
        applicationCommitted = true;

        // --------------------------------------
        // SEND LOGIN CREDENTIALS
        // --------------------------------------

        let credentialsEmailSent = false;

        try {
            await sendCredentialsEmail({
                name: application.name,
                email: application.email,
                temporaryPassword,
            });

            credentialsEmailSent = true;
        } catch (emailError) {
            console.error(
                "Driver credentials email failed:",
                emailError.message
            );
        }

        application.credentialsEmailSent = credentialsEmailSent;
        await application.save();

        return res.status(200).json({
            success: true,

            message: credentialsEmailSent
                ? "Application approved. Driver account created and login credentials emailed."
                : "Application approved and driver account created, but the credentials email failed. Use the credential recovery process.",

            data: {
                applicationId: application._id,
                userId: createdUser._id,
                driverId: createdDriver._id,
                status: application.status,
                credentialsEmailSent,
            },
        });
    } catch (error) {
        // Roll back only if approval was NOT committed.
        // Never delete accounts linked to an approved application.

        if (!applicationCommitted) {
            if (createdDriver) {
                await Driver.deleteOne({
                    _id: createdDriver._id,
                }).catch((cleanupError) => {
                    console.error(
                        "Driver rollback failed:",
                        cleanupError.message
                    );
                });
            }

            if (createdUser) {
                await User.deleteOne({
                    _id: createdUser._id,
                }).catch((cleanupError) => {
                    console.error(
                        "User rollback failed:",
                        cleanupError.message
                    );
                });
            }
        }

        return next(error);
    }
};

// ==========================================
// RESEND / RESET DRIVER CREDENTIALS
// POST /api/admin/driver-applications/:id/resend-credentials
// ==========================================

export const resendDriverCredentials = async (
    req,
    res,
    next
) => {
    try {
        const { id } = req.params;

        if (!/^[a-f\d]{24}$/i.test(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid application ID.",
            });
        }

        const application = await DriverApplication.findById(id);

        if (
            !application ||
            application.status !== "APPROVED" ||
            !application.createdDriverUser
        ) {
            return res.status(404).json({
                success: false,
                message: "Approved driver account not found.",
            });
        }

        const user = await User.findById(
            application.createdDriverUser
        ).select("+password");

        if (!user || !user.isActive) {
            return res.status(404).json({
                success: false,
                message: "Active driver account not found.",
            });
        }

        const temporaryPassword = generateTemporaryPassword();

        // Keep the existing credentials so they can be restored
        // if the email service fails.
        const previousPassword = user.password;
        const previousMustChangePassword = user.mustChangePassword;

        user.password = await createPasswordHash(
            temporaryPassword
        );

        user.mustChangePassword = true;

        await user.save();

        try {
            await sendCredentialsEmail({
                name: user.name,
                email: user.email,
                temporaryPassword,
            });
        } catch (emailError) {
            // Restore the previous working credentials.
            try {
                user.password = previousPassword;
                user.mustChangePassword = previousMustChangePassword;

                await user.save();
            } catch (restoreError) {
                console.error(
                    "CRITICAL: Failed to restore driver credentials:",
                    restoreError.message
                );

                return res.status(500).json({
                    success: false,
                    message:
                        "Email failed and previous credentials could not be restored. Contact the system administrator.",
                });
            }

            console.error(
                "Credential resend email failed:",
                emailError.message
            );

            return res.status(502).json({
                success: false,
                message:
                    "Email delivery failed. Previous driver credentials have been restored. Please try again.",
            });
        }

        application.credentialsEmailSent = true;
        await application.save();

        return res.status(200).json({
            success: true,
            message: "New temporary credentials emailed successfully.",
        });
    } catch (error) {
        return next(error);
    }
};

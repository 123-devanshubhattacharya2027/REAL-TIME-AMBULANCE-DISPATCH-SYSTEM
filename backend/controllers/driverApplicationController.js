
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

import DriverApplication from "../models/DriverApplication.js";

const PRIVATE_UPLOAD_DIR = path.resolve(
    process.cwd(),
    "private",
    "driver-applications"
);

const REQUIRED_DOCUMENTS = [
    {
        field: "drivingLicense",
        type: "DRIVING_LICENSE",
    },
    {
        field: "identityProof",
        type: "IDENTITY_PROOF",
    },
    {
        field: "vehicleRegistration",
        type: "VEHICLE_REGISTRATION",
    },
    {
        field: "insurance",
        type: "INSURANCE",
    },
];

// Validate actual file signatures.
const detectFileType = (buffer) => {
    if (
        buffer.subarray(0, 5).toString() === "%PDF-"
    ) {
        return {
            extension: ".pdf",
            mimeType: "application/pdf",
        };
    }

    if (
        buffer[0] === 0xff &&
        buffer[1] === 0xd8 &&
        buffer[2] === 0xff
    ) {
        return {
            extension: ".jpg",
            mimeType: "image/jpeg",
        };
    }

    if (
        buffer.subarray(0, 8).equals(
            Buffer.from([
                0x89, 0x50, 0x4e, 0x47,
                0x0d, 0x0a, 0x1a, 0x0a,
            ])
        )
    ) {
        return {
            extension: ".png",
            mimeType: "image/png",
        };
    }

    if (
        buffer.subarray(0, 4).toString() === "RIFF" &&
        buffer.subarray(8, 12).toString() === "WEBP"
    ) {
        return {
            extension: ".webp",
            mimeType: "image/webp",
        };
    }

    return null;
};

const validateText = (value, fieldName, min, max) => {
    if (
        typeof value !== "string" ||
        value.trim().length < min ||
        value.trim().length > max
    ) {
        throw new Error(
            `${fieldName} must contain ${min}-${max} characters.`
        );
    }

    return value.trim();
};

const savePrivateDocuments = async (files) => {
    await fs.mkdir(PRIVATE_UPLOAD_DIR, {
        recursive: true,
        mode: 0o700,
    });

    const savedDocuments = [];

    try {
        for (const required of REQUIRED_DOCUMENTS) {
            const file = files[required.field]?.[0];

            if (!file) {
                throw new Error(
                    `${required.type.replaceAll("_", " ")} document is required.`
                );
            }

            if (!Buffer.isBuffer(file.buffer)) {
                throw new Error("Invalid uploaded document.");
            }

            const detected = detectFileType(file.buffer);

            if (!detected || detected.mimeType !== file.mimetype) {
                throw new Error(
                    `Invalid file content for ${required.type.replaceAll("_", " ")}.`
                );
            }

            const filename =
                `${crypto.randomUUID()}${detected.extension}`;

            const absolutePath = path.join(
                PRIVATE_UPLOAD_DIR,
                filename
            );

            await fs.writeFile(absolutePath, file.buffer, {
                flag: "wx",
                mode: 0o600,
            });

            savedDocuments.push({
                absolutePath,
                document: {
                    documentType: required.type,
                    originalName: path.basename(file.originalname),
                    storagePath: filename,
                    mimeType: detected.mimeType,
                    size: file.size,
                    verified: false,
                },
            });
        }

        return savedDocuments;
    } catch (error) {
        await Promise.all(
            savedDocuments.map(({ absolutePath }) =>
                fs.unlink(absolutePath).catch(() => { })
            )
        );

        throw error;
    }
};

// ==========================================
// SUBMIT DRIVER APPLICATION
// POST /api/driver-applications
// Public endpoint. No account or JWT created.
// ==========================================

export const submitDriverApplication = async (
    req,
    res,
    next
) => {
    let savedDocuments = [];

    try {
        const name = validateText(
            req.body.name,
            "Full name",
            3,
            100
        );

        const email = validateText(
            req.body.email,
            "Email",
            5,
            254
        ).toLowerCase();

        const phone = validateText(
            req.body.phone,
            "Phone number",
            8,
            20
        );

        const vehicleNumber = validateText(
            req.body.vehicleNumber,
            "Vehicle registration number",
            4,
            20
        ).toUpperCase();

        const vehicleModel = validateText(
            req.body.vehicleModel,
            "Vehicle model",
            2,
            100
        );

        const vehicleType = String(
            req.body.vehicleType || ""
        ).toUpperCase();

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid email address.",
            });
        }

        if (!/^[+]?[0-9\s()-]{8,20}$/.test(phone)) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid phone number.",
            });
        }

        if (!["BLS", "ALS"].includes(vehicleType)) {
            return res.status(400).json({
                success: false,
                message: "Vehicle type must be BLS or ALS.",
            });
        }

        const files = req.files || {};

        for (const required of REQUIRED_DOCUMENTS) {
            if (!files[required.field]?.length) {
                return res.status(400).json({
                    success: false,
                    message: `Please upload ${required.type.replaceAll("_", " ")}.`,
                });
            }
        }

        const existingApplication =
            await DriverApplication.findOne({
                $or: [
                    { email },
                    { vehicleNumber },
                ],
            }).lean();

        if (existingApplication) {
            return res.status(409).json({
                success: false,
                message:
                    "An application already exists with this email or vehicle registration number.",
            });
        }

        savedDocuments = await savePrivateDocuments(files);

        const application = await DriverApplication.create({
            name,
            email,
            phone,
            vehicleNumber,
            vehicleType,
            vehicleModel,

            documents: savedDocuments.map(
                ({ document }) => document
            ),

            status: "PENDING",
        });

        return res.status(201).json({
            success: true,
            message:
                "Your driver application has been submitted successfully. Your documents are awaiting admin verification.",

            application: {
                id: application._id,
                name: application.name,
                email: application.email,
                status: application.status,
                submittedAt: application.createdAt,
            },
        });
    } catch (error) {
        // Clean up uploaded files if application creation fails.
        await Promise.all(
            savedDocuments.map(({ absolutePath }) =>
                fs.unlink(absolutePath).catch(() => { })
            )
        );

        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message:
                    "An application already exists with this email or vehicle registration number.",
            });
        }

        if (error.name === "ValidationError") {
            return res.status(400).json({
                success: false,
                message: error.message,
            });
        }

        if (
            error.message &&
            !error.statusCode
        ) {
            return res.status(400).json({
                success: false,
                message: error.message,
            });
        }

        return next(error);
    }
};

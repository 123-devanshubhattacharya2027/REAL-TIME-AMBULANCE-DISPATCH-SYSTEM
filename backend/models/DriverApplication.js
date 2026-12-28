
import mongoose from "mongoose";

const applicationDocumentSchema = new mongoose.Schema(
    {
        documentType: {
            type: String,
            enum: [
                "DRIVING_LICENSE",
                "IDENTITY_PROOF",
                "VEHICLE_REGISTRATION",
                "INSURANCE",
            ],
            required: true,
        },

        originalName: {
            type: String,
            required: true,
            trim: true,
        },

        storagePath: {
            type: String,
            required: true,
            select: false,
        },

        mimeType: {
            type: String,
            required: true,
        },

        size: {
            type: Number,
            required: true,
        },

        verified: {
            type: Boolean,
            default: false,
        },

        verificationNotes: {
            type: String,
            trim: true,
            maxlength: 500,
            default: "",
        },

        verifiedAt: {
            type: Date,
            default: null,
        },
    },
    { _id: true }
);

const driverApplicationSchema = new mongoose.Schema(
    {
        // Applicant information
        name: {
            type: String,
            required: true,
            trim: true,
            minlength: 3,
            maxlength: 100,
        },

        email: {
            type: String,
            required: true,
            trim: true,
            lowercase: true,
            maxlength: 254,
        },

        phone: {
            type: String,
            required: true,
            trim: true,
            match: /^[+]?[0-9\s()-]{8,20}$/,
        },

        // Vehicle information
        vehicleNumber: {
            type: String,
            required: true,
            trim: true,
            uppercase: true,
            maxlength: 20,
        },

        vehicleType: {
            type: String,
            enum: ["BLS", "ALS"],
            required: true,
        },

        vehicleModel: {
            type: String,
            required: true,
            trim: true,
            maxlength: 100,
        },

        // Four required documents
        documents: {
            type: [applicationDocumentSchema],
            validate: {
                validator(documents) {
                    const requiredTypes = [
                        "DRIVING_LICENSE",
                        "IDENTITY_PROOF",
                        "VEHICLE_REGISTRATION",
                        "INSURANCE",
                    ];

                    const submittedTypes = documents.map(
                        (document) => document.documentType
                    );

                    return (
                        submittedTypes.length === 4 &&
                        new Set(submittedTypes).size === 4 &&
                        requiredTypes.every((type) =>
                            submittedTypes.includes(type)
                        )
                    );
                },
                message: "All four required documents must be submitted exactly once.",
            },
        },

        // Review information
        status: {
            type: String,
            enum: ["PENDING", "APPROVED", "REJECTED"],
            default: "PENDING",
            index: true,
        },

        adminNotes: {
            type: String,
            trim: true,
            maxlength: 2000,
            default: "",
        },

        reviewedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null,
        },

        reviewedAt: {
            type: Date,
            default: null,
        },

        // Linked only after successful approval
        createdDriverUser: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null,
        },

        createdDriverProfile: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Driver",
            default: null,
        },

        credentialsEmailSent: {
            type: Boolean,
            default: false,
        },
    },
    {
        timestamps: true,
    }
);

// Prevent multiple applications with the same email.
driverApplicationSchema.index(
    { email: 1 },
    { unique: true }
);

// Prevent duplicate vehicle registrations.
driverApplicationSchema.index(
    { vehicleNumber: 1 },
    { unique: true }
);

driverApplicationSchema.index({
    status: 1,
    createdAt: -1,
});

const DriverApplication = mongoose.model(
    "DriverApplication",
    driverApplicationSchema
);

export default DriverApplication;


import mongoose from "mongoose";

import {
    DRIVER_APPROVAL_STATUS,
    DRIVER_AVAILABILITY,
    AMBULANCE_TYPE,
} from "../constants/enums.js";

// ==========================================
// DRIVER DOCUMENT / VERIFICATION
// ==========================================

const documentSchema = new mongoose.Schema(
    {
        documentType: {
            type: String,
            enum: [
                "DRIVING_LICENSE",
                "IDENTITY_PROOF",
                "MEDICAL_CERTIFICATE",
                "VEHICLE_REGISTRATION",
                "INSURANCE",
                "OTHER",
            ],
            required: true,
        },

        documentUrl: {
            type: String,
            default: "",
            trim: true,
        },

        verified: {
            type: Boolean,
            default: false,
        },

        verifiedAt: {
            type: Date,
            default: null,
        },

        expiryDate: {
            type: Date,
            default: null,
        },
    },
    { _id: true }
);

// ==========================================
// AMBULANCE MAINTENANCE RECORD
// ==========================================

const maintenanceSchema = new mongoose.Schema(
    {
        maintenanceType: {
            type: String,
            enum: [
                "ROUTINE_SERVICE",
                "ENGINE",
                "BRAKES",
                "TYRES",
                "MEDICAL_EQUIPMENT",
                "REPAIR",
                "OTHER",
            ],
            required: true,
        },

        description: {
            type: String,
            default: "",
            trim: true,
            maxlength: 500,
        },

        serviceDate: {
            type: Date,
            default: Date.now,
        },

        nextServiceDate: {
            type: Date,
            default: null,
        },

        odometerKm: {
            type: Number,
            default: null,
            min: 0,
        },

        cost: {
            type: Number,
            default: 0,
            min: 0,
        },

        completed: {
            type: Boolean,
            default: true,
        },
    },
    { _id: true }
);

// ==========================================
// DRIVER SCHEMA
// ==========================================

const driverSchema = new mongoose.Schema(
    {
        // ----------------------------------
        // USER ACCOUNT
        // ----------------------------------

        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            unique: true,
            index: true,
        },

        // ----------------------------------
        // VEHICLE INFORMATION
        // ----------------------------------

        vehicleNumber: {
            type: String,
            required: true,
            trim: true,
            uppercase: true,
        },

        vehicleType: {
            type: String,
            enum: Object.values(AMBULANCE_TYPE),
            default: AMBULANCE_TYPE.BLS,
            index: true,
        },

        vehicleModel: {
            type: String,
            default: "",
            trim: true,
        },

        vehicleCapacity: {
            type: Number,
            default: 2,
            min: 1,
        },

        vehicleEquipment: {
            type: [String],
            default: [],
        },

        // ----------------------------------
        // DRIVER APPROVAL
        // ----------------------------------

        approvalStatus: {
            type: String,
            enum: Object.values(DRIVER_APPROVAL_STATUS),
            default: DRIVER_APPROVAL_STATUS.PENDING,
            index: true,
        },

        documents: {
            type: [documentSchema],
            default: [],
        },

        verificationNotes: {
            type: String,
            default: "",
            trim: true,
            maxlength: 500,
        },

        verifiedAt: {
            type: Date,
            default: null,
        },

        // ----------------------------------
        // AVAILABILITY
        // ----------------------------------

        isAvailable: {
            type: Boolean,
            default: false,
            index: true,
        },

        availabilityStatus: {
            type: String,
            enum: Object.values(DRIVER_AVAILABILITY),
            default: DRIVER_AVAILABILITY.OFFLINE,
            index: true,
        },

        isOnDuty: {
            type: Boolean,
            default: false,
        },

        // ----------------------------------
        // DRIVER PERFORMANCE
        // ----------------------------------

        rating: {
            type: Number,
            default: 4.5,
            min: 1,
            max: 5,
        },

        responseTime: {
            type: Number,
            default: 5,
            min: 0,
        },

        totalTrips: {
            type: Number,
            default: 0,
            min: 0,
        },

        completedTrips: {
            type: Number,
            default: 0,
            min: 0,
        },

        cancelledTrips: {
            type: Number,
            default: 0,
            min: 0,
        },

        // ----------------------------------
        // LIVE GEO LOCATION
        // GeoJSON: [longitude, latitude]
        // ----------------------------------

        location: {
            type: {
                type: String,
                enum: ["Point"],
                default: "Point",
                required: true,
            },

            coordinates: {
                type: [Number],
                required: true,
                default: [0, 0],

                validate: {
                    validator: function (val) {
                        return (
                            Array.isArray(val) &&
                            val.length === 2 &&
                            Number.isFinite(val[0]) &&
                            Number.isFinite(val[1]) &&
                            val[0] >= -180 &&
                            val[0] <= 180 &&
                            val[1] >= -90 &&
                            val[1] <= 90
                        );
                    },

                    message:
                        "Coordinates must be [longitude, latitude]",
                },
            },
        },

        lastLocationAt: {
            type: Date,
            default: null,
            index: true,
        },

        lastSeenAt: {
            type: Date,
            default: null,
        },

        // ----------------------------------
        // CURRENT ASSIGNMENT
        // ----------------------------------

        currentRequestId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "EmergencyRequest",
            default: null,
            index: true,
        },

        // ----------------------------------
        // MAINTENANCE / PREDICTIVE MAINTENANCE
        // ----------------------------------

        odometerKm: {
            type: Number,
            default: 0,
            min: 0,
        },

        lastServiceDate: {
            type: Date,
            default: null,
        },

        nextServiceDate: {
            type: Date,
            default: null,
            index: true,
        },

        maintenanceStatus: {
            type: String,
            enum: [
                "GOOD",
                "SERVICE_DUE",
                "UNDER_MAINTENANCE",
                "CRITICAL",
            ],
            default: "GOOD",
            index: true,
        },

        maintenanceRecords: {
            type: [maintenanceSchema],
            default: [],
        },

        // ----------------------------------
        // SHIFT INFORMATION
        // ----------------------------------

        shiftStartedAt: {
            type: Date,
            default: null,
        },

        shiftEndedAt: {
            type: Date,
            default: null,
        },
    },
    {
        timestamps: true,
    }
);

// ==========================================
// GEO-SPATIAL INDEX
// ==========================================

driverSchema.index({
    location: "2dsphere",
});

// ==========================================
// SMART DISPATCH INDEXES
// ==========================================

driverSchema.index({
    isAvailable: 1,
    approvalStatus: 1,
    availabilityStatus: 1,
    vehicleType: 1,
});

driverSchema.index({
    currentRequestId: 1,
    availabilityStatus: 1,
});

// ==========================================
// PRE-SAVE AVAILABILITY SAFETY
// ==========================================



// ==========================================
// PRE-SAVE AVAILABILITY SAFETY
// ==========================================

driverSchema.pre("save", function () {
    // An unapproved driver cannot go online.
    if (
        this.approvalStatus !==
        DRIVER_APPROVAL_STATUS.APPROVED
    ) {
        this.isAvailable = false;
        this.availabilityStatus =
            DRIVER_AVAILABILITY.OFFLINE;
    }

    // A driver with an active assignment is busy.
    if (this.currentRequestId) {
        this.isAvailable = false;
        this.availabilityStatus =
            DRIVER_AVAILABILITY.BUSY;
    }

    // Keep the legacy boolean and new status synchronized.
    if (
        this.availabilityStatus ===
        DRIVER_AVAILABILITY.ONLINE
    ) {
        this.isAvailable = true;
    }

    if (
        this.availabilityStatus ===
        DRIVER_AVAILABILITY.OFFLINE ||
        this.availabilityStatus ===
        DRIVER_AVAILABILITY.BUSY
    ) {
        this.isAvailable = false;
    }
});



// ==========================================
// MODEL EXPORT
// ==========================================

const Driver = mongoose.model("Driver", driverSchema);

export default Driver;

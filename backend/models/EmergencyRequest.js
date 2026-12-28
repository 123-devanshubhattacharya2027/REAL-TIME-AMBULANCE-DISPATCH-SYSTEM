
import mongoose from "mongoose";

import {
  REQUEST_STATUS,
  SEVERITY_LEVEL,
  AMBULANCE_TYPE,
} from "../constants/enums.js";

// ==========================================
// REUSABLE GEOJSON LOCATION SCHEMA
// Coordinates: [longitude, latitude]
// ==========================================

const geoLocationSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ["Point"],
      default: "Point",
      required: true,
    },

    coordinates: {
      type: [Number],
      required: true,
      validate: {
        validator: function (coords) {
          return (
            Array.isArray(coords) &&
            coords.length === 2 &&
            Number.isFinite(coords[0]) &&
            Number.isFinite(coords[1]) &&
            coords[0] >= -180 &&
            coords[0] <= 180 &&
            coords[1] >= -90 &&
            coords[1] <= 90
          );
        },
        message: "Coordinates must be valid [longitude, latitude]",
      },
    },
  },
  { _id: false }
);

// ==========================================
// DRIVER OFFER HISTORY
// ==========================================

const driverOfferSchema = new mongoose.Schema(
  {
    driverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Driver",
      required: true,
    },

    offeredAt: {
      type: Date,
      default: Date.now,
    },

    expiresAt: {
      type: Date,
      default: null,
    },

    respondedAt: {
      type: Date,
      default: null,
    },

    response: {
      type: String,
      enum: ["PENDING", "ACCEPTED", "REJECTED", "EXPIRED"],
      default: "PENDING",
    },

    rejectionReason: {
      type: String,
      default: "",
      trim: true,
      maxlength: 300,
    },
  },
  { _id: true }
);

// ==========================================
// REQUEST STATUS HISTORY
// ==========================================

const statusHistorySchema = new mongoose.Schema(
  {
    status: {
      type: String,
      required: true,
    },

    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    changedByRole: {
      type: String,
      enum: ["USER", "DRIVER", "ADMIN", "SYSTEM"],
      default: "SYSTEM",
    },

    note: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },

    changedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

// ==========================================
// AI DISPATCH RECOMMENDATION SCHEMA
// ==========================================

const aiRecommendationSchema = new mongoose.Schema(
  {
    recommendedDriverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Driver",
      default: null,
    },

    recommendedAmbulanceType: {
      type: String,
      enum: Object.values(AMBULANCE_TYPE),
      default: AMBULANCE_TYPE.BLS,
    },

    estimatedDistanceKm: {
      type: Number,
      default: null,
      min: 0,
    },

    estimatedArrivalMinutes: {
      type: Number,
      default: null,
      min: 0,
    },

    recommendationReason: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },

    generatedAt: {
      type: Date,
      default: null,
    },
  },
  { _id: false }
);

// ==========================================
// SMART HOSPITAL RECOMMENDATION SCHEMA
// Stores suggestions separately from the
// hospital actually selected.
// ==========================================

const hospitalRecommendationSchema = new mongoose.Schema(
  {
    hospitalId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Hospital",
      required: true,
    },

    name: {
      type: String,
      required: true,
      trim: true,
    },

    address: {
      type: String,
      default: "",
      trim: true,
    },

    city: {
      type: String,
      default: "",
      trim: true,
    },

    state: {
      type: String,
      default: "",
      trim: true,
    },

    contactNumber: {
      type: String,
      default: "",
      trim: true,
    },

    location: {
      type: geoLocationSchema,
      default: null,
    },

    distanceKm: {
      type: Number,
      default: null,
      min: 0,
    },

    ambulanceType: {
      type: String,
      enum: Object.values(AMBULANCE_TYPE),
      default: AMBULANCE_TYPE.BLS,
    },

    capabilities: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    specialties: {
      type: [String],
      default: [],
    },

    facilities: {
      type: [String],
      default: [],
    },

    averageRating: {
      type: Number,
      default: 0,
      min: 0,
    },

    totalRatings: {
      type: Number,
      default: 0,
      min: 0,
    },

    recommendationReason: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },

    recommendedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

// ==========================================
// MAIN EMERGENCY REQUEST SCHEMA
// ==========================================

const emergencyRequestSchema = new mongoose.Schema(
  {
    // --------------------------------------
    // USER INFORMATION
    // --------------------------------------

    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [
        true,
        "User is required to create an emergency request",
      ],
      index: true,
    },

    // --------------------------------------
    // DRIVER ASSIGNMENT
    // --------------------------------------

    assignedDriverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Driver",
      default: null,
      index: true,
    },

    assignmentType: {
      type: String,
      enum: ["AUTOMATIC", "MANUAL", "AI_RECOMMENDED"],
      default: "AUTOMATIC",
    },

    dispatchAttempts: {
      type: Number,
      default: 0,
      min: 0,
    },

    maxDispatchAttempts: {
      type: Number,
      default: 5,
      min: 1,
    },

    driverOffers: {
      type: [driverOfferSchema],
      default: [],
    },

    currentOfferExpiresAt: {
      type: Date,
      default: null,
    },

    // --------------------------------------
    // PENDING DISPATCH RETRY
    // --------------------------------------

    nextDispatchAt: {
      type: Date,
      default: null,
      index: true,
    },

    // --------------------------------------
    // EMERGENCY INFORMATION
    // --------------------------------------

    emergencyType: {
      type: String,
      required: [
        true,
        "Emergency type is required",
      ],
      trim: true,
      index: true,
    },

    descriptionText: {
      type: String,
      default: "",
      trim: true,
      maxlength: 1000,
    },

    status: {
      type: String,
      enum: Object.values(REQUEST_STATUS),
      default: REQUEST_STATUS.PENDING,
      index: true,
    },

    // --------------------------------------
    // PICKUP LOCATION
    // --------------------------------------

    location: {
      type: geoLocationSchema,
      required: [
        true,
        "Pickup location is required for dispatch",
      ],
    },

    address: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },

    // --------------------------------------
    // DESTINATION LOCATION
    // --------------------------------------

    destinationLocation: {
      type: geoLocationSchema,
      default: null,
    },

    destinationAddress: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },

    // --------------------------------------
    // AMBULANCE REQUIREMENTS
    // --------------------------------------

    requestedAmbulanceType: {
      type: String,
      enum: Object.values(AMBULANCE_TYPE),
      default: AMBULANCE_TYPE.BLS,
    },

    // --------------------------------------
    // AI EMERGENCY CLASSIFICATION
    // AI is advisory, not a medical diagnosis.
    // --------------------------------------

    ai: {
      emergencyCategory: {
        type: String,
        default: "",
        trim: true,
      },

      severity: {
        type: String,
        enum: Object.values(SEVERITY_LEVEL),
        default: SEVERITY_LEVEL.LOW,
        index: true,
      },

      priorityScore: {
        type: Number,
        default: 0,
        min: 0,
        max: 100,
        index: true,
      },

      ambulanceTypeRecommended: {
        type: String,
        enum: Object.values(AMBULANCE_TYPE),
        default: AMBULANCE_TYPE.BLS,
      },

      aiSummary: {
        type: String,
        default: "",
        trim: true,
        maxlength: 300,
      },

      // Stores sanitized AI output and its explanation.
      aiRaw: {
        type: mongoose.Schema.Types.Mixed,
        default: null,
      },

      confidenceScore: {
        type: Number,
        default: null,
        min: 0,
        max: 100,
      },

      humanReviewed: {
        type: Boolean,
        default: false,
      },

      reviewedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },
    },

    // --------------------------------------
    // AI DISPATCH RECOMMENDATIONS
    // --------------------------------------

    aiRecommendation: {
      type: aiRecommendationSchema,
      default: () => ({}),
    },

    // --------------------------------------
    // FRAUD DETECTION
    // --------------------------------------

    fraud: {
      fraudScore: {
        type: Number,
        default: 0,
        min: 0,
        max: 100,
        index: true,
      },

      flagged: {
        type: Boolean,
        default: false,
        index: true,
      },

      fraudReason: {
        type: String,
        default: "",
        trim: true,
      },
    },

    // --------------------------------------
    // ROUTE AND ETA
    // --------------------------------------

    route: {
      distanceKm: {
        type: Number,
        default: null,
        min: 0,
      },

      estimatedDurationMinutes: {
        type: Number,
        default: null,
        min: 0,
      },

      actualDurationMinutes: {
        type: Number,
        default: null,
        min: 0,
      },

      routePolyline: {
        type: String,
        default: "",
      },

      lastCalculatedAt: {
        type: Date,
        default: null,
      },
    },

    // --------------------------------------
    // SELECTED HOSPITAL INFORMATION
    // These fields represent the hospital
    // actually selected for this request.
    // --------------------------------------

    hospitalId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Hospital",
      default: null,
    },

    hospitalName: {
      type: String,
      default: "",
      trim: true,
    },

    hospitalAddress: {
      type: String,
      default: "",
      trim: true,
    },

    // Timestamp when the patient selects a hospital.
    hospitalSelectedAt: {
      type: Date,
      default: null,
    },

    // --------------------------------------
    // SMART HOSPITAL RECOMMENDATIONS
    // Suggestions are not automatic selections.
    // --------------------------------------

    hospitalRecommendations: {
      type: [hospitalRecommendationSchema],
      default: [],
    },

    hospitalRecommendationsGeneratedAt: {
      type: Date,
      default: null,
    },

    hospitalRecommendationsStatus: {
      type: String,
      enum: ["PENDING", "COMPLETED", "FAILED"],
      default: "PENDING",
    },

    // --------------------------------------
    // VOICE ASSISTANT INFORMATION
    // --------------------------------------

    voiceAssistant: {
      used: {
        type: Boolean,
        default: false,
      },

      language: {
        type: String,
        default: "",
      },

      transcript: {
        type: String,
        default: "",
        maxlength: 3000,
      },
    },

    // --------------------------------------
    // DEMAND FORECASTING
    // --------------------------------------

    demandContext: {
      zone: {
        type: String,
        default: "",
      },

      forecastedDemandLevel: {
        type: String,
        enum: ["LOW", "MEDIUM", "HIGH", "CRITICAL", ""],
        default: "",
      },
    },

    // --------------------------------------
    // STATUS AUDIT HISTORY
    // --------------------------------------

    statusHistory: {
      type: [statusHistorySchema],
      default: [],
    },

    // --------------------------------------
    // IMPORTANT TIMESTAMPS
    // --------------------------------------

    dispatchedAt: {
      type: Date,
      default: null,
    },

    acceptedAt: {
      type: Date,
      default: null,
    },

    enrouteAt: {
      type: Date,
      default: null,
    },

    arrivedAt: {
      type: Date,
      default: null,
    },

    completedAt: {
      type: Date,
      default: null,
    },

    cancelledAt: {
      type: Date,
      default: null,
    },

    cancellationReason: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },

    // --------------------------------------
    // ADMIN OVERRIDE
    // --------------------------------------

    adminOverride: {
      enabled: {
        type: Boolean,
        default: false,
      },

      overriddenBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },

      reason: {
        type: String,
        default: "",
        trim: true,
        maxlength: 500,
      },
    },
  },
  {
    timestamps: true,

    toJSON: {
      virtuals: true,
    },

    toObject: {
      virtuals: true,
    },
  }
);

// ==========================================
// GEO-SPATIAL INDEXES
// ==========================================

emergencyRequestSchema.index({
  location: "2dsphere",
});

emergencyRequestSchema.index({
  destinationLocation: "2dsphere",
});

// ==========================================
// DISPATCH QUERY INDEXES
// ==========================================

emergencyRequestSchema.index({
  status: 1,
  "ai.priorityScore": -1,
  createdAt: 1,
});

emergencyRequestSchema.index({
  assignedDriverId: 1,
  status: 1,
});

emergencyRequestSchema.index({
  currentOfferExpiresAt: 1,
  status: 1,
});

// Helps the worker find pending requests
// whose scheduled retry time has arrived.
emergencyRequestSchema.index({
  status: 1,
  nextDispatchAt: 1,
  createdAt: 1,
});

// ==========================================
// VIRTUAL: REQUEST AGE IN MINUTES
// ==========================================

emergencyRequestSchema.virtual("requestAgeMinutes").get(
  function () {
    if (!this.createdAt) return 0;

    return Math.max(
      0,
      Math.floor(
        (Date.now() - this.createdAt.getTime()) / 60000
      )
    );
  }
);

// ==========================================
// MODEL EXPORT
// ==========================================

export const EmergencyRequest = mongoose.model(
  "EmergencyRequest",
  emergencyRequestSchema
);

export default EmergencyRequest;

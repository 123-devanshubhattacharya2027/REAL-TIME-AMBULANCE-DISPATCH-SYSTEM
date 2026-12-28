
import mongoose from "mongoose";

const { Schema } = mongoose;

// GeoJSON location: [longitude, latitude]
const hospitalLocationSchema = new Schema(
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
                validator: (coordinates) =>
                    Array.isArray(coordinates) &&
                    coordinates.length === 2 &&
                    coordinates[0] >= -180 &&
                    coordinates[0] <= 180 &&
                    coordinates[1] >= -90 &&
                    coordinates[1] <= 90,
                message:
                    "Coordinates must contain valid [longitude, latitude] values.",
            },
        },
    },
    { _id: false }
);

const hospitalSchema = new Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true,
            maxlength: 200,
        },

        address: {
            type: String,
            required: true,
            trim: true,
        },

        city: {
            type: String,
            required: true,
            trim: true,
        },

        state: {
            type: String,
            required: true,
            trim: true,
        },

        pincode: {
            type: String,
            trim: true,
        },

        location: {
            type: hospitalLocationSchema,
            required: true,
        },

        contactNumber: {
            type: String,
            trim: true,
        },

        email: {
            type: String,
            trim: true,
            lowercase: true,
        },

        // Hospital capabilities maintained by an authorized administrator.
        hasEmergencyDepartment: {
            type: Boolean,
            default: true,
        },

        hasICU: {
            type: Boolean,
            default: false,
        },

        hasTraumaCenter: {
            type: Boolean,
            default: false,
        },

        hasCardiacCare: {
            type: Boolean,
            default: false,
        },

        hasPediatricCare: {
            type: Boolean,
            default: false,
        },

        hasNeurology: {
            type: Boolean,
            default: false,
        },

        hasEmergencySurgery: {
            type: Boolean,
            default: false,
        },

        specialties: {
            type: [String],
            default: [],
        },

        facilities: {
            type: [String],
            default: [],
        },

        supportedAmbulanceTypes: {
            type: [String],
            enum: ["BLS", "ALS"],
            default: ["BLS", "ALS"],
        },

        // Administrative listing status, not real-time bed availability.
        isActive: {
            type: Boolean,
            default: true,
        },

        isVerified: {
            type: Boolean,
            default: false,
        },

        verificationNotes: {
            type: String,
            trim: true,
            default: "",
        },

        lastVerifiedAt: {
            type: Date,
            default: null,
        },

        // Optional administrator-maintained information.
        operatingHours: {
            type: String,
            trim: true,
            default: "24/7",
        },

        averageRating: {
            type: Number,
            min: 0,
            max: 5,
            default: 0,
        },

        totalRatings: {
            type: Number,
            min: 0,
            default: 0,
        },
    },
    {
        timestamps: true,
    }
);

// Supports nearby-hospital searches.
hospitalSchema.index({ location: "2dsphere" });

// Supports filtering active, verified hospitals.
hospitalSchema.index({
    isActive: 1,
    isVerified: 1,
});

const Hospital = mongoose.model("Hospital", hospitalSchema);

export default Hospital;

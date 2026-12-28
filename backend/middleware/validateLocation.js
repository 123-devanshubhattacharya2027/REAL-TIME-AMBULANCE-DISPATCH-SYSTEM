
import { logger } from "../utils/logger.js";

// ==========================================
// VALIDATE DRIVER GPS LOCATION
//
// Supported payload formats:
//
// 1. { latitude: 27.17, longitude: 78.00 }
//
// 2. { coordinates: [78.00, 27.17] }
//
// GeoJSON order: [longitude, latitude]
// ==========================================

export const validateLocation = (req, res, next) => {
    try {
        const {
            coordinates,
            latitude: rawLatitude,
            longitude: rawLongitude,
        } = req.body || {};

        let latitude;
        let longitude;

        // --------------------------------------
        // FORMAT 1: GEOJSON COORDINATES
        // --------------------------------------

        if (coordinates !== undefined && coordinates !== null) {
            if (
                !Array.isArray(coordinates) ||
                coordinates.length !== 2
            ) {
                return res.status(400).json({
                    success: false,
                    message:
                        "Coordinates must be an array [longitude, latitude].",
                });
            }

            [longitude, latitude] = coordinates;

            // If both formats are supplied, ensure they agree.
            if (
                rawLatitude !== undefined &&
                Number(rawLatitude) !== latitude
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Latitude values do not match.",
                });
            }

            if (
                rawLongitude !== undefined &&
                Number(rawLongitude) !== longitude
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Longitude values do not match.",
                });
            }
        }

        // --------------------------------------
        // FORMAT 2: LATITUDE / LONGITUDE
        // --------------------------------------

        else {
            if (
                rawLatitude === undefined ||
                rawLongitude === undefined ||
                rawLatitude === null ||
                rawLongitude === null
            ) {
                return res.status(400).json({
                    success: false,
                    message:
                        "Provide latitude and longitude or GeoJSON coordinates.",
                });
            }

            latitude = rawLatitude;
            longitude = rawLongitude;
        }

        // --------------------------------------
        // VALIDATE NUMERIC VALUES
        // --------------------------------------

        if (
            typeof latitude !== "number" ||
            typeof longitude !== "number" ||
            !Number.isFinite(latitude) ||
            !Number.isFinite(longitude)
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Latitude and longitude must be valid numbers.",
            });
        }

        // --------------------------------------
        // VALIDATE LONGITUDE
        // --------------------------------------

        if (longitude < -180 || longitude > 180) {
            return res.status(400).json({
                success: false,
                message:
                    "Longitude must be between -180 and 180.",
            });
        }

        // --------------------------------------
        // VALIDATE LATITUDE
        // --------------------------------------

        if (latitude < -90 || latitude > 90) {
            return res.status(400).json({
                success: false,
                message:
                    "Latitude must be between -90 and 90.",
            });
        }

        // --------------------------------------
        // PREVENT EMPTY DEFAULT LOCATION
        // --------------------------------------

        if (longitude === 0 && latitude === 0) {
            return res.status(400).json({
                success: false,
                message: "A valid GPS location is required.",
            });
        }

        // --------------------------------------
        // NORMALIZE BOTH PAYLOAD FORMATS
        // --------------------------------------

        req.body.latitude = latitude;
        req.body.longitude = longitude;

        // GeoJSON order is longitude first.
        req.body.coordinates = [
            longitude,
            latitude,
        ];

        return next();

    } catch (error) {
        logger.error({
            message: "Driver location validation error",
            error: error.message,
        });

        return res.status(500).json({
            success: false,
            message:
                "Server error during location validation.",
        });
    }
};

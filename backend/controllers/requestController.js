import asyncHandler from "express-async-handler";

import EmergencyRequest from "../models/EmergencyRequest.js";
import Driver from "../models/Driver.js";
import {
    analyzeEmergency,
    recommendHospitals,
} from "../services/ai.service.js";

import {
    REQUEST_STATUS,
    DRIVER_OFFER_STATUS,
    DRIVER_APPROVAL_STATUS,
    DRIVER_AVAILABILITY,
    SEVERITY_LEVEL,
    AMBULANCE_TYPE,
} from "../constants/enums.js";

// ==========================================
// CONFIGURATION
// ==========================================

const OFFER_DURATION_MS = 30 * 1000;
const DISPATCH_RETRY_DELAY_MS = 15 * 1000;
const MAX_LOCATION_AGE_MS = 5 * 60 * 1000;
const MAX_CANDIDATES = 100;
const MAX_DESCRIPTION_LENGTH = 1000;

// ==========================================
// SOCKET HELPERS
// ==========================================

const getIO = (req) => req?.app?.get("io");

const emitRoom = (io, room, event, payload) => {
    if (io && room) {
        io.to(room).emit(event, payload);
    }
};

const emitRequestUpdate = (
    req,
    request,
    event = "status_update"
) => {
    const io = getIO(req);

    if (!io || !request) return;

    const ownerId = request.userId?._id || request.userId;

    const driverId =
        request.assignedDriverId?._id ||
        request.assignedDriverId;

    const payload = {
        requestId: String(request._id),
        status: request.status,
        request,
    };

    emitRoom(io, "admin", event, payload);

    if (ownerId) {
        emitRoom(io, `user:${ownerId}`, event, payload);
    }

    if (driverId) {
        emitRoom(io, `driver:${driverId}`, event, payload);
    }
};

// ==========================================
// VALIDATION HELPERS
// ==========================================

const isValidCoordinates = (coordinates) => {
    if (
        !Array.isArray(coordinates) ||
        coordinates.length !== 2
    ) {
        return false;
    }

    const [longitude, latitude] = coordinates;

    return (
        Number.isFinite(longitude) &&
        Number.isFinite(latitude) &&
        longitude >= -180 &&
        longitude <= 180 &&
        latitude >= -90 &&
        latitude <= 90
    );
};

const hasRealCoordinates = (driver) => {
    const coordinates = driver.location?.coordinates;

    return (
        isValidCoordinates(coordinates) &&
        !(coordinates[0] === 0 && coordinates[1] === 0)
    );
};

const hasFreshLocation = (driver) => {
    if (!driver.lastLocationAt) return false;

    const age =
        Date.now() -
        new Date(driver.lastLocationAt).getTime();

    return (
        Number.isFinite(age) &&
        age >= 0 &&
        age <= MAX_LOCATION_AGE_MS
    );
};

const isVehicleDispatchable = (driver) => {
    return ![
        "UNDER_MAINTENANCE",
        "CRITICAL",
    ].includes(driver.maintenanceStatus);
};

const canReturnOnline = (driver) => {
    return (
        driver.approvalStatus === DRIVER_APPROVAL_STATUS.APPROVED &&
        driver.isOnDuty === true &&
        isVehicleDispatchable(driver) &&
        hasRealCoordinates(driver) &&
        hasFreshLocation(driver)
    );
};

const getRequestOwnerId = (request) =>
    request.userId?._id || request.userId;

const getRequestDriverId = (request) =>
    request.assignedDriverId?._id ||
    request.assignedDriverId;

// ==========================================
// SMART HOSPITAL RECOMMENDATIONS
// Runs independently of ambulance dispatch.
// ==========================================

const generateHospitalRecommendations = async (
    request,
    req
) => {
    if (!request?._id || !request.location?.coordinates) {
        return;
    }

    try {
        const ambulanceType =
            request.ai?.ambulanceTypeRecommended ||
            request.requestedAmbulanceType ||
            AMBULANCE_TYPE.BLS;

        const result = await recommendHospitals({
            location: request.location,
            ambulanceType,
            limit: 5,
            maxDistanceKm: 50,
        });

        const recommendations = Array.isArray(
            result?.recommendations
        )
            ? result.recommendations
            : [];

        const sanitizedRecommendations = recommendations
            .filter(
                (hospital) =>
                    hospital?.hospitalId &&
                    hospital?.name
            )
            .map((hospital) => ({
                hospitalId: hospital.hospitalId,
                name: hospital.name,
                address: hospital.address || "",
                city: hospital.city || "",
                state: hospital.state || "",
                contactNumber:
                    hospital.contactNumber || "",

                location: hospital.location || null,

                distanceKm:
                    Number.isFinite(
                        Number(hospital.distanceKm)
                    )
                        ? Math.max(
                            0,
                            Number(hospital.distanceKm)
                        )
                        : null,

                ambulanceType:
                    hospital.ambulanceType ||
                    ambulanceType,

                capabilities:
                    hospital.capabilities || {},

                specialties:
                    Array.isArray(hospital.specialties)
                        ? hospital.specialties
                        : [],

                facilities:
                    Array.isArray(hospital.facilities)
                        ? hospital.facilities
                        : [],

                averageRating:
                    Number(hospital.averageRating) || 0,

                totalRatings:
                    Number(hospital.totalRatings) || 0,

                recommendationReason:
                    String(
                        hospital.recommendationReason || ""
                    ).slice(0, 500),

                recommendedAt: new Date(),
            }));

        // Prevent an outdated recommendation job from
        // overwriting results for a newer AI ambulance type.
        const updatedRequest =
            await EmergencyRequest.findOneAndUpdate(
                {
                    _id: request._id,
                    "ai.ambulanceTypeRecommended": ambulanceType,
                },
                {
                    $set: {
                        hospitalRecommendations:
                            sanitizedRecommendations,

                        hospitalRecommendationsGeneratedAt:
                            new Date(),

                        hospitalRecommendationsStatus:
                            "COMPLETED",
                    },
                },
                {
                    new: true,
                    runValidators: true,
                }
            );

        if (updatedRequest) {
            emitRequestUpdate(
                req,
                updatedRequest,
                "hospital_recommendations_updated"
            );
        }
    } catch (error) {
        console.error(
            "Smart hospital recommendation failed:",
            error.message
        );

        await EmergencyRequest.findOneAndUpdate(
            {
                _id: request._id,
                "ai.ambulanceTypeRecommended":
                    request.ai?.ambulanceTypeRecommended ||
                    request.requestedAmbulanceType ||
                    AMBULANCE_TYPE.BLS,
            },
            {
                $set: {
                    hospitalRecommendationsStatus: "FAILED",
                    hospitalRecommendationsGeneratedAt:
                        new Date(),
                },
            }
        ).catch((updateError) => {
            console.error(
                "Could not update hospital recommendation status:",
                updateError.message
            );
        });
    }
};

// ==========================================
// PATIENT SELECTS A RECOMMENDED HOSPITAL
// ==========================================

export const selectHospital = asyncHandler(
    async (req, res) => {
        const { id, hospitalId } = req.params;

        const objectIdPattern = /^[0-9a-fA-F]{24}$/;

        if (
            !objectIdPattern.test(id) ||
            !objectIdPattern.test(hospitalId)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid request ID or hospital ID.",
            });
        }

        const request = await EmergencyRequest.findById(id);

        if (!request) {
            return res.status(404).json({
                success: false,
                message: "Emergency request not found.",
            });
        }

        if (
            String(getRequestOwnerId(request)) !==
            String(req.user._id)
        ) {
            return res.status(403).json({
                success: false,
                message:
                    "You are not authorized to select a hospital for this request.",
            });
        }

        const closedStatuses = [
            REQUEST_STATUS.IN_TRANSIT,
            REQUEST_STATUS.COMPLETED,
            REQUEST_STATUS.CANCELLED,
            REQUEST_STATUS.EXPIRED,
        ];

        if (closedStatuses.includes(request.status)) {
            return res.status(400).json({
                success: false,
                message:
                    "Hospital selection is unavailable for this request status.",
            });
        }

        if (
            request.hospitalRecommendationsStatus !==
            "COMPLETED"
        ) {
            return res.status(409).json({
                success: false,
                message:
                    "Hospital recommendations are not ready yet.",
            });
        }

        const selectedRecommendation =
            (request.hospitalRecommendations || []).find(
                (hospital) =>
                    String(hospital.hospitalId) ===
                    String(hospitalId)
            );

        if (!selectedRecommendation) {
            return res.status(400).json({
                success: false,
                message:
                    "This hospital is not in the recommendations for this emergency.",
            });
        }

        const now = new Date();

        request.hospitalId =
            selectedRecommendation.hospitalId;

        request.hospitalName =
            selectedRecommendation.name;

        request.hospitalAddress =
            selectedRecommendation.address || "";

        request.hospitalSelectedAt = now;

        await request.save();

        emitRequestUpdate(
            req,
            request,
            "hospital_selected"
        );

        return res.status(200).json({
            success: true,
            message: "Hospital selected successfully.",
            data: {
                requestId: request._id,
                hospitalId: request.hospitalId,
                hospitalName: request.hospitalName,
                hospitalAddress: request.hospitalAddress,
                hospitalSelectedAt:
                    request.hospitalSelectedAt,
            },
        });
    }
);

// ==========================================
// DRIVER RELEASE
// ==========================================

const releaseDriver = async (driverId, requestId) => {
    if (!driverId || !requestId) return;

    const driver = await Driver.findOne({
        _id: driverId,
        currentRequestId: requestId,
    });

    if (!driver) return;

    driver.currentRequestId = null;

    const shouldBeOnline = canReturnOnline(driver);

    driver.availabilityStatus = shouldBeOnline
        ? DRIVER_AVAILABILITY.ONLINE
        : DRIVER_AVAILABILITY.OFFLINE;

    driver.isAvailable = shouldBeOnline;

    await driver.save();
};

// ==========================================
// SCHEDULE PENDING DISPATCH RETRY
// ==========================================

const scheduleDispatchRetry = async (
    request,
    delayMs = DISPATCH_RETRY_DELAY_MS
) => {
    if (
        !request ||
        request.status !== REQUEST_STATUS.PENDING ||
        request.assignedDriverId
    ) {
        return null;
    }

    if (
        request.dispatchAttempts >= request.maxDispatchAttempts
    ) {
        request.status = REQUEST_STATUS.EXPIRED;
        request.nextDispatchAt = null;

        request.statusHistory.push({
            status: REQUEST_STATUS.EXPIRED,
            changedByRole: "SYSTEM",
            note: "Maximum dispatch attempts reached.",
            changedAt: new Date(),
        });

        await request.save();

        return null;
    }

    request.nextDispatchAt = new Date(
        Date.now() + delayMs
    );

    await request.save();

    return request.nextDispatchAt;
};

// ==========================================
// OFFER NEAREST ELIGIBLE DRIVER
// ==========================================

const offerNearestDriver = async (request, io) => {
    if (
        !request ||
        request.status !== REQUEST_STATUS.PENDING ||
        request.assignedDriverId ||
        request.dispatchAttempts >= request.maxDispatchAttempts
    ) {
        return null;
    }

    const pickupCoordinates =
        request.location?.coordinates;

    if (!isValidCoordinates(pickupCoordinates)) {
        return null;
    }

    const [longitude, latitude] = pickupCoordinates;

    const previouslyOfferedDriverIds = (
        request.driverOffers || []
    ).map((offer) => offer.driverId);

    const candidates = await Driver.find({
        isAvailable: true,
        availabilityStatus: DRIVER_AVAILABILITY.ONLINE,
        approvalStatus: DRIVER_APPROVAL_STATUS.APPROVED,
        isOnDuty: true,
        currentRequestId: null,

        _id: {
            $nin: previouslyOfferedDriverIds,
        },

        "location.coordinates": {
            $ne: [0, 0],
        },

        vehicleType: request.requestedAmbulanceType,

        maintenanceStatus: {
            $nin: [
                "CRITICAL",
                "UNDER_MAINTENANCE",
            ],
        },

        lastLocationAt: {
            $gte: new Date(
                Date.now() - MAX_LOCATION_AGE_MS
            ),
            $lte: new Date(),
        },

        location: {
            $near: {
                $geometry: {
                    type: "Point",
                    coordinates: [
                        longitude,
                        latitude,
                    ],
                },
            },
        },
    }).limit(MAX_CANDIDATES);

    let selectedDriver = null;

    for (const candidate of candidates) {
        const claimedDriver =
            await Driver.findOneAndUpdate(
                {
                    _id: candidate._id,
                    isAvailable: true,
                    availabilityStatus:
                        DRIVER_AVAILABILITY.ONLINE,
                    approvalStatus:
                        DRIVER_APPROVAL_STATUS.APPROVED,
                    isOnDuty: true,
                    currentRequestId: null,

                    "location.coordinates": {
                        $ne: [0, 0],
                    },

                    lastLocationAt: {
                        $gte: new Date(
                            Date.now() - MAX_LOCATION_AGE_MS
                        ),
                        $lte: new Date(),
                    },

                    maintenanceStatus: {
                        $nin: [
                            "CRITICAL",
                            "UNDER_MAINTENANCE",
                        ],
                    },
                },
                {
                    $set: {
                        isAvailable: false,
                        availabilityStatus:
                            DRIVER_AVAILABILITY.BUSY,
                        currentRequestId: request._id,
                    },
                },
                { new: true }
            );

        if (claimedDriver) {
            selectedDriver = claimedDriver;
            break;
        }
    }

    if (!selectedDriver) {
        return null;
    }

    const offeredAt = new Date();

    const expiresAt = new Date(
        offeredAt.getTime() + OFFER_DURATION_MS
    );

    try {
        request.driverOffers.push({
            driverId: selectedDriver._id,
            offeredAt,
            expiresAt,
            response: DRIVER_OFFER_STATUS.PENDING,
        });

        request.dispatchAttempts =
            (request.dispatchAttempts || 0) + 1;

        request.currentOfferExpiresAt = expiresAt;
        request.nextDispatchAt = null;
        request.status = REQUEST_STATUS.OFFERED;

        await request.save();
    } catch (error) {
        await releaseDriver(
            selectedDriver._id,
            request._id
        );

        throw error;
    }

    emitRoom(
        io,
        `driver:${selectedDriver._id}`,
        "new_request",
        {
            requestId: String(request._id),
            emergencyType: request.emergencyType,
            descriptionText: request.descriptionText,
            pickupAddress: request.address,
            location: request.location,
            severity: request.ai?.severity,
            priorityScore: request.ai?.priorityScore,
            expiresAt,
        }
    );

    return selectedDriver;
};
// ==========================================
// CREATE EMERGENCY REQUEST
// ==========================================

export const createRequest = asyncHandler(
    async (req, res) => {
        const {
            emergencyType,
            descriptionText,
            description,
            location,
            address,
            destinationLocation,
            destinationAddress,
            requestedAmbulanceType,
        } = req.body;

        if (
            typeof emergencyType !== "string" ||
            !emergencyType.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "Emergency type is required.",
            });
        }

        if (
            !location ||
            !isValidCoordinates(location.coordinates)
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Valid pickup coordinates are required. Use [longitude, latitude].",
            });
        }

        if (
            destinationLocation &&
            !isValidCoordinates(
                destinationLocation.coordinates
            )
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid destination coordinates.",
            });
        }

        const descriptionValue = String(
            descriptionText || description || ""
        ).trim();

        if (
            descriptionValue.length >
            MAX_DESCRIPTION_LENGTH
        ) {
            return res.status(400).json({
                success: false,
                message: "Description is too long.",
            });
        }

        const ambulanceTypes =
            Object.values(AMBULANCE_TYPE);

        if (
            requestedAmbulanceType &&
            !ambulanceTypes.includes(
                requestedAmbulanceType
            )
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid ambulance type.",
            });
        }

        const initialAmbulanceType =
            requestedAmbulanceType ||
            AMBULANCE_TYPE.BLS;

        const request = await EmergencyRequest.create({
            userId: req.user._id,
            emergencyType: emergencyType.trim(),
            descriptionText: descriptionValue,
            location,
            address: address || "",
            destinationLocation:
                destinationLocation || null,
            destinationAddress:
                destinationAddress || "",
            requestedAmbulanceType:
                initialAmbulanceType,
            status: REQUEST_STATUS.PENDING,
            hospitalRecommendationsStatus: "PENDING",

            ai: {
                emergencyCategory: emergencyType.trim(),
                severity: SEVERITY_LEVEL.HIGH,
                priorityScore: 50,
                ambulanceTypeRecommended: initialAmbulanceType,
                aiSummary:
                    "AI assessment is being prepared. This is not a medical diagnosis.",
                aiRaw: null,
                confidenceScore: null,
                humanReviewed: false,
                reviewedBy: null,
            },

            statusHistory: [
                {
                    status: REQUEST_STATUS.PENDING,
                    changedBy: req.user._id,
                    changedByRole: "USER",
                    note: "Emergency request created.",
                },
            ],
        });

        // Hospital recommendations run independently.
        // They must never delay ambulance dispatch.
        void generateHospitalRecommendations(
            request,
            req
        );

        // AI assessment also runs in the background.
        void analyzeEmergency({
            emergencyType: emergencyType.trim(),
            description: descriptionValue,
        })
            .then(async (aiResult = {}) => {
                const severityValues =
                    Object.values(SEVERITY_LEVEL);

                const aiSeverity =
                    severityValues.includes(aiResult.severity)
                        ? aiResult.severity
                        : SEVERITY_LEVEL.HIGH;

                let priorityScore = 50;

                if (
                    aiResult.priorityScore !== undefined &&
                    aiResult.priorityScore !== null
                ) {
                    const parsedScore =
                        Number(aiResult.priorityScore);

                    if (Number.isFinite(parsedScore)) {
                        priorityScore = Math.min(
                            100,
                            Math.max(0, parsedScore)
                        );
                    }
                } else if (
                    aiResult.priority !== undefined &&
                    aiResult.priority !== null
                ) {
                    const parsedPriority =
                        Number(aiResult.priority);

                    if (Number.isFinite(parsedPriority)) {
                        priorityScore = Math.min(
                            100,
                            Math.max(0, parsedPriority * 10)
                        );
                    }
                }

                const recommendedAmbulanceType =
                    ambulanceTypes.includes(
                        aiResult.ambulanceTypeRecommended
                    )
                        ? aiResult.ambulanceTypeRecommended
                        : initialAmbulanceType;

                const emergencyCategory =
                    typeof aiResult.emergencyCategory === "string" &&
                        aiResult.emergencyCategory.trim()
                        ? aiResult.emergencyCategory
                            .trim()
                            .slice(0, 100)
                        : emergencyType.trim();

                const aiSummary =
                    typeof aiResult.summary === "string"
                        ? aiResult.summary.trim().slice(0, 300)
                        : typeof aiResult.aiSummary === "string"
                            ? aiResult.aiSummary.trim().slice(0, 300)
                            : "AI assessment unavailable. Manual review may be required.";

                const confidenceValue =
                    Number(aiResult.confidenceScore);

                const confidenceScore =
                    aiResult.confidenceScore !== undefined &&
                        aiResult.confidenceScore !== null &&
                        Number.isFinite(confidenceValue)
                        ? Math.min(
                            100,
                            Math.max(0, confidenceValue)
                        )
                        : null;

                const explanation = aiResult.explanation &&
                    typeof aiResult.explanation === "object"
                    ? {
                        explanation:
                            String(aiResult.explanation.explanation || "")
                                .slice(0, 1500),

                        severityReason:
                            String(aiResult.explanation.severityReason || "")
                                .slice(0, 500),

                        priorityReason:
                            String(aiResult.explanation.priorityReason || "")
                                .slice(0, 500),

                        ambulanceReason:
                            String(aiResult.explanation.ambulanceReason || "")
                                .slice(0, 500),

                        reportedInformation:
                            Array.isArray(
                                aiResult.explanation.reportedInformation
                            )
                                ? aiResult.explanation.reportedInformation
                                    .filter(item => typeof item === "string")
                                    .slice(0, 5)
                                    .map(item => item.slice(0, 500))
                                : [],

                        limitations:
                            Array.isArray(aiResult.explanation.limitations)
                                ? aiResult.explanation.limitations
                                    .filter(item => typeof item === "string")
                                    .slice(0, 5)
                                    .map(item => item.slice(0, 500))
                                : [],

                        advisoryOnly: true,
                    }
                    : null;

                const sanitizedAIResult = {
                    emergencyCategory,
                    severity: aiSeverity,
                    priorityScore,
                    ambulanceTypeRecommended:
                        recommendedAmbulanceType,
                    summary: aiSummary,
                    confidenceScore,
                    aiAvailable: aiResult.aiAvailable === true,
                    aiProvider:
                        typeof aiResult.aiProvider === "string"
                            ? aiResult.aiProvider.slice(0, 50)
                            : "UNKNOWN",
                    explanation,
                };

                const updatedRequest =
                    await EmergencyRequest.findByIdAndUpdate(
                        request._id,
                        {
                            $set: {
                                "ai.emergencyCategory":
                                    emergencyCategory,
                                "ai.severity": aiSeverity,
                                "ai.priorityScore":
                                    priorityScore,
                                "ai.ambulanceTypeRecommended":
                                    recommendedAmbulanceType,
                                "ai.aiSummary": aiSummary,
                                "ai.aiRaw": sanitizedAIResult,
                                "ai.confidenceScore":
                                    confidenceScore,
                            },
                        },
                        {
                            new: true,
                            runValidators: true,
                        }
                    );

                if (updatedRequest) {
                    emitRequestUpdate(
                        req,
                        updatedRequest,
                        "ai_assessment_updated"
                    );

                    // Refresh hospital suggestions using the
                    // AI-recommended ambulance type.
                    void generateHospitalRecommendations(
                        updatedRequest,
                        req
                    );
                }
            })
            .catch((error) => {
                console.error(
                    "Background AI assessment failed:",
                    error.message
                );
            });

        // Attempt dispatch immediately; AI does not block it.
        let selectedDriver = null;

        try {
            selectedDriver = await offerNearestDriver(
                request,
                getIO(req)
            );
        } catch (error) {
            console.error(
                "Initial ambulance dispatch failed:",
                error.message
            );
        }

        if (
            !selectedDriver &&
            request.status === REQUEST_STATUS.PENDING
        ) {
            await scheduleDispatchRetry(request);
        }

        emitRoom(
            getIO(req),
            "admin",
            "emergency_created",
            {
                requestId: String(request._id),
                emergencyType: request.emergencyType,
                severity: request.ai?.severity,
                priorityScore:
                    request.ai?.priorityScore,
                status: request.status,
            }
        );

        const populatedRequest =
            await EmergencyRequest.findById(request._id)
                .populate("userId", "name email phone")
                .populate({
                    path: "assignedDriverId",
                    populate: {
                        path: "user",
                        select: "name email phone",
                    },
                });

        emitRequestUpdate(
            req,
            populatedRequest || request,
            "request_created"
        );

        return res.status(201).json({
            success: true,
            message: selectedDriver
                ? "Emergency created. Ambulance offer sent."
                : "Emergency created. Waiting for an available ambulance.",
            data: populatedRequest || request,
        });
    }
);

// ==========================================
// GET MY EMERGENCY REQUESTS
// ==========================================

export const getMyRequests = asyncHandler(
    async (req, res) => {
        const requests = await EmergencyRequest.find({
            userId: req.user._id,
        })
            .populate({
                path: "assignedDriverId",
                populate: {
                    path: "user",
                    select: "name email phone",
                },
            })
            .sort({ createdAt: -1 });

        return res.status(200).json({
            success: true,
            count: requests.length,
            data: {
                requests,
            },
        });
    }
);

// ==========================================
// GET ALL EMERGENCY REQUESTS - ADMIN
// ==========================================

export const getAllRequests = asyncHandler(
    async (req, res) => {
        const requests = await EmergencyRequest.find()
            .populate("userId", "name email phone")
            .populate({
                path: "assignedDriverId",
                populate: {
                    path: "user",
                    select: "name email phone",
                },
            })
            .sort({
                "ai.priorityScore": -1,
                createdAt: -1,
            });

        return res.status(200).json({
            success: true,
            count: requests.length,
            data: {
                requests,
            },
        });
    }
);

// ==========================================
// DRIVER ACCEPTS OFFER
// ==========================================

export const acceptDriverOffer = asyncHandler(
    async (req, res) => {
        const driver = await Driver.findOne({
            user: req.user._id,
        });

        if (!driver) {
            return res.status(404).json({
                success: false,
                message: "Driver profile not found.",
            });
        }

        const now = new Date();

        if (
            !driver.currentRequestId ||
            String(driver.currentRequestId) !==
            String(req.params.id)
        ) {
            return res.status(409).json({
                success: false,
                message:
                    "This offer is no longer assigned to you.",
            });
        }

        const request = await EmergencyRequest.findOneAndUpdate(
            {
                _id: req.params.id,
                status: REQUEST_STATUS.OFFERED,
                currentOfferExpiresAt: {
                    $gt: now,
                },
                driverOffers: {
                    $elemMatch: {
                        driverId: driver._id,
                        response:
                            DRIVER_OFFER_STATUS.PENDING,
                        expiresAt: {
                            $gt: now,
                        },
                    },
                },
            },
            {
                $set: {
                    "driverOffers.$.response":
                        DRIVER_OFFER_STATUS.ACCEPTED,

                    "driverOffers.$.respondedAt": now,

                    assignedDriverId: driver._id,

                    status: REQUEST_STATUS.DISPATCHED,

                    acceptedAt: now,
                    dispatchedAt: now,

                    currentOfferExpiresAt: null,
                    nextDispatchAt: null,
                },

                $push: {
                    statusHistory: {
                        status:
                            REQUEST_STATUS.DISPATCHED,
                        changedBy: req.user._id,
                        changedByRole: "DRIVER",
                        note:
                            "Driver accepted the ambulance offer.",
                        changedAt: now,
                    },
                },
            },
            { new: true }
        );

        if (!request) {
            return res.status(409).json({
                success: false,
                message: "Offer not found or has expired.",
            });
        }

        emitRequestUpdate(
            req,
            request,
            "status_update"
        );

        emitRoom(
            getIO(req),
            "admin",
            "driver_accepted",
            {
                requestId: String(request._id),
                driverId: String(driver._id),
            }
        );

        return res.status(200).json({
            success: true,
            message: "Ambulance offer accepted.",
            data: request,
        });
    }
);

// ==========================================
// DRIVER REJECTS OFFER
// ==========================================

export const rejectDriverOffer = asyncHandler(
    async (req, res) => {
        const driver = await Driver.findOne({
            user: req.user._id,
        });

        if (!driver) {
            return res.status(404).json({
                success: false,
                message: "Driver profile not found.",
            });
        }

        const now = new Date();

        const request = await EmergencyRequest.findOne({
            _id: req.params.id,
            status: REQUEST_STATUS.OFFERED,
            currentOfferExpiresAt: {
                $gt: now,
            },
            driverOffers: {
                $elemMatch: {
                    driverId: driver._id,
                    response:
                        DRIVER_OFFER_STATUS.PENDING,
                    expiresAt: {
                        $gt: now,
                    },
                },
            },
        });

        if (!request) {
            return res.status(404).json({
                success: false,
                message:
                    "Pending offer not found or already expired.",
            });
        }

        if (
            String(driver.currentRequestId) !==
            String(request._id)
        ) {
            return res.status(409).json({
                success: false,
                message:
                    "This offer is no longer assigned to you.",
            });
        }

        const offer = request.driverOffers.find(
            (item) =>
                String(item.driverId) ===
                String(driver._id) &&
                item.response ===
                DRIVER_OFFER_STATUS.PENDING &&
                item.expiresAt &&
                new Date(item.expiresAt) > now
        );

        if (!offer) {
            return res.status(404).json({
                success: false,
                message: "Pending offer not found.",
            });
        }

        offer.response = DRIVER_OFFER_STATUS.REJECTED;
        offer.respondedAt = now;
        offer.rejectionReason = String(
            req.body.reason ||
            "Driver rejected the offer."
        ).slice(0, 300);

        request.currentOfferExpiresAt = null;
        request.status = REQUEST_STATUS.PENDING;

        request.statusHistory.push({
            status: REQUEST_STATUS.PENDING,
            changedBy: req.user._id,
            changedByRole: "DRIVER",
            note: "Driver rejected the ambulance offer.",
            changedAt: now,
        });

        await request.save();

        await releaseDriver(
            driver._id,
            request._id
        );

        await scheduleDispatchRetry(request);

        emitRequestUpdate(
            req,
            request,
            "status_update"
        );

        emitRoom(
            getIO(req),
            "admin",
            "driver_rejected",
            {
                requestId: String(request._id),
                driverId: String(driver._id),
                nextDispatchAt: request.nextDispatchAt,
            }
        );

        return res.status(200).json({
            success: true,
            message:
                request.status === REQUEST_STATUS.EXPIRED
                    ? "Offer rejected. Maximum dispatch attempts reached."
                    : "Offer rejected. Another dispatch attempt has been scheduled.",
            data: request,
        });
    }
);
// ==========================================
// ADMIN MANUAL DRIVER ASSIGNMENT
// ==========================================

export const assignDriver = asyncHandler(
    async (req, res) => {
        const { driverId } = req.body;

        if (!driverId) {
            return res.status(400).json({
                success: false,
                message: "Driver ID is required.",
            });
        }

        const request =
            await EmergencyRequest.findById(req.params.id);

        if (!request) {
            return res.status(404).json({
                success: false,
                message: "Request not found.",
            });
        }

        if (
            [
                REQUEST_STATUS.COMPLETED,
                REQUEST_STATUS.CANCELLED,
                REQUEST_STATUS.EXPIRED,
            ].includes(request.status)
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Cannot assign a driver to a closed request.",
            });
        }

        if (request.assignedDriverId) {
            return res.status(409).json({
                success: false,
                message:
                    "This request already has an assigned driver.",
            });
        }

        const driver =
            await Driver.findOneAndUpdate(
                {
                    _id: driverId,
                    approvalStatus:
                        DRIVER_APPROVAL_STATUS.APPROVED,
                    isAvailable: true,
                    availabilityStatus:
                        DRIVER_AVAILABILITY.ONLINE,
                    isOnDuty: true,
                    currentRequestId: null,
                    vehicleType:
                        request.requestedAmbulanceType,
                    "location.coordinates": {
                        $ne: [0, 0],
                    },
                    maintenanceStatus: {
                        $nin: [
                            "CRITICAL",
                            "UNDER_MAINTENANCE",
                        ],
                    },
                    lastLocationAt: {
                        $gte: new Date(
                            Date.now() -
                            MAX_LOCATION_AGE_MS
                        ),
                        $lte: new Date(),
                    },
                },
                {
                    $set: {
                        isAvailable: false,
                        availabilityStatus:
                            DRIVER_AVAILABILITY.BUSY,
                        currentRequestId: request._id,
                    },
                },
                { new: true }
            );

        if (!driver) {
            return res.status(409).json({
                success: false,
                message:
                    "Driver is unavailable, not approved, off duty, has an incompatible ambulance type, or has outdated GPS.",
            });
        }

        try {
            const now = new Date();
            const driversToRelease = [];

            request.driverOffers.forEach((offer) => {
                if (
                    offer.response ===
                    DRIVER_OFFER_STATUS.PENDING
                ) {
                    offer.response =
                        DRIVER_OFFER_STATUS.EXPIRED;

                    offer.respondedAt = now;

                    driversToRelease.push(
                        String(offer.driverId)
                    );
                }
            });

            request.assignedDriverId = driver._id;
            request.assignmentType = "MANUAL";
            request.status = REQUEST_STATUS.DISPATCHED;
            request.dispatchedAt = now;
            request.currentOfferExpiresAt = null;
            request.nextDispatchAt = null;

            request.statusHistory.push({
                status: REQUEST_STATUS.DISPATCHED,
                changedBy: req.user._id,
                changedByRole: "ADMIN",
                note:
                    "Driver manually assigned by admin.",
                changedAt: now,
            });

            await request.save();

            for (const oldDriverId of driversToRelease) {
                await releaseDriver(
                    oldDriverId,
                    request._id
                );
            }
        } catch (error) {
            await releaseDriver(
                driver._id,
                request._id
            );

            throw error;
        }

        emitRoom(
            getIO(req),
            `driver:${driver._id}`,
            "new_request",
            {
                requestId: String(request._id),
                emergencyType: request.emergencyType,
                descriptionText:
                    request.descriptionText,
                pickupAddress: request.address,
                location: request.location,
                severity: request.ai?.severity,
                priorityScore:
                    request.ai?.priorityScore,
                status: request.status,
            }
        );

        emitRequestUpdate(
            req,
            request,
            "status_update"
        );

        return res.status(200).json({
            success: true,
            message: "Driver manually assigned.",
            data: request,
        });
    }
);

// ==========================================
// CANCEL EMERGENCY REQUEST
// ==========================================

export const cancelRequest = asyncHandler(
    async (req, res) => {
        const request =
            await EmergencyRequest.findById(req.params.id);

        if (!request) {
            return res.status(404).json({
                success: false,
                message: "Request not found.",
            });
        }

        const isAdmin = req.user.role === "ADMIN";

        const isOwner =
            String(getRequestOwnerId(request)) ===
            String(req.user._id);

        if (!isAdmin && !isOwner) {
            return res.status(403).json({
                success: false,
                message:
                    "You cannot cancel this request.",
            });
        }

        if (
            [
                REQUEST_STATUS.COMPLETED,
                REQUEST_STATUS.CANCELLED,
                REQUEST_STATUS.EXPIRED,
            ].includes(request.status)
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "This request is already closed.",
            });
        }

        const now = new Date();

        request.status = REQUEST_STATUS.CANCELLED;
        request.cancelledAt = now;

        request.cancellationReason = String(
            req.body.reason ||
            "Cancelled by user."
        ).slice(0, 500);

        request.currentOfferExpiresAt = null;
        request.nextDispatchAt = null;

        const driversToRelease = new Set();

        if (request.assignedDriverId) {
            driversToRelease.add(
                String(getRequestDriverId(request))
            );
        }

        request.driverOffers.forEach((offer) => {
            if (
                offer.response ===
                DRIVER_OFFER_STATUS.PENDING
            ) {
                offer.response =
                    DRIVER_OFFER_STATUS.EXPIRED;

                offer.respondedAt = now;

                driversToRelease.add(
                    String(offer.driverId)
                );
            }
        });

        request.statusHistory.push({
            status: REQUEST_STATUS.CANCELLED,
            changedBy: req.user._id,
            changedByRole: req.user.role,
            note: request.cancellationReason,
            changedAt: now,
        });

        await request.save();

        for (const driverId of driversToRelease) {
            await releaseDriver(
                driverId,
                request._id
            );

            emitRoom(
                getIO(req),
                `driver:${driverId}`,
                "offer_expired",
                {
                    requestId: String(request._id),
                }
            );
        }

        emitRequestUpdate(
            req,
            request,
            "status_update"
        );

        emitRoom(
            getIO(req),
            "admin",
            "emergency_cancelled",
            {
                requestId: String(request._id),
            }
        );

        return res.status(200).json({
            success: true,
            message: "Emergency request cancelled.",
            data: request,
        });
    }
);

// ==========================================
// PROCESS EXPIRED OFFERS AND RETRIES
// ==========================================

let isProcessingExpiredOffers = false;

export const processExpiredDriverOffers = async () => {
    if (isProcessingExpiredOffers) return;

    isProcessingExpiredOffers = true;

    try {
        const now = new Date();
        const io = globalThis.__ambulanceIO;

        // ----------------------------------
        // A. EXPIRE OLD DRIVER OFFERS
        // ----------------------------------

        const expiredRequests =
            await EmergencyRequest.find({
                status: REQUEST_STATUS.OFFERED,
                currentOfferExpiresAt: {
                    $lte: now,
                },
            }).limit(100);

        for (const request of expiredRequests) {
            const expiredDrivers = [];

            request.driverOffers.forEach((offer) => {
                if (
                    offer.response ===
                    DRIVER_OFFER_STATUS.PENDING &&
                    offer.expiresAt &&
                    new Date(offer.expiresAt) <= now
                ) {
                    offer.response =
                        DRIVER_OFFER_STATUS.EXPIRED;

                    offer.respondedAt = now;

                    expiredDrivers.push(
                        String(offer.driverId)
                    );
                }
            });

            request.currentOfferExpiresAt = null;
            request.status = REQUEST_STATUS.PENDING;

            request.statusHistory.push({
                status: REQUEST_STATUS.PENDING,
                changedByRole: "SYSTEM",
                note:
                    "Driver offer expired. Another dispatch attempt is being scheduled.",
                changedAt: now,
            });

            await request.save();

            for (const driverId of expiredDrivers) {
                emitRoom(
                    io,
                    `driver:${driverId}`,
                    "offer_expired",
                    {
                        requestId: String(request._id),
                    }
                );

                await releaseDriver(
                    driverId,
                    request._id
                );
            }

            if (
                request.dispatchAttempts >=
                request.maxDispatchAttempts
            ) {
                request.status = REQUEST_STATUS.EXPIRED;
                request.nextDispatchAt = null;

                request.statusHistory.push({
                    status: REQUEST_STATUS.EXPIRED,
                    changedByRole: "SYSTEM",
                    note:
                        "Maximum dispatch attempts reached.",
                    changedAt: new Date(),
                });

                await request.save();

                emitRoom(
                    io,
                    "admin",
                    "dispatch_exhausted",
                    {
                        requestId: String(request._id),
                    }
                );

                emitRoom(
                    io,
                    `user:${request.userId}`,
                    "status_update",
                    {
                        requestId: String(request._id),
                        status: REQUEST_STATUS.EXPIRED,
                        request,
                    }
                );

                continue;
            }

            await scheduleDispatchRetry(request);
        }

        // ----------------------------------
        // B. RETRY PENDING REQUESTS
        // ----------------------------------

        const pendingRequests =
            await EmergencyRequest.find({
                status: REQUEST_STATUS.PENDING,
                assignedDriverId: null,

                $expr: {
                    $lt: [
                        "$dispatchAttempts",
                        "$maxDispatchAttempts",
                    ],
                },

                $or: [
                    {
                        nextDispatchAt: null,
                    },
                    {
                        nextDispatchAt: {
                            $lte: now,
                        },
                    },
                ],
            })
                .sort({
                    "ai.priorityScore": -1,
                    createdAt: 1,
                })
                .limit(50);

        for (const request of pendingRequests) {
            try {
                const selectedDriver =
                    await offerNearestDriver(
                        request,
                        io
                    );

                if (!selectedDriver) {
                    await scheduleDispatchRetry(request);
                } else {
                    emitRoom(
                        io,
                        "admin",
                        "dispatch_retry_succeeded",
                        {
                            requestId: String(request._id),
                            driverId:
                                String(selectedDriver._id),
                        }
                    );
                }
            } catch (retryError) {
                console.error(
                    `Pending dispatch retry failed (${request._id}):`,
                    retryError.message
                );

                const latestRequest =
                    await EmergencyRequest.findOne({
                        _id: request._id,
                        status: REQUEST_STATUS.PENDING,
                        assignedDriverId: null,
                    });

                if (latestRequest) {
                    await scheduleDispatchRetry(
                        latestRequest
                    );
                }
            }
        }
    } catch (error) {
        console.error(
            "Dispatch background worker failed:",
            error.message
        );
    } finally {
        isProcessingExpiredOffers = false;
    }
};

// ==========================================
// UPDATE REQUEST STATUS
// ==========================================

export const updateRequestStatus = asyncHandler(
    async (req, res) => {
        const { status } = req.body;

        const transitions = {
            [REQUEST_STATUS.DISPATCHED]: [
                REQUEST_STATUS.ARRIVED,
            ],

            [REQUEST_STATUS.ARRIVED]: [
                REQUEST_STATUS.IN_TRANSIT,
            ],

            [REQUEST_STATUS.IN_TRANSIT]: [
                REQUEST_STATUS.COMPLETED,
            ],
        };

        if (!Object.values(REQUEST_STATUS).includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Invalid request status.",
            });
        }

        const request =
            await EmergencyRequest.findById(req.params.id);

        if (!request) {
            return res.status(404).json({
                success: false,
                message: "Request not found.",
            });
        }

        const isAdmin = req.user.role === "ADMIN";

        let driver = null;

        if (!isAdmin) {
            if (req.user.role !== "DRIVER") {
                return res.status(403).json({
                    success: false,
                    message:
                        "You are not authorized to update this request.",
                });
            }

            driver = await Driver.findOne({
                user: req.user._id,
            });

            if (!driver) {
                return res.status(404).json({
                    success: false,
                    message: "Driver profile not found.",
                });
            }

            const assignedDriverId =
                getRequestDriverId(request);

            if (
                !assignedDriverId ||
                String(assignedDriverId) !==
                String(driver._id) ||
                !driver.currentRequestId ||
                String(driver.currentRequestId) !==
                String(request._id)
            ) {
                return res.status(403).json({
                    success: false,
                    message:
                        "This request is not currently assigned to you.",
                });
            }
        }

        if (
            !(transitions[request.status] || []).includes(status)
        ) {
            return res.status(400).json({
                success: false,
                message:
                    `Cannot change status from ${request.status} to ${status}.`,
            });
        }

        const now = new Date();
        const previousStatus = request.status;

        const updatedRequest =
            await EmergencyRequest.findOneAndUpdate(
                {
                    _id: request._id,
                    status: previousStatus,

                    ...(driver
                        ? { assignedDriverId: driver._id }
                        : {}),
                },
                {
                    $set: {
                        status,

                        ...(status === REQUEST_STATUS.ARRIVED
                            ? { arrivedAt: now }
                            : {}),

                        ...(status === REQUEST_STATUS.IN_TRANSIT
                            ? { enrouteAt: now }
                            : {}),

                        ...(status === REQUEST_STATUS.COMPLETED
                            ? { completedAt: now }
                            : {}),
                    },

                    $push: {
                        statusHistory: {
                            status,
                            changedBy: req.user._id,
                            changedByRole: req.user.role,
                            note:
                                `Request status changed to ${status}.`,
                            changedAt: now,
                        },
                    },
                },
                {
                    new: true,
                    runValidators: true,
                }
            );

        if (!updatedRequest) {
            return res.status(409).json({
                success: false,
                message:
                    "Request was updated by another operation. Refresh and try again.",
            });
        }

        if (status === REQUEST_STATUS.COMPLETED) {
            const assignedDriverId =
                getRequestDriverId(updatedRequest);

            const activeDriver =
                driver ||
                await Driver.findById(assignedDriverId);

            if (
                activeDriver &&
                String(activeDriver.currentRequestId) ===
                String(updatedRequest._id)
            ) {
                activeDriver.currentRequestId = null;

                activeDriver.totalTrips =
                    (activeDriver.totalTrips || 0) + 1;

                activeDriver.completedTrips =
                    (activeDriver.completedTrips || 0) + 1;

                const shouldReturnOnline =
                    canReturnOnline(activeDriver);

                activeDriver.availabilityStatus =
                    shouldReturnOnline
                        ? DRIVER_AVAILABILITY.ONLINE
                        : DRIVER_AVAILABILITY.OFFLINE;

                activeDriver.isAvailable =
                    shouldReturnOnline;

                await activeDriver.save();
            }
        }

        emitRequestUpdate(
            req,
            updatedRequest,
            "status_update"
        );

        return res.status(200).json({
            success: true,
            message:
                "Request status updated successfully.",
            data: updatedRequest,
        });
    }
);
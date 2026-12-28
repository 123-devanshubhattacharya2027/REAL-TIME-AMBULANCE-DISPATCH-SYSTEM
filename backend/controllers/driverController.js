import asyncHandler from "express-async-handler";

import User from "../models/User.js";
import Driver from "../models/Driver.js";
import EmergencyRequest from "../models/EmergencyRequest.js";

import { predictETA } from "../services/ai.service.js";

import {
    REQUEST_STATUS,
    DRIVER_OFFER_STATUS,
    DRIVER_APPROVAL_STATUS,
    DRIVER_AVAILABILITY,
} from "../constants/enums.js";

// ==========================================
// CONSTANTS
// ==========================================

const REQUIRED_DOCUMENTS = [
    "DRIVING_LICENSE",
    "IDENTITY_PROOF",
    "VEHICLE_REGISTRATION",
    "INSURANCE",
];

const ALLOWED_DOCUMENT_TYPES = [
    ...REQUIRED_DOCUMENTS,
    "MEDICAL_CERTIFICATE",
    "OTHER",
];

const REQUIRED_EXPIRY_DOCUMENTS = [
    "DRIVING_LICENSE",
    "INSURANCE",
];

const MAX_LOCATION_AGE_MS = 5 * 60 * 1000;

// ==========================================
// HELPERS
// ==========================================

const getIO = (req) => req.app.get("io");

const emitToRooms = (io, rooms, event, payload) => {
    if (!io) return;

    [...new Set(rooms.filter(Boolean))].forEach((room) => {
        io.to(room).emit(event, payload);
    });
};

const findMyDriver = async (userId) => {
    return Driver.findOne({ user: userId });
};

const getRequestOwnerId = (request) => {
    return request.userId || request.user;
};

const getAssignedDriverId = (request) => {
    return request.assignedDriverId || request.assignedDriver;
};

const isValidDate = (value) => {
    return !Number.isNaN(new Date(value).getTime());
};

const isDocumentExpired = (document) => {
    return (
        document.expiryDate &&
        new Date(document.expiryDate).getTime() < Date.now()
    );
};

const getMissingDocuments = (documents = []) => {
    return REQUIRED_DOCUMENTS.filter((requiredType) => {
        const document = documents.find(
            (item) => item.documentType === requiredType
        );

        return (
            !document ||
            !document.documentUrl ||
            !document.verified ||
            isDocumentExpired(document)
        );
    });
};

const isValidDocumentUrl = (value) => {
    try {
        const parsedUrl = new URL(value);

        return (
            ["http:", "https:"].includes(parsedUrl.protocol) &&
            !parsedUrl.username &&
            !parsedUrl.password
        );
    } catch {
        return false;
    }
};

const hasFreshLocation = (driver) => {
    if (!driver.lastLocationAt) {
        return false;
    }

    const locationAge =
        Date.now() - new Date(driver.lastLocationAt).getTime();

    return (
        Number.isFinite(locationAge) &&
        locationAge >= 0 &&
        locationAge <= MAX_LOCATION_AGE_MS
    );
};

const hasValidLocation = (driver) => {
    const coordinates = driver.location?.coordinates;

    if (!Array.isArray(coordinates) || coordinates.length !== 2) {
        return false;
    }

    const [longitude, latitude] = coordinates;

    return (
        Number.isFinite(longitude) &&
        Number.isFinite(latitude) &&
        longitude >= -180 &&
        longitude <= 180 &&
        latitude >= -90 &&
        latitude <= 90 &&
        !(longitude === 0 && latitude === 0)
    );
};

// ==========================================
// CREATE DRIVER - ADMIN
// ==========================================

export const createDriver = asyncHandler(async (req, res) => {
    const {
        userId,
        vehicleNumber,
        location,
        vehicleType,
        vehicleModel,
    } = req.body;

    if (!userId || !vehicleNumber) {
        res.status(400);
        throw new Error("userId and vehicleNumber are required");
    }

    // Verify that the account exists and belongs to a DRIVER.
    const user = await User.findById(userId).select("role isActive");

    if (!user) {
        res.status(404);
        throw new Error("User account not found");
    }

    if (user.role !== "DRIVER") {
        res.status(400);
        throw new Error(
            "A driver profile can only be created for a DRIVER account"
        );
    }

    if (!user.isActive) {
        res.status(403);
        throw new Error("This user account is deactivated");
    }

    const existingDriver = await Driver.findOne({
        user: userId,
    });

    if (existingDriver) {
        res.status(409);
        throw new Error("Driver profile already exists");
    }

    let coordinates = [0, 0];

    if (location !== undefined) {
        if (
            !Array.isArray(location) ||
            location.length !== 2 ||
            !location.every((value) =>
                Number.isFinite(Number(value))
            )
        ) {
            res.status(400);
            throw new Error(
                "Location must contain [longitude, latitude]"
            );
        }

        const longitude = Number(location[0]);
        const latitude = Number(location[1]);

        if (
            longitude < -180 ||
            longitude > 180 ||
            latitude < -90 ||
            latitude > 90
        ) {
            res.status(400);
            throw new Error("Invalid location coordinates");
        }

        coordinates = [longitude, latitude];
    }

    const driver = await Driver.create({
        user: userId,
        vehicleNumber,
        vehicleType: vehicleType || "BLS",
        vehicleModel,

        location: {
            type: "Point",
            coordinates,
        },

        approvalStatus: DRIVER_APPROVAL_STATUS.PENDING,
        availabilityStatus: DRIVER_AVAILABILITY.OFFLINE,

        isAvailable: false,
        isOnDuty: false,
    });

    res.status(201).json({
        success: true,
        message: "Driver profile created. Awaiting admin approval.",
        data: driver,
    });
});

// ==========================================
// GET ALL DRIVERS - ADMIN
// ==========================================

export const getDrivers = asyncHandler(async (req, res) => {
    const drivers = await Driver.find()
        .populate("user", "name email role phone")
        .sort({ createdAt: -1 });

    res.status(200).json({
        success: true,
        count: drivers.length,
        data: {
            drivers,
        },
    });
});

// ==========================================
// DRIVER: SUBMIT VERIFICATION DOCUMENTS
// ==========================================

export const submitDriverDocuments = asyncHandler(async (req, res) => {
    const { documents } = req.body;

    if (!Array.isArray(documents) || documents.length === 0) {
        res.status(400);
        throw new Error("Please provide at least one document");
    }

    const driver = await findMyDriver(req.user._id);

    if (!driver) {
        res.status(404);
        throw new Error("Driver profile not found");
    }

    if (
        driver.approvalStatus === DRIVER_APPROVAL_STATUS.APPROVED ||
        driver.approvalStatus === DRIVER_APPROVAL_STATUS.SUSPENDED
    ) {
        res.status(403);
        throw new Error(
            "Documents cannot be submitted for this driver account"
        );
    }

    // Validate submitted documents before modifying the database.
    for (const item of documents) {
        if (
            !item.documentType ||
            !ALLOWED_DOCUMENT_TYPES.includes(item.documentType)
        ) {
            res.status(400);
            throw new Error(
                `Invalid document type: ${item.documentType}`
            );
        }

        if (
            typeof item.documentUrl !== "string" ||
            !item.documentUrl.trim()
        ) {
            res.status(400);
            throw new Error(
                `A document reference is required for ${item.documentType}`
            );
        }

        if (!isValidDocumentUrl(item.documentUrl.trim())) {
            res.status(400);
            throw new Error(
                `Invalid document URL for ${item.documentType}`
            );
        }

        // Driving licence and insurance must have expiry dates.
        if (
            REQUIRED_EXPIRY_DOCUMENTS.includes(item.documentType) &&
            !item.expiryDate
        ) {
            res.status(400);
            throw new Error(
                `Expiry date is required for ${item.documentType}`
            );
        }

        if (
            item.expiryDate &&
            !isValidDate(item.expiryDate)
        ) {
            res.status(400);
            throw new Error(
                `Invalid expiry date for ${item.documentType}`
            );
        }

        if (
            item.expiryDate &&
            new Date(item.expiryDate).getTime() < Date.now()
        ) {
            res.status(400);
            throw new Error(
                `${item.documentType} is already expired`
            );
        }
    }

    // Prevent duplicate document types in one submission.
    const submittedTypes = documents.map(
        (item) => item.documentType
    );

    if (new Set(submittedTypes).size !== submittedTypes.length) {
        res.status(400);
        throw new Error(
            "Only one document of each type can be submitted per request"
        );
    }

    // Update existing documents or add new ones.
    for (const item of documents) {
        const existingDocument = driver.documents.find(
            (document) =>
                document.documentType === item.documentType
        );

        if (existingDocument) {
            existingDocument.documentUrl =
                item.documentUrl.trim();

            existingDocument.expiryDate = item.expiryDate
                ? new Date(item.expiryDate)
                : null;

            // Changed documents must be reviewed again.
            existingDocument.verified = false;
            existingDocument.verifiedAt = null;
        } else {
            driver.documents.push({
                documentType: item.documentType,
                documentUrl: item.documentUrl.trim(),

                expiryDate: item.expiryDate
                    ? new Date(item.expiryDate)
                    : null,

                verified: false,
                verifiedAt: null,
            });
        }
    }

    driver.approvalStatus = DRIVER_APPROVAL_STATUS.PENDING;
    driver.verificationNotes = "";
    driver.verifiedAt = null;

    driver.isAvailable = false;
    driver.isOnDuty = false;
    driver.availabilityStatus = DRIVER_AVAILABILITY.OFFLINE;

    await driver.save();

    emitToRooms(
        getIO(req),
        ["admin"],
        "driver_verification_submitted",
        {
            driverId: driver._id,
            userId: req.user._id,
            approvalStatus: driver.approvalStatus,
        }
    );

    res.status(200).json({
        success: true,
        message:
            "Documents submitted successfully. Awaiting admin verification.",

        data: {
            driverId: driver._id,
            approvalStatus: driver.approvalStatus,
            documents: driver.documents,
        },
    });
});

// ==========================================
// ADMIN: GET PENDING DRIVER APPLICATIONS
// ==========================================

export const getPendingDriverApplications = asyncHandler(
    async (req, res) => {
        const drivers = await Driver.find({
            approvalStatus: DRIVER_APPROVAL_STATUS.PENDING,
        })
            .populate("user", "name email role phone")
            .sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            count: drivers.length,
            data: drivers,
        });
    }
);

// ==========================================
// ADMIN: GET DRIVER VERIFICATION DETAILS
// ==========================================

export const getDriverVerificationDetails = asyncHandler(
    async (req, res) => {
        const { id } = req.params;

        const driver = await Driver.findById(id)
            .populate("user", "name email role phone");

        if (!driver) {
            res.status(404);
            throw new Error("Driver application not found");
        }

        res.status(200).json({
            success: true,
            data: driver,
        });
    }
);
// ==========================================
// ADMIN: REVIEW DRIVER APPLICATION
// ==========================================

export const reviewDriverApplication = asyncHandler(
    async (req, res) => {
        const { id } = req.params;

        const {
            status: requestedStatus,
            approvalStatus,
            verificationNotes = "",
            documentReviews = [],
        } = req.body;

        // Accept both status and approvalStatus.
        const status = requestedStatus || approvalStatus;

        const allowedStatuses = [
            DRIVER_APPROVAL_STATUS.APPROVED,
            DRIVER_APPROVAL_STATUS.REJECTED,
            DRIVER_APPROVAL_STATUS.PENDING,
        ];

        if (!allowedStatuses.includes(status)) {
            res.status(400);
            throw new Error(
                "Status must be APPROVED, REJECTED or PENDING"
            );
        }

        if (
            typeof verificationNotes !== "string" ||
            verificationNotes.length > 500
        ) {
            res.status(400);
            throw new Error(
                "Verification notes must be a string of up to 500 characters"
            );
        }

        if (
            !Array.isArray(documentReviews) ||
            documentReviews.some(
                (review) =>
                    !review ||
                    typeof review !== "object" ||
                    Array.isArray(review)
            )
        ) {
            res.status(400);
            throw new Error(
                "documentReviews must be an array of valid review objects"
            );
        }

        // Prevent duplicate reviews for the same document.
        const reviewedDocumentIds = documentReviews.map(
            (review) => String(review.documentId || "")
        );

        if (
            new Set(reviewedDocumentIds).size !==
            reviewedDocumentIds.length
        ) {
            res.status(400);
            throw new Error(
                "A document can only be reviewed once per request"
            );
        }

        const driver = await Driver.findById(id);

        if (!driver) {
            res.status(404);
            throw new Error("Driver application not found");
        }

        if (
            driver.approvalStatus ===
            DRIVER_APPROVAL_STATUS.SUSPENDED
        ) {
            res.status(403);
            throw new Error(
                "Suspended driver accounts cannot be reviewed through this endpoint"
            );
        }

        // Review individual documents.
        for (const review of documentReviews) {
            if (
                !review.documentId ||
                typeof review.verified !== "boolean"
            ) {
                res.status(400);
                throw new Error(
                    "Each document review requires documentId and verified"
                );
            }

            const document = driver.documents.id(
                review.documentId
            );

            if (!document) {
                res.status(404);
                throw new Error(
                    `Document not found: ${review.documentId}`
                );
            }

            if (
                review.verified &&
                isDocumentExpired(document)
            ) {
                res.status(400);
                throw new Error(
                    `${document.documentType} is expired and cannot be verified`
                );
            }

            document.verified = review.verified;

            document.verifiedAt = review.verified
                ? new Date()
                : null;
        }

        // Approval requires all four required documents.
        if (status === DRIVER_APPROVAL_STATUS.APPROVED) {
            const missingDocuments = getMissingDocuments(
                driver.documents
            );

            if (missingDocuments.length > 0) {
                res.status(400);
                throw new Error(
                    `Cannot approve driver. Missing, unverified or expired documents: ${missingDocuments.join(", ")}`
                );
            }

            driver.approvalStatus =
                DRIVER_APPROVAL_STATUS.APPROVED;

            driver.verifiedAt = new Date();
            driver.verificationNotes = verificationNotes.trim();

            // Approval does not automatically put the driver online.
            driver.availabilityStatus =
                DRIVER_AVAILABILITY.OFFLINE;

            driver.isAvailable = false;
            driver.isOnDuty = false;
        }

        // Reject application.
        if (status === DRIVER_APPROVAL_STATUS.REJECTED) {
            if (!verificationNotes.trim()) {
                res.status(400);
                throw new Error(
                    "Please provide a rejection reason"
                );
            }

            driver.approvalStatus =
                DRIVER_APPROVAL_STATUS.REJECTED;

            driver.verificationNotes =
                verificationNotes.trim();

            driver.verifiedAt = null;

            driver.availabilityStatus =
                DRIVER_AVAILABILITY.OFFLINE;

            driver.isAvailable = false;
            driver.isOnDuty = false;
        }

        // Keep application pending.
        if (status === DRIVER_APPROVAL_STATUS.PENDING) {
            driver.approvalStatus =
                DRIVER_APPROVAL_STATUS.PENDING;

            driver.verificationNotes =
                verificationNotes.trim();

            driver.verifiedAt = null;

            driver.availabilityStatus =
                DRIVER_AVAILABILITY.OFFLINE;

            driver.isAvailable = false;
            driver.isOnDuty = false;
        }

        await driver.save();

        await driver.populate(
            "user",
            "name email role phone"
        );

        // Notify admin, driver room and driver's personal user room.
        emitToRooms(
            getIO(req),
            [
                "admin",
                `driver:${driver._id}`,
                driver.user?._id
                    ? `user:${driver.user._id}`
                    : null,
            ],
            "driver_verification_updated",
            {
                driverId: driver._id,
                approvalStatus: driver.approvalStatus,
                verificationNotes: driver.verificationNotes,
            }
        );

        res.status(200).json({
            success: true,

            message: `Driver application ${status.toLowerCase()} successfully`,

            data: driver,
        });
    }
);

// ==========================================
// GET MY DRIVER PROFILE
// ==========================================

export const getMyDriverProfile = asyncHandler(async (req, res) => {
    // Do not expose private document storage URLs in the driver's profile.
    const driver = await Driver.findOne({
        user: req.user._id,
    }).select("-documents.documentUrl");

    if (!driver) {
        res.status(404);
        throw new Error("Driver profile not found");
    }

    await driver.populate(
        "user",
        "name email role phone"
    );

    res.status(200).json({
        success: true,
        data: driver,
    });
});

// ==========================================
// GET ASSIGNED REQUESTS
// ==========================================

export const getAssignedRequests = asyncHandler(async (req, res) => {
    const driver = await findMyDriver(req.user._id);

    if (!driver) {
        res.status(404);
        throw new Error("Driver profile not found");
    }

    const requests = await EmergencyRequest.find({
        assignedDriverId: driver._id,

        status: {
            $nin: [
                REQUEST_STATUS.COMPLETED,
                REQUEST_STATUS.CANCELLED,
                REQUEST_STATUS.EXPIRED,
            ],
        },
    })
        .populate("userId", "name email phone")
        .sort({ createdAt: -1 });

    res.status(200).json({
        success: true,
        count: requests.length,
        data: requests,
    });
});

// ==========================================
// GET MY PENDING AMBULANCE OFFER
// ==========================================

export const getMyPendingOffer = asyncHandler(async (req, res) => {
    const driver = await findMyDriver(req.user._id);

    if (!driver) {
        res.status(404);
        throw new Error("Driver profile not found");
    }

    if (!driver.currentRequestId) {
        return res.status(200).json({
            success: true,
            data: null,
        });
    }

    const now = new Date();

    const request = await EmergencyRequest.findOne({
        _id: driver.currentRequestId,
        status: REQUEST_STATUS.OFFERED,
        currentOfferExpiresAt: { $gt: now },

        driverOffers: {
            $elemMatch: {
                driverId: driver._id,
                response: DRIVER_OFFER_STATUS.PENDING,
                expiresAt: { $gt: now },
            },
        },
    }).populate("userId", "name phone");

    if (!request) {
        return res.status(200).json({
            success: true,
            data: null,
        });
    }

    const activeOffer = request.driverOffers.find(
        (offer) =>
            String(offer.driverId) === String(driver._id) &&
            offer.response === DRIVER_OFFER_STATUS.PENDING &&
            offer.expiresAt &&
            new Date(offer.expiresAt) > now
    );

    if (!activeOffer) {
        return res.status(200).json({
            success: true,
            data: null,
        });
    }

    return res.status(200).json({
        success: true,
        data: {
            _id: String(request._id),
            requestId: String(request._id),
            emergencyType: request.emergencyType,
            descriptionText: request.descriptionText,
            pickupAddress: request.address,
            location: request.location,
            severity: request.ai?.severity,
            priorityScore: request.ai?.priorityScore,
            expiresAt: activeOffer.expiresAt,
            status: request.status,
            user: request.userId,
        },
    });
});

// ==========================================
// DRIVER REQUEST STATUS UPDATE
// ==========================================

export const updateRequestStatus = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { status } = req.body;

    const allowedStatuses = [
        REQUEST_STATUS.ARRIVED,
        REQUEST_STATUS.IN_TRANSIT,
        REQUEST_STATUS.COMPLETED,
    ];

    if (!allowedStatuses.includes(status)) {
        res.status(400);
        throw new Error("Invalid request status");
    }

    const driver = await findMyDriver(req.user._id);

    if (!driver) {
        res.status(404);
        throw new Error("Driver profile not found");
    }

    const request = await EmergencyRequest.findById(id);

    if (!request) {
        res.status(404);
        throw new Error("Emergency request not found");
    }

    const assignedDriverId = getAssignedDriverId(request);

    if (
        !assignedDriverId ||
        String(assignedDriverId) !== String(driver._id)
    ) {
        res.status(403);
        throw new Error(
            "You are not assigned to this request"
        );
    }

    // Every driver status update requires a matching active assignment.
    if (
        !driver.currentRequestId ||
        String(driver.currentRequestId) !== String(request._id)
    ) {
        res.status(409);
        throw new Error(
            "Your active assignment does not match this emergency request."
        );
    }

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

    const permittedNextStatuses =
        transitions[request.status] || [];

    if (!permittedNextStatuses.includes(status)) {
        res.status(400);
        throw new Error(
            `Cannot change request status from ${request.status} to ${status}`
        );
    }

    const wasOnDuty = driver.isOnDuty === true;

    request.status = status;

    if (!request.statusHistory) {
        request.statusHistory = [];
    }

    request.statusHistory.push({
        status,
        changedAt: new Date(),
        changedBy: req.user._id,
        changedByRole: "DRIVER",
        note: "Status updated by driver",
    });

    if (status === REQUEST_STATUS.ARRIVED) {
        request.arrivedAt = new Date();
    }

    if (status === REQUEST_STATUS.IN_TRANSIT) {
        request.enrouteAt = new Date();
    }

    if (status === REQUEST_STATUS.COMPLETED) {
        request.completedAt = new Date();

        driver.currentRequestId = null;

        driver.totalTrips =
            (driver.totalTrips || 0) + 1;

        driver.completedTrips =
            (driver.completedTrips || 0) + 1;

        const canReturnOnline =
            driver.approvalStatus ===
            DRIVER_APPROVAL_STATUS.APPROVED &&
            wasOnDuty &&
            !["UNDER_MAINTENANCE", "CRITICAL"].includes(
                driver.maintenanceStatus
            );

        driver.availabilityStatus = canReturnOnline
            ? DRIVER_AVAILABILITY.ONLINE
            : DRIVER_AVAILABILITY.OFFLINE;

        driver.isAvailable = canReturnOnline;
        driver.isOnDuty = canReturnOnline;
    }

    // These are two separate writes, not an atomic transaction.
    await request.save();
    await driver.save();

    const io = getIO(req);
    const ownerId = getRequestOwnerId(request);

    emitToRooms(
        io,
        [
            ownerId ? `user:${ownerId}` : null,
            "admin",
            `driver:${driver._id}`,
        ],
        "status_update",
        {
            requestId: request._id,
            status: request.status,
            request,
        }
    );

    if (status === REQUEST_STATUS.COMPLETED) {
        emitToRooms(
            io,
            [
                "admin",
                `driver:${driver._id}`,
            ],
            "driver_availability_update",
            {
                driverId: driver._id,
                availabilityStatus:
                    driver.availabilityStatus,
                isAvailable: driver.isAvailable,
                isOnDuty: driver.isOnDuty,
            }
        );
    }

    res.status(200).json({
        success: true,
        message: "Request status updated successfully",
        data: request,
    });
});
// ==========================================
// UPDATE DRIVER GPS LOCATION + LIVE ETA
// ==========================================

export const updateDriverLocation = asyncHandler(async (req, res) => {
    const latitude = Number(req.body.latitude);
    const longitude = Number(req.body.longitude);

    if (
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180
    ) {
        res.status(400);
        throw new Error(
            "Valid latitude and longitude are required"
        );
    }

    const driver = await findMyDriver(req.user._id);

    if (!driver) {
        res.status(404);
        throw new Error("Driver profile not found");
    }

    if (
        driver.approvalStatus !==
        DRIVER_APPROVAL_STATUS.APPROVED
    ) {
        res.status(403);
        throw new Error(
            "Your driver account is not approved"
        );
    }

    const now = new Date();

    // GeoJSON coordinates must be [longitude, latitude].
    driver.location = {
        type: "Point",
        coordinates: [longitude, latitude],
    };

    driver.lastLocationAt = now;
    driver.lastSeenAt = now;

    await driver.save();

    const activeRequest = await EmergencyRequest.findOne({
        assignedDriverId: driver._id,

        status: {
            $nin: [
                REQUEST_STATUS.COMPLETED,
                REQUEST_STATUS.CANCELLED,
                REQUEST_STATUS.EXPIRED,
            ],
        },
    });

    const io = getIO(req);

    const locationPayload = {
        driverId: driver._id.toString(),

        requestId: activeRequest
            ? activeRequest._id.toString()
            : null,

        latitude,
        longitude,

        // GeoJSON order: longitude, latitude.
        coordinates: [longitude, latitude],

        timestamp: now.toISOString(),
        updatedAt: now,
    };

    let etaPayload = null;

    // Calculate ETA only when the driver has an active request.
    if (activeRequest) {
        const pickupCoordinates =
            activeRequest.location?.coordinates;

        if (
            Array.isArray(pickupCoordinates) &&
            pickupCoordinates.length === 2
        ) {
            const pickupLongitude = Number(
                pickupCoordinates[0]
            );

            const pickupLatitude = Number(
                pickupCoordinates[1]
            );

            const validPickupCoordinates =
                Number.isFinite(pickupLongitude) &&
                Number.isFinite(pickupLatitude) &&
                pickupLongitude >= -180 &&
                pickupLongitude <= 180 &&
                pickupLatitude >= -90 &&
                pickupLatitude <= 90;

            if (validPickupCoordinates) {
                const toRadians = (degrees) =>
                    (degrees * Math.PI) / 180;

                const earthRadiusKm = 6371;

                const latitudeDifference = toRadians(
                    pickupLatitude - latitude
                );

                const longitudeDifference = toRadians(
                    pickupLongitude - longitude
                );

                const haversine =
                    Math.sin(latitudeDifference / 2) ** 2 +
                    Math.cos(toRadians(latitude)) *
                    Math.cos(toRadians(pickupLatitude)) *
                    Math.sin(longitudeDifference / 2) ** 2;

                const angularDistance =
                    2 * Math.atan2(
                        Math.sqrt(haversine),
                        Math.sqrt(1 - haversine)
                    );

                // Approximate road distance using a road-distance
                // multiplier. This is not actual route navigation.
                const distanceKm =
                    earthRadiusKm * angularDistance * 1.25;

                const estimatedArrivalMinutes = predictETA(
                    distanceKm,
                    {
                        averageSpeedKmPerHour: 35,
                        trafficLevel: "NORMAL",
                    }
                );

                if (
                    Number.isFinite(estimatedArrivalMinutes)
                ) {
                    etaPayload = {
                        requestId: activeRequest._id.toString(),
                        driverId: driver._id.toString(),

                        distanceKm: Number(
                            distanceKm.toFixed(2)
                        ),

                        estimatedArrivalMinutes,

                        calculatedAt: now.toISOString(),

                        estimationType: "GPS_BASED_ESTIMATE",
                    };

                    // Persist ETA in fields defined in EmergencyRequest.
                    activeRequest.aiRecommendation =
                        activeRequest.aiRecommendation || {};

                    activeRequest.aiRecommendation.estimatedDistanceKm =
                        etaPayload.distanceKm;

                    activeRequest.aiRecommendation.estimatedArrivalMinutes =
                        estimatedArrivalMinutes;

                    activeRequest.aiRecommendation.generatedAt = now;

                    await activeRequest.save();
                }
            }
        }
    }

    if (io) {
        // Admin receives every approved driver's location update.
        io.to("admin").emit(
            "location_update",
            {
                ...locationPayload,
                eta: etaPayload,
            }
        );

        // Driver receives confirmation of their latest location.
        io.to(`driver:${driver._id}`).emit(
            "location_update",
            {
                ...locationPayload,
                eta: etaPayload,
            }
        );

        if (activeRequest) {
            const ownerId = getRequestOwnerId(activeRequest);

            if (ownerId) {
                // Patient receives driver location and ETA together.
                io.to(`user:${ownerId}`).emit(
                    "location_update",
                    {
                        ...locationPayload,
                        eta: etaPayload,
                    }
                );
            }

            // Separate ETA event consumed by patient/admin dashboards.
            if (etaPayload) {
                if (ownerId) {
                    io.to(`user:${ownerId}`).emit(
                        "eta_updated",
                        etaPayload
                    );
                }

                io.to("admin").emit(
                    "eta_updated",
                    etaPayload
                );
            }
        }
    }

    res.status(200).json({
        success: true,
        message: "Driver location updated successfully",

        data: {
            driverId: driver._id,

            requestId: activeRequest?._id || null,

            latitude,
            longitude,

            location: driver.location,
            lastLocationAt: driver.lastLocationAt,

            eta: etaPayload,
        },
    });
});

// ==========================================
// DRIVER ONLINE / OFFLINE
// ==========================================

export const toggleAvailability = asyncHandler(async (req, res) => {
    const driver = await findMyDriver(req.user._id);

    if (!driver) {
        res.status(404);
        throw new Error("Driver profile not found");
    }

    if (
        driver.approvalStatus !==
        DRIVER_APPROVAL_STATUS.APPROVED
    ) {
        res.status(403);
        throw new Error(
            "Your driver account is not approved yet"
        );
    }

    if (driver.currentRequestId) {
        res.status(409);
        throw new Error(
            "Complete your active emergency request before changing availability"
        );
    }

    const hasActiveRequest = await EmergencyRequest.exists({
        assignedDriverId: driver._id,

        status: {
            $nin: [
                REQUEST_STATUS.COMPLETED,
                REQUEST_STATUS.CANCELLED,
                REQUEST_STATUS.EXPIRED,
            ],
        },
    });

    if (hasActiveRequest) {
        res.status(409);
        throw new Error(
            "You have an active emergency request"
        );
    }

    const goingOnline =
        driver.availabilityStatus !==
        DRIVER_AVAILABILITY.ONLINE;

    // Check vehicle maintenance before allowing online status.
    if (goingOnline) {
        if (
            ["UNDER_MAINTENANCE", "CRITICAL"].includes(
                driver.maintenanceStatus
            )
        ) {
            res.status(403);
            throw new Error(
                "Your ambulance is not eligible for dispatch because it requires maintenance."
            );
        }

        // Require valid, real and recently updated GPS coordinates.
        if (!hasValidLocation(driver)) {
            res.status(400);
            throw new Error(
                "A valid GPS location is required before going online."
            );
        }

        if (!hasFreshLocation(driver)) {
            res.status(400);
            throw new Error(
                "Your GPS location is missing or outdated. Please update your location before going online."
            );
        }
    }

    driver.availabilityStatus = goingOnline
        ? DRIVER_AVAILABILITY.ONLINE
        : DRIVER_AVAILABILITY.OFFLINE;

    driver.isAvailable = goingOnline;
    driver.isOnDuty = goingOnline;
    driver.lastSeenAt = new Date();

    await driver.save();

    const payload = {
        driverId: driver._id.toString(),
        userId: req.user._id.toString(),
        availabilityStatus: driver.availabilityStatus,
        isAvailable: driver.isAvailable,
        isOnDuty: driver.isOnDuty,
    };

    emitToRooms(
        getIO(req),
        ["admin"],
        "driver_availability_update",
        payload
    );

    res.status(200).json({
        success: true,

        message: goingOnline
            ? "You are now online and available"
            : "You are now offline",

        data: driver,
    });
});
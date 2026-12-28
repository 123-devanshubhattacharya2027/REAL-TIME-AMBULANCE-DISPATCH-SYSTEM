
import mongoose from "mongoose";
import asyncHandler from "express-async-handler";

import EmergencyRequest from "../models/EmergencyRequest.js";
import Driver from "../models/Driver.js";

import {
    REQUEST_STATUS,
    DRIVER_OFFER_STATUS,
    DRIVER_APPROVAL_STATUS,
    DRIVER_AVAILABILITY,
} from "../constants/enums.js";

// ==========================================
// CONFIGURATION
// ==========================================

const MAX_LOCATION_AGE_MS = 5 * 60 * 1000;
const MAX_PAGE_SIZE = 100;

const CLOSED_REQUEST_STATUSES = [
    REQUEST_STATUS.COMPLETED,
    REQUEST_STATUS.CANCELLED,
    REQUEST_STATUS.EXPIRED,
];

const ALLOWED_SORT_FIELDS = [
    "createdAt",
    "updatedAt",
    "status",
    "emergencyType",
    "ai.priorityScore",
];

// ==========================================
// SOCKET HELPERS
// ==========================================

const getIO = (req) => req?.app?.get("io");

const emitRoom = (io, room, event, payload) => {
    if (io && room) {
        io.to(room).emit(event, payload);
    }
};

const emitRequestUpdate = (req, request) => {
    const io = getIO(req);

    if (!io) return;

    const userId = request.userId?._id || request.userId;

    const driverId =
        request.assignedDriverId?._id ||
        request.assignedDriverId;

    const payload = {
        requestId: request._id,
        status: request.status,
        request,
    };

    emitRoom(io, "admin", "status_update", payload);

    if (userId) {
        emitRoom(io, `user:${userId}`, "status_update", payload);
    }

    if (driverId) {
        emitRoom(io, `driver:${driverId}`, "status_update", payload);
    }
};

// ==========================================
// DRIVER ELIGIBILITY HELPERS
// ==========================================

const isDriverLocationFresh = (driver) => {
    if (!driver.lastLocationAt) {
        return false;
    }

    const age =
        Date.now() - new Date(driver.lastLocationAt).getTime();

    return (
        Number.isFinite(age) &&
        age >= 0 &&
        age <= MAX_LOCATION_AGE_MS
    );
};

const isDriverLocationValid = (driver) => {
    const coordinates = driver.location?.coordinates;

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
        latitude <= 90 &&
        !(longitude === 0 && latitude === 0)
    );
};

const canDriverReturnOnline = (driver) => {
    return (
        driver.approvalStatus === DRIVER_APPROVAL_STATUS.APPROVED &&
        driver.isOnDuty === true &&
        isDriverLocationValid(driver) &&
        isDriverLocationFresh(driver) &&
        ![
            "CRITICAL",
            "UNDER_MAINTENANCE",
        ].includes(driver.maintenanceStatus)
    );
};

// ==========================================
// RELEASE DRIVER
// ==========================================

const releaseDriver = async (driverId, requestId) => {
    if (!driverId || !requestId) {
        return;
    }

    const driver = await Driver.findOne({
        _id: driverId,
        currentRequestId: requestId,
    });

    if (!driver) {
        return;
    }

    driver.currentRequestId = null;

    const shouldBeOnline = canDriverReturnOnline(driver);

    driver.availabilityStatus = shouldBeOnline
        ? DRIVER_AVAILABILITY.ONLINE
        : DRIVER_AVAILABILITY.OFFLINE;

    driver.isAvailable = shouldBeOnline;

    await driver.save();
};

// ==========================================
// POPULATION HELPERS
// ==========================================

const populateRequest = (query) => {
    return query
        .populate("userId", "name email phone")
        .populate({
            path: "assignedDriverId",
            populate: {
                path: "user",
                select: "name email phone",
            },
        });
};

// ==========================================
// GET ALL REQUESTS - ADMIN
// ==========================================

export const getAllRequests = asyncHandler(async (req, res) => {
    const {
        status,
        emergencyType,
        page = 1,
        limit = 10,
        sortBy = "createdAt",
        order = "desc",
    } = req.query;

    const pageNum = Math.max(
        1,
        Number.parseInt(page, 10) || 1
    );

    const limitNum = Math.min(
        MAX_PAGE_SIZE,
        Math.max(1, Number.parseInt(limit, 10) || 10)
    );

    const skip = (pageNum - 1) * limitNum;

    const filter = {};

    if (status) {
        if (!Object.values(REQUEST_STATUS).includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Invalid request status filter.",
            });
        }

        filter.status = status;
    }

    if (emergencyType) {
        filter.emergencyType = emergencyType;
    }

    const safeSortBy = ALLOWED_SORT_FIELDS.includes(sortBy)
        ? sortBy
        : "createdAt";

    const sortOrder = order === "asc" ? 1 : -1;

    const [requests, total] = await Promise.all([
        populateRequest(
            EmergencyRequest.find(filter)
        )
            .sort({ [safeSortBy]: sortOrder })
            .skip(skip)
            .limit(limitNum)
            .lean(),

        EmergencyRequest.countDocuments(filter),
    ]);

    return res.status(200).json({
        success: true,
        message: "Requests fetched successfully.",
        data: {
            count: requests.length,
            total,
            totalPages: Math.ceil(total / limitNum),
            currentPage: pageNum,
            requests,
        },
    });
});

// ==========================================
// GET SINGLE REQUEST - ADMIN
// ==========================================

export const getRequestById = asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({
            success: false,
            message: "Invalid request ID.",
        });
    }

    const request = await populateRequest(
        EmergencyRequest.findById(req.params.id)
    ).lean();

    if (!request) {
        return res.status(404).json({
            success: false,
            message: "Request not found.",
        });
    }

    return res.status(200).json({
        success: true,
        message: "Request fetched successfully.",
        data: request,
    });
});

// ==========================================
// MANUAL DRIVER ASSIGNMENT - ADMIN
// ==========================================

export const assignDriver = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { driverId } = req.body;

    // --------------------------------------
    // VALIDATE IDS
    // --------------------------------------

    if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({
            success: false,
            message: "Invalid emergency request ID.",
        });
    }

    if (!mongoose.isValidObjectId(driverId)) {
        return res.status(400).json({
            success: false,
            message: "Valid driver ID is required.",
        });
    }

    // --------------------------------------
    // FIND REQUEST
    // --------------------------------------

    const request = await EmergencyRequest.findById(id);

    if (!request) {
        return res.status(404).json({
            success: false,
            message: "Request not found.",
        });
    }

    if (CLOSED_REQUEST_STATUSES.includes(request.status)) {
        return res.status(400).json({
            success: false,
            message: "Cannot assign a driver to a closed request.",
        });
    }

    if (request.assignedDriverId) {
        return res.status(409).json({
            success: false,
            message: "This request already has an assigned driver.",
        });
    }

    // --------------------------------------
    // CLAIM ELIGIBLE DRIVER ATOMICALLY
    // --------------------------------------

    const now = new Date();

    const driver = await Driver.findOneAndUpdate(
        {
            _id: driverId,

            approvalStatus: DRIVER_APPROVAL_STATUS.APPROVED,

            isAvailable: true,

            availabilityStatus: DRIVER_AVAILABILITY.ONLINE,

            isOnDuty: true,

            currentRequestId: null,

            vehicleType: request.requestedAmbulanceType,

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
                    Date.now() - MAX_LOCATION_AGE_MS
                ),
                $lte: now,
            },
        },
        {
            $set: {
                isAvailable: false,
                availabilityStatus: DRIVER_AVAILABILITY.BUSY,
                currentRequestId: request._id,
            },
        },
        {
            new: true,
            runValidators: true,
        }
    );

    if (!driver) {
        return res.status(409).json({
            success: false,
            message:
                "Driver cannot be assigned. Check approval, availability, duty status, ambulance type, vehicle maintenance and GPS freshness.",
        });
    }

    // --------------------------------------
    // UPDATE REQUEST ATOMICALLY
    // --------------------------------------

    let updatedRequest;

    try {
        updatedRequest = await EmergencyRequest.findOneAndUpdate(
            {
                _id: request._id,

                assignedDriverId: null,

                status: {
                    $nin: CLOSED_REQUEST_STATUSES,
                },
            },
            {
                $set: {
                    assignedDriverId: driver._id,
                    assignmentType: "MANUAL",
                    status: REQUEST_STATUS.DISPATCHED,
                    dispatchedAt: now,
                    currentOfferExpiresAt: null,
                    nextDispatchAt: null,

                    "driverOffers.$[pendingOffer].response":
                        DRIVER_OFFER_STATUS.EXPIRED,

                    "driverOffers.$[pendingOffer].respondedAt":
                        now,
                },

                $push: {
                    statusHistory: {
                        status: REQUEST_STATUS.DISPATCHED,
                        changedBy: req.user._id,
                        changedByRole: "ADMIN",
                        note: "Driver manually assigned by admin.",
                        changedAt: now,
                    },
                },
            },
            {
                new: true,
                runValidators: true,

                arrayFilters: [
                    {
                        "pendingOffer.response":
                            DRIVER_OFFER_STATUS.PENDING,
                    },
                ],
            }
        );

        if (!updatedRequest) {
            await releaseDriver(driver._id, request._id);

            return res.status(409).json({
                success: false,
                message:
                    "Request was updated or assigned by another operation. Please refresh and try again.",
            });
        }
    } catch (error) {
        // Release the claimed driver if request update fails.
        await releaseDriver(driver._id, request._id);

        throw error;
    }

    // --------------------------------------
    // RELEASE PREVIOUSLY RESERVED DRIVERS
    // --------------------------------------

    const previousOfferDriverIds = [
        ...new Set(
            (updatedRequest.driverOffers || []).map(
                (offer) => String(offer.driverId)
            )
        ),
    ];

    for (const previousDriverId of previousOfferDriverIds) {
        if (previousDriverId === String(driver._id)) {
            continue;
        }

        try {
            await releaseDriver(
                previousDriverId,
                updatedRequest._id
            );
        } catch (releaseError) {
            console.error(
                "Unable to release previous offered driver:",
                previousDriverId,
                releaseError.message
            );
        }
    }

    // --------------------------------------
    // REAL-TIME DRIVER NOTIFICATION
    // --------------------------------------

    const io = getIO(req);

    emitRoom(
        io,
        `driver:${driver._id}`,
        "new_request",
        {
            requestId: updatedRequest._id,
            emergencyType: updatedRequest.emergencyType,
            descriptionText: updatedRequest.descriptionText,
            pickupAddress: updatedRequest.address,
            location: updatedRequest.location,
            severity: updatedRequest.ai?.severity,
            priorityScore: updatedRequest.ai?.priorityScore,
            status: updatedRequest.status,
        }
    );

    // --------------------------------------
    // REAL-TIME REQUEST UPDATE
    // --------------------------------------

    emitRequestUpdate(req, updatedRequest);

    // --------------------------------------
    // RESPONSE
    // --------------------------------------

    return res.status(200).json({
        success: true,
        message: "Driver manually assigned successfully.",
        data: {
            request: updatedRequest,
            driver: {
                _id: driver._id,
                vehicleNumber: driver.vehicleNumber,
                vehicleType: driver.vehicleType,
                approvalStatus: driver.approvalStatus,
                availabilityStatus: driver.availabilityStatus,
            },
        },
    });
});

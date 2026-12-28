
// ==========================================
// USER ROLES
// ==========================================

export const USER_ROLES = Object.freeze({
    ADMIN: "ADMIN",
    USER: "USER",
    DRIVER: "DRIVER",
});

// ==========================================
// EMERGENCY REQUEST STATUS
// ==========================================

export const REQUEST_STATUS = Object.freeze({
    PENDING: "PENDING",
    OFFERED: "OFFERED",
    DISPATCHED: "DISPATCHED",
    ARRIVED: "ARRIVED",
    IN_TRANSIT: "IN_TRANSIT",
    COMPLETED: "COMPLETED",
    CANCELLED: "CANCELLED",
    EXPIRED: "EXPIRED",
});

// ==========================================
// DRIVER OFFER STATUS
// ==========================================

export const DRIVER_OFFER_STATUS = Object.freeze({
    PENDING: "PENDING",
    ACCEPTED: "ACCEPTED",
    REJECTED: "REJECTED",
    EXPIRED: "EXPIRED",
});

// ==========================================
// EMERGENCY TYPES
// ==========================================

export const EMERGENCY_TYPES = Object.freeze({
    ACCIDENT: "ACCIDENT",
    HEART_ATTACK: "HEART_ATTACK",
    FIRE: "FIRE",
    OTHER: "OTHER",
});

// ==========================================
// EMERGENCY SEVERITY
// ==========================================

export const SEVERITY_LEVEL = Object.freeze({
    LOW: "LOW",
    MEDIUM: "MEDIUM",
    HIGH: "HIGH",
    CRITICAL: "CRITICAL",
});

// ==========================================
// AMBULANCE TYPES
// ==========================================

export const AMBULANCE_TYPE = Object.freeze({
    BLS: "BLS",
    ALS: "ALS",
});

// ==========================================
// DRIVER APPROVAL
// ==========================================

export const DRIVER_APPROVAL_STATUS = Object.freeze({
    PENDING: "PENDING",
    APPROVED: "APPROVED",
    REJECTED: "REJECTED",
    SUSPENDED: "SUSPENDED",
});

// ==========================================
// DRIVER AVAILABILITY
// ==========================================

export const DRIVER_AVAILABILITY = Object.freeze({
    ONLINE: "ONLINE",
    OFFLINE: "OFFLINE",
    BUSY: "BUSY",
});

// ==========================================
// DEMAND FORECASTING
// ==========================================

export const DEMAND_LEVEL = Object.freeze({
    LOW: "LOW",
    MEDIUM: "MEDIUM",
    HIGH: "HIGH",
    CRITICAL: "CRITICAL",
});

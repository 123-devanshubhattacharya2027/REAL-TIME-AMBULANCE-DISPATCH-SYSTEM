
import { REQUEST_STATUS } from "../constants/enums.js";
import { ALLOWED_TRANSITIONS } from "../constants/statusTransitions.js";

// ==========================================
// STATUS FLOW
// ==========================================

export const STATUS_FLOW = ALLOWED_TRANSITIONS;

// ==========================================
// VALIDATE STATUS TRANSITION
// ==========================================

export const isValidTransition = (currentStatus, nextStatus) => {
    if (!currentStatus || !nextStatus) {
        return false;
    }

    const allowedNext = STATUS_FLOW[currentStatus] || [];

    return allowedNext.includes(nextStatus);
};

// ==========================================
// CANCELLATION RULES
// ==========================================

export const canCancel = (currentStatus) => {
    return [
        REQUEST_STATUS.PENDING,
        REQUEST_STATUS.OFFERED,
        REQUEST_STATUS.DISPATCHED,
        REQUEST_STATUS.ARRIVED,
        REQUEST_STATUS.IN_TRANSIT,
    ].includes(currentStatus);
};

// ==========================================
// TERMINAL STATE CHECK
// ==========================================

export const isTerminalStatus = (status) => {
    return [
        REQUEST_STATUS.COMPLETED,
        REQUEST_STATUS.CANCELLED,
    ].includes(status);
};

// ==========================================
// GET NEXT ALLOWED STATUSES
// ==========================================

export const getNextAllowedStatuses = (currentStatus) => {
    return STATUS_FLOW[currentStatus] || [];
};


import OpenAI from "openai";

import {
    SEVERITY_LEVEL,
    AMBULANCE_TYPE,
} from "../constants/enums.js";

import Hospital from "../models/Hospital.js";

// ==========================================
// OPENAI INITIALIZATION
// ==========================================

let openai = null;

if (process.env.OPENAI_API_KEY?.trim()) {
    openai = new OpenAI({
        apiKey: process.env.OPENAI_API_KEY.trim(),
        timeout: 15000,
        maxRetries: 1,
    });
} else {
    console.warn(
        "OpenAI API key missing. Emergency AI is running in fallback mode."
    );
}

// ==========================================
// AI CONFIGURATION
// ==========================================

const AI_MODEL = "gpt-4o-mini";

const MIN_PRIORITY = 1;
const MAX_PRIORITY = 10;

const MIN_PRIORITY_SCORE = 10;
const MAX_PRIORITY_SCORE = 100;

const SEVERITY_PRIORITY = {
    [SEVERITY_LEVEL.LOW]: 2,
    [SEVERITY_LEVEL.MEDIUM]: 5,
    [SEVERITY_LEVEL.HIGH]: 8,
    [SEVERITY_LEVEL.CRITICAL]: 10,
};

const EMERGENCY_CATEGORIES = [
    "MEDICAL",
    "TRAUMA",
    "ACCIDENT",
    "FIRE",
    "CRITICAL",
    "WOMEN_AND_CHILD",
    "MENTAL_HEALTH",
    "ANIMAL_AND_ENVIRONMENTAL",
    "OTHER",
];

// ==========================================
// DEFAULT FALLBACK RESPONSE
// ==========================================

const DEFAULT_RESPONSE = Object.freeze({
    emergencyCategory: "OTHER",
    severity: SEVERITY_LEVEL.MEDIUM,
    priority: 5,
    priorityScore: 50,
    ambulanceTypeRecommended: AMBULANCE_TYPE.BLS,

    summary:
        "AI assessment unavailable. Manual emergency assessment is required.",

    aiSummary:
        "AI assessment unavailable. Manual emergency assessment is required.",

    aiAvailable: false,
    aiProvider: "FALLBACK",
});

// ==========================================
// INPUT VALIDATION
// ==========================================

const validateInput = ({
    emergencyType,
    description,
}) => {
    if (
        typeof emergencyType !== "string" ||
        !emergencyType.trim()
    ) {
        throw new Error("Valid emergency type is required.");
    }

    if (typeof description !== "string") {
        throw new Error("Description must be text.");
    }

    if (emergencyType.length > 150) {
        throw new Error("Emergency type is too long.");
    }

    if (description.length > 3000) {
        throw new Error(
            "Emergency description cannot exceed 3000 characters."
        );
    }
};

// ==========================================
// NORMALIZE EMERGENCY CATEGORY
// ==========================================

const normalizeCategory = (category) => {
    const normalized = String(category || "")
        .trim()
        .toUpperCase()
        .replace(/[\s-]+/g, "_");

    return EMERGENCY_CATEGORIES.includes(normalized)
        ? normalized
        : "OTHER";
};

// ==========================================
// NORMALIZE SEVERITY
// ==========================================

const normalizeSeverity = (severity) => {
    const normalized = String(severity || "")
        .trim()
        .toUpperCase();

    return Object.values(SEVERITY_LEVEL).includes(normalized)
        ? normalized
        : SEVERITY_LEVEL.MEDIUM;
};

// ==========================================
// NORMALIZE AMBULANCE TYPE
// ==========================================

const normalizeAmbulanceType = (type) => {
    const normalized = String(type || "")
        .trim()
        .toUpperCase();

    return Object.values(AMBULANCE_TYPE).includes(normalized)
        ? normalized
        : AMBULANCE_TYPE.BLS;
};

// ==========================================
// NORMALIZE PRIORITY
// ==========================================

const normalizePriority = (priority, severity) => {
    const numericPriority = Number(priority);

    if (
        !Number.isFinite(numericPriority) ||
        numericPriority < MIN_PRIORITY ||
        numericPriority > MAX_PRIORITY
    ) {
        return SEVERITY_PRIORITY[severity] || 5;
    }

    return Math.round(numericPriority);
};

// ==========================================
// CONVERT PRIORITY TO 0–100
// ==========================================

const convertPriorityToScore = (priority) => {
    const normalizedPriority = Math.min(
        MAX_PRIORITY,
        Math.max(MIN_PRIORITY, Number(priority))
    );

    return Math.round(
        (normalizedPriority / MAX_PRIORITY) * MAX_PRIORITY_SCORE
    );
};

// ==========================================
// BUILD EXPLAINABLE ASSESSMENT
// ==========================================

// Generated from caller-reported information and the final assessment.
// This is not a medical diagnosis or a substitute for human review.

const buildAssessmentExplanation = ({
    emergencyType,
    description = "",
    emergencyCategory,
    severity,
    priority,
    priorityScore,
    ambulanceTypeRecommended,
}) => {
    const reportedType =
        String(emergencyType || "").trim() || "Not provided";

    const reportedDescription = String(description || "").trim();

    const severityReasons = {
        [SEVERITY_LEVEL.LOW]:
            "The assessment classified the reported situation as LOW. A human dispatcher must verify whether the circumstances are genuinely non-urgent.",

        [SEVERITY_LEVEL.MEDIUM]:
            "The assessment classified the report as MEDIUM, indicating that medical attention may be required based on the information provided.",

        [SEVERITY_LEVEL.HIGH]:
            "The assessment classified the report as HIGH because the reported circumstances may require urgent assistance.",

        [SEVERITY_LEVEL.CRITICAL]:
            "The assessment classified the report as CRITICAL because the reported circumstances may indicate an immediate threat to life.",
    };

    const severityReason =
        severityReasons[severity] ||
        "The severity classification requires human review.";

    const ambulanceReason =
        ambulanceTypeRecommended === AMBULANCE_TYPE.ALS
            ? "ALS was recommended because the reported information may require advanced life-support capabilities. A qualified dispatcher must confirm the appropriate resource."
            : "BLS was recommended by the assessment. A qualified dispatcher must verify that this resource is appropriate for the patient's actual condition.";

    return {
        explanation: [
            `The assessment categorized the report as ${emergencyCategory} with ${severity} severity.`,
            severityReason,
            `The assigned priority is ${priority}/10 (score ${priorityScore}/100). This is an advisory prioritization output and must be reviewed by a human dispatcher.`,
            ambulanceReason,
        ].join(" "),

        severityReason,

        priorityReason:
            `Priority ${priority}/10 (score ${priorityScore}/100) was assigned alongside the ${severity} severity classification. The score is an AI-generated dispatch aid, not a clinical measurement.`,

        ambulanceReason,

        reportedInformation: [
            `Reported emergency type: ${reportedType}.`,
            reportedDescription
                ? `Caller-provided description: ${reportedDescription}`
                : "No additional caller description was provided.",
        ],

        limitations: [
            "This assessment uses only the emergency type and description supplied by the caller.",
            "Missing or inaccurate information can change the assessment.",
            "This output is not a medical diagnosis and does not replace a qualified human dispatcher.",
            "Do not delay emergency assistance while collecting additional information.",
        ],

        advisoryOnly: true,
    };
};

// ==========================================
// VALIDATE AI RESPONSE
// ==========================================

const validateAIResponse = (data) => {
    if (!data || typeof data !== "object") {
        return false;
    }

    if (
        typeof data.emergencyCategory !== "string" ||
        !data.emergencyCategory.trim()
    ) {
        return false;
    }

    if (
        !Object.values(SEVERITY_LEVEL).includes(
            data.severity
        )
    ) {
        return false;
    }

    if (
        typeof data.priority !== "number" ||
        !Number.isFinite(data.priority) ||
        data.priority < MIN_PRIORITY ||
        data.priority > MAX_PRIORITY
    ) {
        return false;
    }

    if (
        typeof data.summary !== "string" ||
        !data.summary.trim()
    ) {
        return false;
    }

    if (
        !Object.values(AMBULANCE_TYPE).includes(
            data.ambulanceTypeRecommended
        )
    ) {
        return false;
    }

    return true;
};

// ==========================================
// BUILD AI PROMPT
// ==========================================

const buildPrompt = ({
    emergencyType,
    description,
}) => {
    return `
You are an emergency ambulance dispatch decision-support assistant.

Your task is to classify a reported emergency and provide an advisory
severity assessment.

REPORTED EMERGENCY TYPE:
${emergencyType}

REPORTED DESCRIPTION:
${description.trim() || "No additional description provided."}

IMPORTANT RULES:

1. Analyze only the information reported by the caller.
2. Never provide a medical diagnosis.
3. Never invent symptoms, injuries or patient information.
4. Do not assume information that was not provided.
5. Treat incomplete information cautiously.
6. Do not claim certainty when information is insufficient.
7. The result is advisory and must not replace a human dispatcher.
8. Do not recommend delaying emergency assistance to collect more information.

EMERGENCY CATEGORY:

Choose exactly one:

MEDICAL
TRAUMA
ACCIDENT
FIRE
CRITICAL
WOMEN_AND_CHILD
MENTAL_HEALTH
ANIMAL_AND_ENVIRONMENTAL
OTHER

SEVERITY:

LOW:
Reported minor emergency without an apparent immediate life threat.

MEDIUM:
Reported emergency requiring medical attention.

HIGH:
Serious reported emergency potentially requiring urgent assistance.

CRITICAL:
Reported circumstances suggesting an immediate threat to life.

PRIORITY:

Return an integer from 1 to 10.

LOW: 1–3
MEDIUM: 4–6
HIGH: 7–8
CRITICAL: 9–10

AMBULANCE RECOMMENDATION:

BLS:
Basic Life Support.

ALS:
Advanced Life Support.

Recommend ALS only when the reported information reasonably suggests
a need for advanced life-support capabilities.

If information is insufficient, use MEDIUM severity, priority 5,
and BLS.

SUMMARY:

Provide a short explanation based only on the caller's description.
Do not provide treatment instructions or a diagnosis.

RETURN ONLY VALID JSON:

{
    "emergencyCategory": "MEDICAL",
    "severity": "MEDIUM",
    "priority": 5,
    "ambulanceTypeRecommended": "BLS",
    "summary": "Brief explanation of the reported emergency."
}
`;
};

// ==========================================
// ANALYZE EMERGENCY
// ==========================================

export const analyzeEmergency = async ({
    emergencyType,
    description = "",
}) => {
    try {
        validateInput({
            emergencyType,
            description,
        });

        // FALLBACK MODE
        if (!openai) {
            const fallback = {
                ...DEFAULT_RESPONSE,
                emergencyCategory: normalizeCategory(emergencyType),
            };

            return {
                ...fallback,

                explanation: buildAssessmentExplanation({
                    emergencyType,
                    description,
                    emergencyCategory: fallback.emergencyCategory,
                    severity: fallback.severity,
                    priority: fallback.priority,
                    priorityScore: fallback.priorityScore,
                    ambulanceTypeRecommended:
                        fallback.ambulanceTypeRecommended,
                }),
            };
        }

        // OPENAI ASSESSMENT
        const response = await openai.chat.completions.create({
            model: AI_MODEL,

            messages: [
                {
                    role: "system",
                    content:
                        "You are an emergency dispatch decision-support assistant. Return valid JSON only. Never provide a medical diagnosis or invent patient information.",
                },
                {
                    role: "user",
                    content: buildPrompt({
                        emergencyType,
                        description,
                    }),
                },
            ],

            temperature: 0.1,
            max_tokens: 300,

            response_format: {
                type: "json_object",
            },
        });

        const rawOutput =
            response?.choices?.[0]?.message?.content;

        if (!rawOutput) {
            throw new Error("Empty AI response.");
        }

        const parsed = JSON.parse(rawOutput);

        if (!validateAIResponse(parsed)) {
            throw new Error(
                "AI response validation failed."
            );
        }

        const emergencyCategory = normalizeCategory(
            parsed.emergencyCategory
        );

        const severity = normalizeSeverity(
            parsed.severity
        );

        const priority = normalizePriority(
            parsed.priority,
            severity
        );

        const priorityScore = convertPriorityToScore(
            priority
        );

        const ambulanceTypeRecommended =
            normalizeAmbulanceType(
                parsed.ambulanceTypeRecommended
            );

        const summary = parsed.summary
            .trim()
            .slice(0, 500);

        const explanation = buildAssessmentExplanation({
            emergencyType,
            description,
            emergencyCategory,
            severity,
            priority,
            priorityScore,
            ambulanceTypeRecommended,
        });

        return {
            emergencyCategory,
            severity,
            priority,
            priorityScore,
            ambulanceTypeRecommended,
            summary,
            aiSummary: summary,
            explanation,
            aiAvailable: true,
            aiProvider: "OPENAI",
            model: AI_MODEL,
        };

    } catch (error) {
        console.error(
            "Emergency AI service error:",
            error.message
        );

        const fallback = {
            ...DEFAULT_RESPONSE,
            emergencyCategory: normalizeCategory(emergencyType),
        };

        return {
            ...fallback,

            explanation: buildAssessmentExplanation({
                emergencyType,
                description,
                emergencyCategory: fallback.emergencyCategory,
                severity: fallback.severity,
                priority: fallback.priority,
                priorityScore: fallback.priorityScore,
                ambulanceTypeRecommended:
                    fallback.ambulanceTypeRecommended,
            }),
        };
    }
};

// ==========================================
// SMART HOSPITAL RECOMMENDATION
// ==========================================

// Finds nearby active and verified hospitals based on
// the emergency location and recorded hospital capabilities.
//
// This is advisory decision support only.
// It does not verify live bed availability or diagnose patients.

export const recommendHospitals = async ({
    location,
    ambulanceType = AMBULANCE_TYPE.BLS,
    requiredCapabilities = [],
    limit = 5,
    maxDistanceKm = 50,
} = {}) => {
    try {
        const coordinates = location?.coordinates;

        // GeoJSON coordinates must be [longitude, latitude].
        if (
            location?.type !== "Point" ||
            !Array.isArray(coordinates) ||
            coordinates.length !== 2
        ) {
            throw new Error(
                "Valid emergency location is required."
            );
        }

        const [longitude, latitude] = coordinates;

        if (
            !Number.isFinite(longitude) ||
            !Number.isFinite(latitude) ||
            longitude < -180 ||
            longitude > 180 ||
            latitude < -90 ||
            latitude > 90
        ) {
            throw new Error("Invalid emergency coordinates.");
        }

        const validAmbulanceTypes =
            Object.values(AMBULANCE_TYPE);

        if (!validAmbulanceTypes.includes(ambulanceType)) {
            throw new Error("Invalid ambulance type.");
        }

        const allowedCapabilities = [
            "hasICU",
            "hasTraumaCenter",
            "hasCardiacCare",
            "hasPediatricCare",
            "hasNeurology",
            "hasEmergencySurgery",
        ];

        if (
            !Array.isArray(requiredCapabilities) ||
            requiredCapabilities.some(
                (capability) =>
                    !allowedCapabilities.includes(capability)
            )
        ) {
            throw new Error(
                "Invalid hospital capability filter."
            );
        }

        const safeLimit = Math.min(
            10,
            Math.max(1, Number(limit) || 5)
        );

        const safeMaxDistanceKm = Math.min(
            100,
            Math.max(1, Number(maxDistanceKm) || 50)
        );

        const capabilityFilter = {};

        for (const capability of requiredCapabilities) {
            capabilityFilter[capability] = true;
        }

        // Requires the 2dsphere index on Hospital.location.
        const hospitals = await Hospital.aggregate([
            {
                $geoNear: {
                    near: {
                        type: "Point",
                        coordinates: [longitude, latitude],
                    },
                    key: "location",
                    distanceField: "distanceMeters",
                    spherical: true,
                    maxDistance: safeMaxDistanceKm * 1000,

                    query: {
                        isActive: true,
                        isVerified: true,
                        hasEmergencyDepartment: true,
                        supportedAmbulanceTypes: ambulanceType,
                        ...capabilityFilter,
                    },
                },
            },
            {
                $limit: safeLimit,
            },
            {
                $project: {
                    name: 1,
                    address: 1,
                    city: 1,
                    state: 1,
                    contactNumber: 1,
                    location: 1,

                    hasEmergencyDepartment: 1,
                    hasICU: 1,
                    hasTraumaCenter: 1,
                    hasCardiacCare: 1,
                    hasPediatricCare: 1,
                    hasNeurology: 1,
                    hasEmergencySurgery: 1,

                    specialties: 1,
                    facilities: 1,
                    supportedAmbulanceTypes: 1,

                    distanceMeters: 1,
                    averageRating: 1,
                    totalRatings: 1,
                },
            },
        ]);

        const recommendations = hospitals.map((hospital) => {
            const distanceKm = Number(
                (hospital.distanceMeters / 1000).toFixed(2)
            );

            const matchedCapabilities =
                requiredCapabilities.filter(
                    (capability) => hospital[capability] === true
                );

            const reasons = [
                `Approximately ${distanceKm} km from the emergency location.`,
                "Hospital is active and verified.",
                "Recorded emergency department capability.",
                `Supports ${ambulanceType} ambulance services.`,
            ];

            if (matchedCapabilities.length > 0) {
                reasons.push(
                    `Recorded capabilities: ${matchedCapabilities.join(", ")}.`
                );
            }

            return {
                hospitalId: hospital._id,

                name: hospital.name,
                address: hospital.address,
                city: hospital.city,
                state: hospital.state,
                contactNumber: hospital.contactNumber || null,

                location: hospital.location,

                distanceKm,
                ambulanceType,

                capabilities: {
                    hasEmergencyDepartment:
                        hospital.hasEmergencyDepartment,
                    hasICU: hospital.hasICU,
                    hasTraumaCenter: hospital.hasTraumaCenter,
                    hasCardiacCare: hospital.hasCardiacCare,
                    hasPediatricCare: hospital.hasPediatricCare,
                    hasNeurology: hospital.hasNeurology,
                    hasEmergencySurgery:
                        hospital.hasEmergencySurgery,
                },

                specialties: hospital.specialties || [],
                facilities: hospital.facilities || [],

                averageRating: hospital.averageRating || 0,
                totalRatings: hospital.totalRatings || 0,

                recommendationReason: reasons.join(" "),
            };
        });

        return {
            success: true,

            count: recommendations.length,

            recommendations,

            message: recommendations.length
                ? "Nearby verified hospitals found."
                : "No matching verified hospitals found within the selected distance.",

            advisoryOnly: true,

            availabilityVerified: false,
        };

    } catch (error) {
        console.error(
            "Hospital recommendation error:",
            error.message
        );

        return {
            success: false,
            count: 0,
            recommendations: [],

            message:
                "Hospital recommendations are currently unavailable.",

            advisoryOnly: true,

            availabilityVerified: false,
        };
    }
};

// ==========================================
// ETA PREDICTION
// ==========================================

export const predictETA = (
    distanceKm,
    options = {}
) => {
    if (
        typeof distanceKm !== "number" ||
        !Number.isFinite(distanceKm) ||
        distanceKm < 0
    ) {
        return null;
    }

    const {
        averageSpeedKmPerHour = 40,
        trafficLevel = "NORMAL",
    } = options;

    if (
        !Number.isFinite(averageSpeedKmPerHour) ||
        averageSpeedKmPerHour <= 0
    ) {
        return null;
    }

    const trafficMultipliers = {
        LOW: 1,
        NORMAL: 1.15,
        MODERATE: 1.3,
        HIGH: 1.5,
        SEVERE: 1.8,
    };

    const multiplier =
        trafficMultipliers[
        String(trafficLevel).toUpperCase()
        ] || trafficMultipliers.NORMAL;

    const travelMinutes =
        (distanceKm / averageSpeedKmPerHour) * 60;

    const adjustedMinutes =
        travelMinutes * multiplier;

    const preparationMinutes = 2;

    return Math.max(
        1,
        Math.ceil(
            adjustedMinutes + preparationMinutes
        )
    );
};

// ==========================================
// AI SERVICE HEALTH
// ==========================================

export const getAIServiceStatus = () => {
    return {
        available: Boolean(openai),

        provider: openai ? "OPENAI" : "FALLBACK",

        model: openai ? AI_MODEL : null,

        status: openai
            ? "READY"
            : "FALLBACK_MODE",
    };
};

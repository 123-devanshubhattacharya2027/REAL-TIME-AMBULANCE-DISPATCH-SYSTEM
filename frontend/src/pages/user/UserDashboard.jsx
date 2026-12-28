
import { useState, useEffect, useCallback, useRef } from "react";

import API from "../../api/axios";
import socket, { connectSocket } from "../../api/socket";

import {
    Ambulance,
    MapPin,
    Navigation,
    Activity,
    Clock,
    CheckCircle2,
    XCircle,
    RefreshCw,
    AlertTriangle,
    ShieldCheck,
    HeartPulse,
    MapPinned,
    Radio,
    Hospital,
    UserRound,
    FileText,
    LocateFixed,
    Search,
    Crosshair,
    ChevronRight,
    Clock3,
    Truck,
    Route,
    ClipboardList,
    Sparkles,
    CircleDot,
    X,
    Phone,
    CalendarClock,
    ShieldAlert,
} from "lucide-react";

import Select from "react-select";
import LocationPicker from "../../components/LocationPicker";

// ==========================================
// EMERGENCY OPTIONS
// ==========================================

const emergencyGroups = [
    {
        label: "🩺 Medical",
        options: [
            "Heart Attack", "Stroke", "Seizure", "Unconscious",
            "Chest Pain", "Breathing Problem", "Asthma Attack",
            "Kidney Failure", "High Fever", "COVID Emergency",
            "Cardiac Arrest", "Low Oxygen", "Blood Vomiting",
            "Severe Allergic Reaction", "Diabetic Emergency",
            "Paralysis", "Panic Attack", "Severe Dehydration",
            "Food Poisoning", "Septic Shock", "Organ Failure",
            "Respiratory Failure",
        ].map((value) => ({ label: value, value })),
    },
    {
        label: "🩹 Trauma",
        options: [
            "Fracture", "Head Injury", "Burns", "Internal Bleeding",
            "Electric Shock", "Fire Injury", "Severe Head Trauma",
            "Deep Cut Injury", "Spinal Injury", "Bone Dislocation",
            "Crush Injury", "Knife Injury", "Gunshot Injury",
        ].map((value) => ({ label: value, value })),
    },
    {
        label: "🚗 Accidents",
        options: [
            "Road Accident", "Bike Crash", "Car Crash",
            "Truck Collision", "Bus Accident", "Train Accident",
            "Industrial Accident", "Factory Accident",
            "Construction Accident", "Building Collapse",
            "Highway Crash", "Hit and Run", "Explosion Injury",
            "Fuel Leak Accident", "Fall",
        ].map((value) => ({ label: value, value })),
    },
    {
        label: "🔥 Fire & Disaster",
        options: [
            "House Fire", "Gas Explosion", "Chemical Burn",
            "Wildfire Injury", "Smoke Inhalation", "Flood Rescue",
            "Earthquake Injury", "Storm Injury", "Lightning Strike",
            "Toxic Gas Exposure", "Radiation Exposure",
        ].map((value) => ({ label: value, value })),
    },
    {
        label: "☠️ Critical",
        options: [
            "Not Breathing", "Massive Bleeding", "Brain Hemorrhage",
            "Coma", "Near Death Condition", "Multiple Organ Failure",
            "Critical Infection", "Life Support Needed", "Drowning",
            "Poisoning", "Snake Bite",
        ].map((value) => ({ label: value, value })),
    },
    {
        label: "👶 Women & Child",
        options: [
            "Pregnancy Emergency", "Labor Pain", "Pregnancy Bleeding",
            "Premature Labor", "Child Birth Emergency",
            "Infant Breathing Problem", "Newborn Emergency",
            "Child Injury", "Child Unconscious",
        ].map((value) => ({ label: value, value })),
    },
    {
        label: "🧠 Mental Health",
        options: [
            "Suicide Attempt", "Self Harm", "Drug Overdose",
            "Alcohol Poisoning", "Mental Breakdown",
            "Psychiatric Emergency", "Violent Behavior",
            "Hallucination", "Extreme Anxiety",
        ].map((value) => ({ label: value, value })),
    },
    {
        label: "🐍 Animal & Environmental",
        options: [
            "Dog Bite", "Monkey Bite", "Animal Attack",
            "Scorpion Sting", "Insect Allergy", "Heat Stroke",
            "Hypothermia", "Water Contamination",
        ].map((value) => ({ label: value, value })),
    },
    {
        label: "❓ Other",
        options: [
            {
                label: "Other (Type manually)",
                value: "OTHER",
            },
        ],
    },
];

// ==========================================
// CONSTANTS AND HELPERS
// ==========================================

const TERMINAL_STATUSES = [
    "COMPLETED",
    "CANCELLED",
    "EXPIRED",
];

const formatEmergency = (text) =>
    text
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ");

const getStatusColor = (status) => {
    const colors = {
        PENDING:
            "border-yellow-400/20 bg-yellow-400/10 text-yellow-300",
        OFFERED:
            "border-purple-400/20 bg-purple-400/10 text-purple-300",
        DISPATCHED:
            "border-blue-400/20 bg-blue-400/10 text-blue-300",
        ARRIVED:
            "border-orange-400/20 bg-orange-400/10 text-orange-300",
        IN_TRANSIT:
            "border-cyan-400/20 bg-cyan-400/10 text-cyan-300",
        COMPLETED:
            "border-emerald-400/20 bg-emerald-400/10 text-emerald-300",
        CANCELLED:
            "border-red-400/20 bg-red-400/10 text-red-300",
        EXPIRED:
            "border-slate-400/20 bg-slate-400/10 text-slate-300",
    };

    return (
        colors[status] ||
        "border-slate-400/20 bg-slate-400/10 text-slate-300"
    );
};

const getAssignedDriverId = (request) => {
    const driver = request?.assignedDriverId;

    if (!driver) return null;

    return typeof driver === "object"
        ? driver._id?.toString() || null
        : driver.toString();
};

const getRequestId = (request) => request?._id?.toString();

const formatDate = (value) => {
    if (!value) return "Not available";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "Not available";
    }

    return date.toLocaleString();
};

const formatDistance = (value, digits = 2) => {
    const distance = Number(value);

    if (!Number.isFinite(distance)) {
        return "Not available";
    }

    return `${distance.toFixed(digits)} km`;
};

const getHospitalId = (hospital) => {
    if (!hospital) return null;

    return typeof hospital === "object"
        ? hospital._id?.toString() || null
        : hospital.toString();
};

// ==========================================
// REUSABLE UI COMPONENTS
// ==========================================

const SectionHeading = ({
    eyebrow,
    title,
    description,
    icon: Icon,
    action,
}) => (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
            {Icon && (
                <div className="rounded-xl border border-cyan-400/20 bg-cyan-400/10 p-3">
                    <Icon size={22} className="text-cyan-300" />
                </div>
            )}

            <div>
                {eyebrow && (
                    <p className="ll-eyebrow mb-1">{eyebrow}</p>
                )}

                <h2 className="text-lg font-bold tracking-tight text-white sm:text-xl">
                    {title}
                </h2>

                {description && (
                    <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-400">
                        {description}
                    </p>
                )}
            </div>
        </div>

        {action}
    </div>
);

const StatusBadge = ({ status }) => (
    <span
        className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold tracking-wide ${getStatusColor(status)}`}
    >
        <span className="h-1.5 w-1.5 rounded-full bg-current" />
        {(status || "UNKNOWN").replaceAll("_", " ")}
    </span>
);

const EmptyState = ({
    icon: Icon = ClipboardList,
    title,
    description,
}) => (
    <div className="rounded-2xl border border-dashed border-slate-700/80 bg-slate-950/30 px-5 py-12 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/5">
            <Icon size={27} className="text-slate-400" />
        </div>

        <h3 className="font-semibold text-slate-200">
            {title}
        </h3>

        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-slate-500">
            {description}
        </p>
    </div>
);

const MetricCard = ({
    title,
    value,
    description,
    icon: Icon,
    accent = "cyan",
}) => {
    const accents = {
        cyan: {
            icon: "text-cyan-300",
            background: "bg-cyan-400/10",
        },
        blue: {
            icon: "text-blue-300",
            background: "bg-blue-400/10",
        },
        green: {
            icon: "text-emerald-300",
            background: "bg-emerald-400/10",
        },
        violet: {
            icon: "text-violet-300",
            background: "bg-violet-400/10",
        },
    };

    const style = accents[accent] || accents.cyan;

    return (
        <div className="ll-glass ll-glass-hover ll-metric group relative overflow-hidden p-5 transition-all">
            <div className="absolute -right-8 -top-8 h-28 w-28 rounded-full bg-white/[0.025] blur-2xl transition-transform duration-500 group-hover:scale-150" />

            <div className="relative flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-slate-400">
                    {title}
                </p>

                <div className={`rounded-xl p-3 ${style.background}`}>
                    <Icon size={21} className={style.icon} />
                </div>
            </div>

            <h3 className="relative mt-5 text-3xl font-bold tracking-tight text-white">
                {value}
            </h3>

            <p className="relative mt-1 text-xs text-slate-500">
                {description}
            </p>
        </div>
    );
};

// ==========================================
// USER DASHBOARD
// ==========================================

const UserDashboard = () => {
    const [form, setForm] = useState({
        emergencyType: "",
        description: "",
        latitude: null,
        longitude: null,
    });

    const [customEmergency, setCustomEmergency] = useState("");
    const [search, setSearch] = useState("");
    const [suggestions, setSuggestions] = useState([]);

    const [showMap, setShowMap] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [loading, setLoading] = useState(false);
    const [cancelling, setCancelling] = useState(false);
    const [hospitalLoading, setHospitalLoading] = useState("");

    const [requests, setRequests] = useState([]);
    const [selectedRequest, setSelectedRequest] = useState(null);

    const [driverLocation, setDriverLocation] = useState(null);
    const [trackingActive, setTrackingActive] = useState(false);

    // Live ETA received from the backend.
    const [etaData, setEtaData] = useState(null);

    const [locationLoading, setLocationLoading] = useState(false);

    const boxRef = useRef(null);
    const modalRef = useRef(null);
    const selectedRequestRef = useRef(null);
    const searchAbortRef = useRef(null);
    const searchTimerRef = useRef(null);
    const fetchSequenceRef = useRef(0);

    // Keep the latest selected request available to socket callbacks.
    selectedRequestRef.current = selectedRequest;

    // ==========================================
    // FETCH USER REQUESTS
    // ==========================================

    const fetchRequests = useCallback(async () => {
        const fetchId = ++fetchSequenceRef.current;

        try {
            setLoading(true);

            const { data } = await API.get("/requests/my");

            const list = Array.isArray(data.data?.requests)
                ? data.data.requests
                : Array.isArray(data.data)
                    ? data.data
                    : [];

            // Ignore an older response if a newer request has completed.
            if (fetchId !== fetchSequenceRef.current) return;

            setRequests(list);

            setSelectedRequest((current) => {
                if (!current) {
                    return (
                        list.find(
                            (request) =>
                                !TERMINAL_STATUSES.includes(request.status)
                        ) || list[0] || null
                    );
                }

                return (
                    list.find(
                        (request) =>
                            getRequestId(request) === getRequestId(current)
                    ) || null
                );
            });
        } catch (error) {
            console.error(
                "Request loading error:",
                error.response?.data || error.message
            );
        } finally {
            if (fetchId === fetchSequenceRef.current) {
                setLoading(false);
            }
        }
    }, []);

    useEffect(() => {
        fetchRequests();
    }, [fetchRequests]);

    // ==========================================
    // KEEP TRACKING STATE SYNCHRONIZED
    // ==========================================

    useEffect(() => {
        const active =
            Boolean(getAssignedDriverId(selectedRequest)) &&
            !TERMINAL_STATUSES.includes(selectedRequest?.status);

        setTrackingActive(active);

        if (!active) {
            setDriverLocation(null);
            setEtaData(null);
        } else {
            // Restore ETA from the selected request if available.
            const savedETA =
                selectedRequest?.route?.estimatedDurationMinutes ??
                selectedRequest?.aiRecommendation?.estimatedArrivalMinutes;

            const savedDistance =
                selectedRequest?.route?.distanceKm ??
                selectedRequest?.aiRecommendation?.estimatedDistanceKm;

            if (
                Number.isFinite(Number(savedETA)) &&
                Number.isFinite(Number(savedDistance))
            ) {
                setEtaData({
                    estimatedArrivalMinutes: Number(savedETA),
                    distanceKm: Number(savedDistance),
                    estimationType: "GPS_BASED_ESTIMATE",
                });
            } else {
                setEtaData(null);
            }
        }
    }, [
        selectedRequest?._id,
        selectedRequest?.status,
        selectedRequest?.assignedDriverId,
    ]);

    // ==========================================
    // SOCKET.IO REAL-TIME EVENTS
    // ==========================================

    useEffect(() => {
        connectSocket();

        const handleStatusUpdate = (payload) => {
            const updatedRequest = payload?.request;

            if (!updatedRequest?._id) {
                fetchRequests();
                return;
            }

            const updatedId = getRequestId(updatedRequest);

            setRequests((current) =>
                current.map((request) =>
                    getRequestId(request) === updatedId
                        ? { ...request, ...updatedRequest }
                        : request
                )
            );

            setSelectedRequest((current) =>
                current && getRequestId(current) === updatedId
                    ? { ...current, ...updatedRequest }
                    : current
            );

            fetchRequests();
        };

        const handleDriverAssigned = (payload) => {
            if (payload?.requestId) {
                fetchRequests();
            }
        };

        const handleLocationUpdate = (payload) => {
            const selected = selectedRequestRef.current;

            if (!selected || !payload?.requestId) return;

            if (
                getRequestId(selected) !==
                String(payload.requestId)
            ) {
                return;
            }

            if (TERMINAL_STATUSES.includes(selected.status)) return;

            const coordinates = payload.coordinates;

            let latitude;
            let longitude;

            if (
                Array.isArray(coordinates) &&
                coordinates.length >= 2
            ) {
                longitude = Number(coordinates[0]);
                latitude = Number(coordinates[1]);
            } else {
                latitude = Number(payload.latitude);
                longitude = Number(payload.longitude);
            }

            if (
                !Number.isFinite(latitude) ||
                !Number.isFinite(longitude) ||
                latitude < -90 ||
                latitude > 90 ||
                longitude < -180 ||
                longitude > 180
            ) {
                return;
            }

            setDriverLocation({
                latitude,
                longitude,
            });

            // Some backend location payloads also include ETA.
            if (payload.eta) {
                const distanceKm = Number(payload.eta.distanceKm);

                const estimatedArrivalMinutes = Number(
                    payload.eta.estimatedArrivalMinutes
                );

                if (
                    Number.isFinite(distanceKm) &&
                    Number.isFinite(estimatedArrivalMinutes)
                ) {
                    setEtaData({
                        distanceKm,
                        estimatedArrivalMinutes,
                        calculatedAt:
                            payload.eta.calculatedAt ||
                            new Date().toISOString(),
                        estimationType:
                            payload.eta.estimationType ||
                            "GPS_BASED_ESTIMATE",
                    });
                }
            }
        };

        const handleETAUpdate = (payload) => {
            const selected = selectedRequestRef.current;

            if (!selected || !payload?.requestId) return;

            if (
                getRequestId(selected) !== String(payload.requestId)
            ) {
                return;
            }

            if (TERMINAL_STATUSES.includes(selected.status)) return;

            const distanceKm = Number(payload.distanceKm);

            const estimatedArrivalMinutes = Number(
                payload.estimatedArrivalMinutes
            );

            if (
                !Number.isFinite(distanceKm) ||
                !Number.isFinite(estimatedArrivalMinutes)
            ) {
                return;
            }

            setEtaData({
                distanceKm,
                estimatedArrivalMinutes,
                calculatedAt:
                    payload.calculatedAt ||
                    new Date().toISOString(),
                estimationType:
                    payload.estimationType ||
                    "GPS_BASED_ESTIMATE",
            });
        };

        const handleRequestCreated = () => {
            fetchRequests();
        };

        const handleAIUpdate = () => {
            fetchRequests();
        };

        socket.on("status_update", handleStatusUpdate);
        socket.on("driver_assigned", handleDriverAssigned);
        socket.on("location_update", handleLocationUpdate);
        socket.on("eta_updated", handleETAUpdate);
        socket.on("request_created", handleRequestCreated);
        socket.on("ai_assessment_updated", handleAIUpdate);
        socket.on("hospital_recommendations_updated", handleStatusUpdate);
        socket.on("hospital_selected", handleStatusUpdate);

        return () => {
            socket.off("status_update", handleStatusUpdate);
            socket.off("driver_assigned", handleDriverAssigned);
            socket.off("location_update", handleLocationUpdate);
            socket.off("eta_updated", handleETAUpdate);
            socket.off("request_created", handleRequestCreated);
            socket.off("ai_assessment_updated", handleAIUpdate);
            socket.off("hospital_recommendations_updated", handleStatusUpdate);
            socket.off("hospital_selected", handleStatusUpdate);
        };
    }, [fetchRequests]);

    // ==========================================
    // SEARCH LOCATION - DEBOUNCED
    // ==========================================

    const handleSearch = (value) => {
        setSearch(value);
        setSuggestions([]);

        if (searchTimerRef.current) {
            clearTimeout(searchTimerRef.current);
        }

        if (searchAbortRef.current) {
            searchAbortRef.current.abort();
        }

        if (!value || value.trim().length < 3) {
            return;
        }

        searchTimerRef.current = setTimeout(async () => {
            const controller = new AbortController();
            searchAbortRef.current = controller;

            try {
                const url = new URL(
                    "https://nominatim.openstreetmap.org/search"
                );

                url.searchParams.set("format", "json");
                url.searchParams.set("q", value.trim());
                url.searchParams.set("limit", "6");

                const response = await fetch(url.toString(), {
                    signal: controller.signal,
                    headers: {
                        Accept: "application/json",
                    },
                });

                if (!response.ok) {
                    throw new Error("Location search failed");
                }

                const data = await response.json();

                if (!controller.signal.aborted) {
                    setSuggestions(Array.isArray(data) ? data : []);
                }
            } catch (error) {
                if (error.name !== "AbortError") {
                    console.error("Location search error:", error);
                    setSuggestions([]);
                }
            }
        }, 500);
    };

    useEffect(() => {
        return () => {
            if (searchTimerRef.current) {
                clearTimeout(searchTimerRef.current);
            }

            if (searchAbortRef.current) {
                searchAbortRef.current.abort();
            }
        };
    }, []);

    // ==========================================
    // SELECT LOCATION
    // ==========================================

    const handleSelectLocation = (place) => {
        const latitude = Number(place.lat);
        const longitude = Number(place.lon);

        if (
            !Number.isFinite(latitude) ||
            !Number.isFinite(longitude) ||
            latitude < -90 ||
            latitude > 90 ||
            longitude < -180 ||
            longitude > 180
        ) {
            alert("Invalid location coordinates.");
            return;
        }

        setForm((previous) => ({
            ...previous,
            latitude,
            longitude,
        }));

        setSearch(place.display_name || "");
        setSuggestions([]);
    };

    // ==========================================
    // GET CURRENT GPS LOCATION
    // ==========================================

    const getCurrentLocation = () =>
        new Promise((resolve, reject) => {
            if (!navigator.geolocation) {
                reject(new Error("Geolocation is not supported."));
                return;
            }

            navigator.geolocation.getCurrentPosition(
                (position) => {
                    resolve({
                        latitude: position.coords.latitude,
                        longitude: position.coords.longitude,
                    });
                },
                (error) => {
                    reject(
                        new Error(
                            error.code === error.PERMISSION_DENIED
                                ? "Location permission was denied. Please allow location access."
                                : "Unable to get your current location. Please try again."
                        )
                    );
                },
                {
                    enableHighAccuracy: true,
                    timeout: 15000,
                    maximumAge: 5000,
                }
            );
        });

    const handleUseCurrentLocation = async () => {
        setLocationLoading(true);

        try {
            const location = await getCurrentLocation();

            setForm((previous) => ({
                ...previous,
                latitude: location.latitude,
                longitude: location.longitude,
            }));

            setSearch("Current GPS location");
            setSuggestions([]);
        } catch (error) {
            alert(error.message);
        } finally {
            setLocationLoading(false);
        }
    };

    // ==========================================
    // CREATE EMERGENCY REQUEST
    // ==========================================

    const createEmergencyRequest = async ({
        emergencyType,
        description,
        latitude,
        longitude,
    }) => {
        const { data } = await API.post("/requests", {
            emergencyType,
            description,
            location: {
                type: "Point",
                coordinates: [longitude, latitude],
            },
        });

        const createdRequest = data.data?.request || data.data;

        if (createdRequest?._id) {
            setRequests((current) => [
                createdRequest,
                ...current.filter(
                    (request) =>
                        getRequestId(request) !==
                        getRequestId(createdRequest)
                ),
            ]);

            setSelectedRequest(createdRequest);
        }

        await fetchRequests();

        return createdRequest;
    };

    // ==========================================
    // SOS EMERGENCY
    // ==========================================

    const handleSOS = async () => {
        if (submitting) return;

        const confirmed = window.confirm(
            "Send an emergency SOS request using your current GPS location?"
        );

        if (!confirmed) return;

        setSubmitting(true);

        try {
            const location = await getCurrentLocation();

            const createdRequest = await createEmergencyRequest({
                emergencyType: "SOS Emergency",
                description: "User triggered emergency SOS alert.",
                latitude: location.latitude,
                longitude: location.longitude,
            });

            if (createdRequest) {
                alert("Emergency SOS request submitted.");
            }
        } catch (error) {
            console.error("SOS error:", error);

            alert(
                error.response?.data?.message ||
                error.message ||
                "Unable to submit SOS request."
            );
        } finally {
            setSubmitting(false);
        }
    };

    // ==========================================
    // NORMAL EMERGENCY REQUEST
    // ==========================================

    const handleSubmit = async () => {
        if (submitting) return;

        if (
            form.latitude === null ||
            form.longitude === null
        ) {
            alert("Please select your emergency location.");
            return;
        }

        if (!form.emergencyType) {
            alert("Please select an emergency type.");
            return;
        }

        const finalEmergency =
            form.emergencyType === "OTHER"
                ? customEmergency.trim()
                : form.emergencyType;

        if (!finalEmergency) {
            alert("Please describe the emergency.");
            return;
        }

        setSubmitting(true);

        try {
            const createdRequest = await createEmergencyRequest({
                emergencyType: formatEmergency(finalEmergency),
                description: form.description.trim(),
                latitude: form.latitude,
                longitude: form.longitude,
            });

            if (createdRequest) {
                alert("Emergency request submitted successfully.");

                setForm({
                    emergencyType: "",
                    description: "",
                    latitude: null,
                    longitude: null,
                });

                setCustomEmergency("");
                setSearch("");
                setSuggestions([]);
            }
        } catch (error) {
            console.error("Request error:", error);

            alert(
                error.response?.data?.message ||
                "Unable to submit emergency request."
            );
        } finally {
            setSubmitting(false);
        }
    };

    // ==========================================
    // CANCEL REQUEST
    // ==========================================

    const handleCancel = async () => {
        const requestId = getRequestId(selectedRequest);

        if (!requestId || cancelling) return;

        const confirmed = window.confirm(
            "Are you sure you want to cancel this emergency request?"
        );

        if (!confirmed) return;

        try {
            setCancelling(true);

            await API.patch(`/requests/${requestId}/cancel`);

            setTrackingActive(false);
            setDriverLocation(null);
            setEtaData(null);

            await fetchRequests();

            alert("Emergency request cancelled.");
        } catch (error) {
            console.error("Cancel request error:", error);

            alert(
                error.response?.data?.message ||
                "Unable to cancel request."
            );
        } finally {
            setCancelling(false);
        }
    };

    // ==========================================
    // SELECT RECOMMENDED HOSPITAL
    // ==========================================

    const handleSelectHospital = async (hospitalId) => {
        if (!selectedRequest?._id || !hospitalId || hospitalLoading) {
            return;
        }

        const confirmed = window.confirm(
            "Select this hospital for your emergency request?"
        );

        if (!confirmed) return;

        try {
            setHospitalLoading(hospitalId);

            await API.patch(
                `/requests/${selectedRequest._id}/hospital/${hospitalId}`
            );

            await fetchRequests();

            alert("Hospital selected successfully.");
        } catch (error) {
            console.error("Hospital selection error:", error);

            alert(
                error.response?.data?.message ||
                "Unable to select this hospital."
            );
        } finally {
            setHospitalLoading("");
        }
    };

    // ==========================================
    // SELECT REQUEST FOR TRACKING
    // ==========================================

    const selectRequest = (request) => {
        setSelectedRequest(request);
        setDriverLocation(null);
        setEtaData(null);

        setTrackingActive(
            Boolean(getAssignedDriverId(request)) &&
            !TERMINAL_STATUSES.includes(request.status)
        );

        // Restore previously calculated ETA if available.
        const savedETA =
            request.route?.estimatedDurationMinutes ??
            request.aiRecommendation?.estimatedArrivalMinutes;

        const savedDistance =
            request.route?.distanceKm ??
            request.aiRecommendation?.estimatedDistanceKm;

        if (
            Number.isFinite(Number(savedETA)) &&
            Number.isFinite(Number(savedDistance))
        ) {
            setEtaData({
                estimatedArrivalMinutes: Number(savedETA),
                distanceKm: Number(savedDistance),
                estimationType: "GPS_BASED_ESTIMATE",
            });
        }
    };

    // ==========================================
    // MAP MODAL OUTSIDE CLICK
    // ==========================================

    useEffect(() => {
        const handleOutsideClick = (event) => {
            if (
                modalRef.current &&
                !modalRef.current.contains(event.target)
            ) {
                setShowMap(false);
            }
        };

        if (showMap) {
            document.addEventListener(
                "mousedown",
                handleOutsideClick
            );
        }

        return () => {
            document.removeEventListener(
                "mousedown",
                handleOutsideClick
            );
        };
    }, [showMap]);

    // ==========================================
    // DERIVED DATA
    // ==========================================

    const activeRequests = requests.filter(
        (request) =>
            !TERMINAL_STATUSES.includes(request.status)
    );

    const completedRequests = requests.filter(
        (request) => request.status === "COMPLETED"
    );

    const hasAssignedDriver =
        Boolean(getAssignedDriverId(selectedRequest));

    const selectedHospitalId =
        getHospitalId(selectedRequest?.hospitalId);

    const hospitalRecommendations = Array.isArray(
        selectedRequest?.hospitalRecommendations
    )
        ? selectedRequest.hospitalRecommendations
        : [];

    const aiExplanation =
        selectedRequest?.ai?.aiRaw?.explanation;

    const selectedEmergencyOption = emergencyGroups
        .flatMap((group) => group.options)
        .find(
            (option) => option.value === form.emergencyType
        ) || null;

    const canCancelSelectedRequest =
        selectedRequest &&
        !TERMINAL_STATUSES.includes(selectedRequest.status);

    // ==========================================
    // USER INTERFACE
    // ==========================================

    return (
        <div className="ll-app-shell ll-page-enter min-h-screen text-white">

            {/* BACKGROUND */}

            <div className="ll-grid-background pointer-events-none fixed inset-0 -z-20" />

            <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
                <div className="absolute -left-40 top-20 h-96 w-96 rounded-full bg-cyan-500/10 blur-[120px]" />
                <div className="absolute -right-40 top-1/3 h-96 w-96 rounded-full bg-blue-500/10 blur-[120px]" />
                <div className="absolute bottom-0 left-1/3 h-80 w-80 rounded-full bg-red-500/5 blur-[120px]" />
            </div>

            {/* ======================================
                TOP NAVIGATION
            ====================================== */}

            <header className="sticky top-0 z-40 border-b border-white/10 bg-slate-950/80 shadow-2xl backdrop-blur-2xl">
                <div className="mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-4 px-4 py-4 md:px-6 lg:px-8">

                    <div className="flex items-center gap-3">
                        <div className="rounded-2xl border border-cyan-400/20 bg-cyan-400/10 p-3 shadow-lg shadow-cyan-500/10">
                            <Ambulance
                                size={27}
                                className="text-cyan-300"
                            />
                        </div>

                        <div>
                            <p className="ll-eyebrow">
                                Emergency Response Network
                            </p>

                            <h1 className="text-xl font-black tracking-tight text-white sm:text-2xl">
                                LifeLine
                                <span className="ml-2 font-medium text-cyan-300">
                                    Patient
                                </span>
                            </h1>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                        <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-300">
                            <span className="ll-status-dot ll-status-dot-green" />
                            Emergency portal active
                        </div>

                        <button
                            onClick={fetchRequests}
                            disabled={loading}
                            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-semibold text-slate-300 transition hover:border-cyan-400/30 hover:bg-cyan-400/10 hover:text-cyan-300 disabled:opacity-50"
                        >
                            <RefreshCw
                                size={16}
                                className={loading ? "animate-spin" : ""}
                            />
                            Refresh
                        </button>
                    </div>
                </div>
            </header>

            <main className="mx-auto max-w-[1500px] space-y-7 px-4 py-7 md:px-6 lg:px-8">

                {/* ======================================
                    WELCOME HERO
                ====================================== */}

                <section className="relative overflow-hidden rounded-3xl border border-cyan-400/15 bg-gradient-to-br from-cyan-950/50 via-slate-900/80 to-indigo-950/40 p-6 shadow-2xl shadow-black/20 md:p-8">
                    <div className="absolute -right-20 -top-24 h-72 w-72 rounded-full bg-cyan-400/10 blur-3xl" />
                    <div className="absolute -bottom-24 left-1/3 h-60 w-60 rounded-full bg-blue-500/10 blur-3xl" />

                    <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
                        <div className="max-w-3xl">
                            <p className="ll-eyebrow">
                                Patient Emergency Portal
                            </p>

                            <h2 className="mt-3 text-3xl font-black tracking-tight text-white sm:text-4xl">
                                Emergency assistance,
                                <span className="ll-gradient-text block">
                                    when every moment matters.
                                </span>
                            </h2>

                            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
                                Submit an emergency request, share your
                                location and follow ambulance dispatch
                                updates from one place.
                            </p>

                            <div className="mt-5 flex flex-wrap gap-3">
                                <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/20 px-3 py-2 text-xs font-semibold text-slate-300">
                                    <ShieldCheck
                                        size={15}
                                        className="text-emerald-300"
                                    />
                                    Secure request portal
                                </span>

                                <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/20 px-3 py-2 text-xs font-semibold text-slate-300">
                                    <Radio
                                        size={15}
                                        className="text-cyan-300"
                                    />
                                    Live dispatch updates
                                </span>
                            </div>
                        </div>

                        <div className="relative grid grid-cols-2 gap-3 lg:min-w-[270px]">
                            <div className="rounded-2xl border border-white/10 bg-black/20 p-4 text-center backdrop-blur-xl">
                                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-400/10">
                                    <Activity
                                        size={22}
                                        className="text-cyan-300"
                                    />
                                </div>

                                <p className="mt-3 text-2xl font-black text-white">
                                    {activeRequests.length}
                                </p>

                                <p className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                    Active requests
                                </p>
                            </div>

                            <div className="rounded-2xl border border-white/10 bg-black/20 p-4 text-center backdrop-blur-xl">
                                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-400/10">
                                    <CheckCircle2
                                        size={22}
                                        className="text-emerald-300"
                                    />
                                </div>

                                <p className="mt-3 text-2xl font-black text-white">
                                    {completedRequests.length}
                                </p>

                                <p className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                    Completed
                                </p>
                            </div>
                        </div>
                    </div>
                </section>

                {/* ======================================
                    DASHBOARD METRICS
                ====================================== */}

                <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <MetricCard
                        title="Total Requests"
                        value={requests.length}
                        description="All submitted emergency requests"
                        icon={ClipboardList}
                        accent="blue"
                    />

                    <MetricCard
                        title="Active Requests"
                        value={activeRequests.length}
                        description="Requests being processed"
                        icon={Activity}
                        accent="cyan"
                    />

                    <MetricCard
                        title="Completed"
                        value={completedRequests.length}
                        description="Successfully completed requests"
                        icon={CheckCircle2}
                        accent="green"
                    />

                    <MetricCard
                        title="Ambulance Tracking"
                        value={trackingActive ? "Active" : "Inactive"}
                        description={
                            trackingActive
                                ? "Assigned driver tracking"
                                : "No active driver tracking"
                        }
                        icon={MapPinned}
                        accent="violet"
                    />
                </section>

                {/* ======================================
                    MAIN TWO-COLUMN LAYOUT
                ====================================== */}

                <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(350px,0.85fr)_minmax(0,1.5fr)]">

                    {/* ======================================
                        EMERGENCY BOOKING PANEL
                    ====================================== */}

                    <section className="ll-glass relative overflow-visible p-5 md:p-6">
                        <div className="absolute -right-12 -top-12 h-40 w-40 rounded-full bg-red-500/5 blur-3xl" />

                        <div className="relative">
                            <SectionHeading
                                eyebrow="Request assistance"
                                title="Emergency Request"
                                description="Share the emergency details and your exact location."
                                icon={Ambulance}
                            />

                            {/* SOS BUTTON */}

                            <button
                                disabled={submitting}
                                onClick={handleSOS}
                                className="ll-emergency-button ll-emergency-pulse group relative mb-6 flex w-full items-center justify-center gap-3 overflow-hidden rounded-2xl border border-red-400/30 bg-gradient-to-r from-red-600 to-red-500 p-4 text-base font-black tracking-wide text-white shadow-xl shadow-red-950/30 transition hover:-translate-y-0.5 hover:from-red-500 hover:to-red-400 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                <span className="absolute inset-0 bg-white/10 opacity-0 transition group-hover:opacity-100" />

                                {submitting ? (
                                    <RefreshCw
                                        size={22}
                                        className="animate-spin"
                                    />
                                ) : (
                                    <AlertTriangle size={23} />
                                )}

                                <span className="relative">
                                    {submitting
                                        ? "PROCESSING REQUEST..."
                                        : "EMERGENCY SOS"}
                                </span>
                            </button>

                            <div className="mb-6 flex items-start gap-2 rounded-xl border border-red-400/15 bg-red-400/5 p-3">
                                <ShieldAlert
                                    size={17}
                                    className="mt-0.5 shrink-0 text-red-300"
                                />

                                <p className="text-xs leading-relaxed text-slate-400">
                                    SOS uses your current GPS location and
                                    submits an emergency request immediately
                                    after confirmation.
                                </p>
                            </div>

                            {/* EMERGENCY TYPE */}

                            <div className="space-y-2">
                                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400">
                                    Emergency Category
                                </label>

                                <Select
                                    options={emergencyGroups}
                                    placeholder="Select emergency type..."
                                    className="mt-2 text-black"
                                    classNamePrefix="emergency-select"
                                    maxMenuHeight={300}
                                    value={selectedEmergencyOption}
                                    isSearchable
                                    styles={{
                                        control: (base, state) => ({
                                            ...base,
                                            backgroundColor: "rgba(255,255,255,0.96)",
                                            borderRadius: "12px",
                                            padding: "5px",
                                            fontSize: "14px",
                                            border: state.isFocused
                                                ? "1px solid #22d3ee"
                                                : "1px solid transparent",
                                            boxShadow: "none",
                                            minHeight: "52px",
                                        }),
                                        menu: (base) => ({
                                            ...base,
                                            backgroundColor: "#111827",
                                            color: "white",
                                            zIndex: 9999,
                                            borderRadius: "12px",
                                            overflow: "hidden",
                                        }),
                                        menuList: (base) => ({
                                            ...base,
                                            maxHeight: "300px",
                                            overflowY: "auto",
                                        }),
                                        option: (base, state) => ({
                                            ...base,
                                            backgroundColor: state.isFocused
                                                ? "#1e40af"
                                                : "#111827",
                                            color: "white",
                                            padding: 13,
                                            cursor: "pointer",
                                        }),
                                        groupHeading: (base) => ({
                                            ...base,
                                            color: "#67e8f9",
                                            fontWeight: "bold",
                                            backgroundColor: "#1f2937",
                                            padding: "9px 12px",
                                        }),
                                        singleValue: (base) => ({
                                            ...base,
                                            color: "#111827",
                                            fontWeight: 600,
                                        }),
                                        input: (base) => ({
                                            ...base,
                                            color: "#111827",
                                        }),
                                    }}
                                    onChange={(selected) =>
                                        setForm((previous) => ({
                                            ...previous,
                                            emergencyType: selected?.value || "",
                                        }))
                                    }
                                />
                            </div>

                            {/* OTHER EMERGENCY */}

                            {form.emergencyType === "OTHER" && (
                                <div className="mt-4">
                                    <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-400">
                                        Describe Emergency Type
                                    </label>

                                    <input
                                        type="text"
                                        value={customEmergency}
                                        onChange={(event) =>
                                            setCustomEmergency(event.target.value)
                                        }
                                        className="ll-input"
                                        placeholder="Enter emergency type..."
                                    />
                                </div>
                            )}

                            {/* DESCRIPTION */}

                            <div className="mt-5">
                                <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-400">
                                    Additional Details
                                </label>

                                <textarea
                                    value={form.description}
                                    onChange={(event) =>
                                        setForm((previous) => ({
                                            ...previous,
                                            description: event.target.value,
                                        }))
                                    }
                                    className="ll-input min-h-[115px] resize-y"
                                    placeholder="Describe what happened and any important details..."
                                    rows={4}
                                />

                                <p className="mt-2 text-right text-[11px] text-slate-500">
                                    Optional information
                                </p>
                            </div>

                            {/* LOCATION SEARCH */}

                            <div ref={boxRef} className="relative mt-5">
                                <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-400">
                                    Emergency Location
                                </label>

                                <div className="relative">
                                    <Search
                                        size={17}
                                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
                                    />

                                    <input
                                        className="ll-input pl-10"
                                        placeholder="Search area, street or landmark..."
                                        value={search}
                                        onChange={(event) =>
                                            handleSearch(event.target.value)
                                        }
                                    />
                                </div>

                                {suggestions.length > 0 && (
                                    <div className="absolute z-50 mt-2 max-h-64 w-full overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 shadow-2xl">
                                        {suggestions.map((place) => (
                                            <button
                                                key={place.place_id}
                                                type="button"
                                                className="flex w-full items-start gap-3 border-b border-white/5 p-3 text-left transition last:border-0 hover:bg-cyan-400/10"
                                                onClick={() =>
                                                    handleSelectLocation(place)
                                                }
                                            >
                                                <MapPin
                                                    size={17}
                                                    className="mt-0.5 shrink-0 text-cyan-300"
                                                />

                                                <span className="text-xs leading-relaxed text-slate-200">
                                                    {place.display_name}
                                                </span>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* CURRENT LOCATION */}

                            <button
                                type="button"
                                onClick={handleUseCurrentLocation}
                                disabled={locationLoading}
                                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-400/20 bg-cyan-400/10 p-3 text-sm font-semibold text-cyan-200 transition hover:bg-cyan-400/20 disabled:opacity-50"
                            >
                                {locationLoading ? (
                                    <RefreshCw
                                        size={17}
                                        className="animate-spin"
                                    />
                                ) : (
                                    <LocateFixed size={17} />
                                )}

                                {locationLoading
                                    ? "Getting GPS location..."
                                    : "Use Current GPS Location"}
                            </button>

                            {/* MAP */}

                            <button
                                type="button"
                                onClick={() => setShowMap(true)}
                                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 p-3 text-sm font-semibold text-slate-200 transition hover:border-blue-400/30 hover:bg-blue-400/10 hover:text-blue-200"
                            >
                                <MapPinned size={17} />
                                Select Location on Map
                            </button>

                            {/* LOCATION SELECTED */}

                            {form.latitude !== null &&
                                form.longitude !== null && (
                                    <div className="mt-4 rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-4">
                                        <div className="flex items-start gap-3">
                                            <div className="rounded-lg bg-emerald-400/10 p-2">
                                                <CheckCircle2
                                                    size={18}
                                                    className="text-emerald-300"
                                                />
                                            </div>

                                            <div className="min-w-0">
                                                <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                                                    Location selected
                                                </p>

                                                <p className="mt-1 break-all text-xs text-slate-400">
                                                    {form.latitude.toFixed(5)},{" "}
                                                    {form.longitude.toFixed(5)}
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                )}

                            {/* SUBMIT */}

                            <button
                                disabled={submitting}
                                onClick={handleSubmit}
                                className="ll-button ll-emergency-button mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-red-600 to-rose-500 py-4 text-base font-black text-white shadow-lg shadow-red-950/20 transition hover:-translate-y-0.5 hover:from-red-500 hover:to-rose-400 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                {submitting ? (
                                    <RefreshCw
                                        size={19}
                                        className="animate-spin"
                                    />
                                ) : (
                                    <Ambulance size={21} />
                                )}

                                {submitting
                                    ? "Submitting Request..."
                                    : "Send Emergency Request"}
                            </button>

                            <p className="mt-3 text-center text-[11px] leading-relaxed text-slate-500">
                                Verify your location before submitting.
                                For immediate danger, contact local emergency
                                services directly as well.
                            </p>
                        </div>
                    </section>

                    {/* ======================================
                        REQUEST TRACKING PANEL
                    ====================================== */}

                    <section className="ll-glass min-w-0 p-5 md:p-6">

                        <SectionHeading
                            eyebrow="Request management"
                            title="My Emergency Requests"
                            description="View request progress, assigned ambulance information and dispatch updates."
                            icon={Activity}
                            action={
                                <button
                                    onClick={fetchRequests}
                                    disabled={loading}
                                    className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-xs font-semibold text-slate-300 transition hover:border-cyan-400/30 hover:bg-cyan-400/10 hover:text-cyan-300 disabled:opacity-50"
                                >
                                    <RefreshCw
                                        size={15}
                                        className={loading ? "animate-spin" : ""}
                                    />
                                    Refresh
                                </button>
                            }
                        />

                        {/* REQUEST COUNTS */}

                        <div className="mb-5 grid grid-cols-2 gap-3">
                            <div className="rounded-xl border border-cyan-400/15 bg-cyan-400/5 p-4">
                                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                                    Active requests
                                </p>

                                <p className="mt-2 text-2xl font-black text-cyan-300">
                                    {activeRequests.length}
                                </p>
                            </div>

                            <div className="rounded-xl border border-emerald-400/15 bg-emerald-400/5 p-4">
                                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                                    Completed
                                </p>

                                <p className="mt-2 text-2xl font-black text-emerald-300">
                                    {completedRequests.length}
                                </p>
                            </div>
                        </div>

                        {/* REQUEST LIST */}

                        {loading && requests.length === 0 ? (
                            <div className="rounded-2xl border border-white/5 bg-slate-950/40 px-5 py-12 text-center">
                                <RefreshCw
                                    size={28}
                                    className="mx-auto mb-3 animate-spin text-cyan-300"
                                />

                                <p className="text-sm text-slate-400">
                                    Loading your emergency requests...
                                </p>
                            </div>
                        ) : requests.length === 0 ? (
                            <EmptyState
                                icon={ClipboardList}
                                title="No emergency requests yet"
                                description="Once you submit an emergency request, its dispatch status and details will appear here."
                            />
                        ) : (
                            <div className="space-y-3">
                                {requests.map((request) => {
                                    const isSelected =
                                        getRequestId(selectedRequest) ===
                                        getRequestId(request);

                                    return (
                                        <button
                                            key={request._id}
                                            onClick={() => selectRequest(request)}
                                            className={`group w-full rounded-2xl border p-4 text-left transition-all duration-200 ${isSelected
                                                    ? "border-cyan-400/40 bg-cyan-400/10 shadow-lg shadow-cyan-950/20"
                                                    : "border-white/10 bg-slate-950/40 hover:border-white/20 hover:bg-white/5"
                                                }`}
                                        >
                                            <div className="flex flex-wrap items-center justify-between gap-3">
                                                <div className="flex min-w-0 items-center gap-3">
                                                    <div className={`rounded-xl p-2.5 ${isSelected
                                                            ? "bg-cyan-400/15"
                                                            : "bg-white/5"
                                                        }`}>
                                                        <Ambulance
                                                            size={20}
                                                            className={
                                                                isSelected
                                                                    ? "text-cyan-300"
                                                                    : "text-slate-400"
                                                            }
                                                        />
                                                    </div>

                                                    <div className="min-w-0">
                                                        <h3 className="truncate font-bold text-white">
                                                            {request.emergencyType ||
                                                                "Emergency Request"}
                                                        </h3>

                                                        <p className="mt-1 truncate text-[11px] text-slate-500">
                                                            ID: {request._id}
                                                        </p>
                                                    </div>
                                                </div>

                                                <StatusBadge status={request.status} />
                                            </div>

                                            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/5 pt-3">
                                                <span className="inline-flex items-center gap-2 text-xs text-slate-500">
                                                    <Clock3 size={13} />
                                                    {formatDate(request.createdAt)}
                                                </span>

                                                <span className={`inline-flex items-center gap-1 text-xs font-semibold transition ${isSelected
                                                        ? "text-cyan-300"
                                                        : "text-slate-500 group-hover:text-cyan-300"
                                                    }`}>
                                                    View details
                                                    <ChevronRight size={14} />
                                                </span>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        )}

                        {/* ======================================
                            SELECTED REQUEST DETAILS
                        ====================================== */}

                        {selectedRequest && (
                            <div className="mt-7 space-y-5 border-t border-white/10 pt-6">

                                {/* REQUEST HEADER */}

                                <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div>
                                        <p className="ll-eyebrow">
                                            Selected emergency
                                        </p>

                                        <h3 className="mt-1 text-xl font-bold text-white">
                                            {selectedRequest.emergencyType ||
                                                "Emergency Details"}
                                        </h3>

                                        <p className="mt-1 text-xs text-slate-500">
                                            Request ID: {selectedRequest._id}
                                        </p>
                                    </div>

                                    <StatusBadge
                                        status={selectedRequest.status}
                                    />
                                </div>

                                {/* DESCRIPTION */}

                                <div className="rounded-xl border border-white/5 bg-slate-950/40 p-4">
                                    <div className="flex items-center gap-2">
                                        <FileText
                                            size={16}
                                            className="text-slate-400"
                                        />

                                        <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                                            Emergency Description
                                        </p>
                                    </div>

                                    <p className="mt-3 text-sm leading-relaxed text-slate-300">
                                        {selectedRequest.descriptionText ||
                                            selectedRequest.description ||
                                            "No additional description provided."}
                                    </p>

                                    <p className="mt-3 text-xs text-slate-500">
                                        Submitted: {formatDate(selectedRequest.createdAt)}
                                    </p>
                                </div>

                                {/* AI SUMMARY */}

                                {selectedRequest.ai?.aiSummary && (
                                    <div className="overflow-hidden rounded-2xl border border-purple-400/20 bg-gradient-to-br from-purple-500/10 to-indigo-500/5 p-4">
                                        <div className="flex items-center gap-3">
                                            <div className="rounded-xl bg-purple-400/10 p-2.5">
                                                <Sparkles
                                                    size={20}
                                                    className="text-purple-300"
                                                />
                                            </div>

                                            <div>
                                                <p className="text-xs font-bold uppercase tracking-wider text-purple-300">
                                                    AI Dispatch Summary
                                                </p>

                                                <p className="mt-1 text-[11px] text-slate-500">
                                                    Preliminary decision support
                                                </p>
                                            </div>
                                        </div>

                                        <p className="mt-4 text-sm leading-relaxed text-slate-200">
                                            {selectedRequest.ai.aiSummary}
                                        </p>

                                        <div className="mt-4 rounded-lg border border-purple-400/10 bg-black/20 p-3">
                                            <p className="text-xs leading-relaxed text-slate-400">
                                                AI-generated information is
                                                advisory only. It is not a
                                                medical diagnosis.
                                            </p>
                                        </div>
                                    </div>
                                )}

                                {/* AI ASSESSMENT EXPLANATION */}

                                {aiExplanation && (
                                    <div className="rounded-2xl border border-indigo-400/20 bg-indigo-400/5 p-4">
                                        <div className="flex items-center gap-3">
                                            <div className="rounded-xl bg-indigo-400/10 p-2.5">
                                                <HeartPulse
                                                    size={20}
                                                    className="text-indigo-300"
                                                />
                                            </div>

                                            <div>
                                                <p className="text-sm font-bold text-indigo-200">
                                                    AI Assessment Explanation
                                                </p>

                                                <p className="mt-1 text-[11px] text-slate-500">
                                                    Explanation of the generated assessment
                                                </p>
                                            </div>
                                        </div>

                                        {aiExplanation.explanation && (
                                            <p className="mt-4 text-sm leading-relaxed text-slate-200">
                                                {aiExplanation.explanation}
                                            </p>
                                        )}

                                        {[
                                            [
                                                "Severity",
                                                aiExplanation.severityReason,
                                            ],
                                            [
                                                "Priority",
                                                aiExplanation.priorityReason,
                                            ],
                                            [
                                                "Ambulance recommendation",
                                                aiExplanation.ambulanceReason,
                                            ],
                                            [
                                                "Reported information",
                                                aiExplanation.reportedInformation,
                                            ],
                                            [
                                                "Limitations",
                                                aiExplanation.limitations,
                                            ],
                                        ]
                                            .filter(([, value]) => value)
                                            .map(([label, value]) => (
                                                <div
                                                    key={label}
                                                    className="mt-4 border-t border-white/5 pt-3"
                                                >
                                                    <p className="text-[10px] font-bold uppercase tracking-widest text-indigo-200">
                                                        {label}
                                                    </p>

                                                    <p className="mt-1 text-sm leading-relaxed text-slate-300">
                                                        {Array.isArray(value)
                                                            ? value.join("; ")
                                                            : value}
                                                    </p>
                                                </div>
                                            ))}

                                        <div className="mt-4 rounded-lg border border-indigo-400/10 bg-black/20 p-3">
                                            <p className="text-xs leading-relaxed text-slate-400">
                                                AI-generated information is
                                                advisory only. It is not a
                                                medical diagnosis and must not
                                                delay emergency care.
                                            </p>
                                        </div>
                                    </div>
                                )}

                                {/* ======================================
                                    SMART HOSPITAL RECOMMENDATIONS
                                ====================================== */}

                                <div className="rounded-2xl border border-sky-400/20 bg-sky-400/5 p-4">
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                        <div className="flex items-center gap-3">
                                            <div className="rounded-xl bg-sky-400/10 p-2.5">
                                                <Hospital
                                                    size={21}
                                                    className="text-sky-300"
                                                />
                                            </div>

                                            <div>
                                                <h3 className="font-bold text-sky-200">
                                                    Smart Hospital Recommendations
                                                </h3>

                                                <p className="mt-1 text-[11px] text-slate-500">
                                                    Suggested nearby facilities
                                                </p>
                                            </div>
                                        </div>

                                        {selectedRequest.hospitalRecommendationsStatus && (
                                            <span className="rounded-full border border-sky-400/15 bg-sky-400/10 px-3 py-1.5 text-[10px] font-bold tracking-wide text-sky-200">
                                                {selectedRequest.hospitalRecommendationsStatus}
                                            </span>
                                        )}
                                    </div>

                                    {/* SELECTED HOSPITAL */}

                                    {selectedRequest.hospitalName && (
                                        <div className="mt-4 rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-4">
                                            <div className="flex items-center gap-2">
                                                <CheckCircle2
                                                    size={17}
                                                    className="text-emerald-300"
                                                />

                                                <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                                                    Selected Hospital
                                                </p>
                                            </div>

                                            <p className="mt-2 font-bold text-white">
                                                {selectedRequest.hospitalName}
                                            </p>

                                            {selectedRequest.hospitalAddress && (
                                                <p className="mt-1 text-sm leading-relaxed text-slate-400">
                                                    {selectedRequest.hospitalAddress}
                                                </p>
                                            )}
                                        </div>
                                    )}

                                    {/* RECOMMENDATION STATUS */}

                                    {selectedRequest.hospitalRecommendationsStatus === "PENDING" && (
                                        <div className="mt-4 flex items-center gap-3 rounded-xl border border-yellow-400/15 bg-yellow-400/5 p-3">
                                            <RefreshCw
                                                size={17}
                                                className="animate-spin text-yellow-300"
                                            />

                                            <p className="text-sm text-yellow-200">
                                                Hospital recommendations are being prepared.
                                            </p>
                                        </div>
                                    )}

                                    {selectedRequest.hospitalRecommendationsStatus === "FAILED" && (
                                        <div className="mt-4 rounded-xl border border-yellow-400/15 bg-yellow-400/5 p-3">
                                            <p className="text-sm leading-relaxed text-yellow-200">
                                                Hospital recommendations are
                                                currently unavailable. You can
                                                continue with emergency dispatch
                                                without selecting a hospital.
                                            </p>
                                        </div>
                                    )}

                                    {/* RECOMMENDATION CARDS */}

                                    {hospitalRecommendations.length > 0 ? (
                                        <div className="mt-4 space-y-3">
                                            {hospitalRecommendations.map(
                                                (hospital, index) => {
                                                    const hospitalId =
                                                        getHospitalId(
                                                            hospital.hospitalId
                                                        );

                                                    const isSelected =
                                                        selectedHospitalId &&
                                                        String(selectedHospitalId) ===
                                                        String(hospitalId);

                                                    const alreadySelected =
                                                        Boolean(selectedHospitalId);

                                                    const selectionLocked = [
                                                        "IN_TRANSIT",
                                                        "COMPLETED",
                                                        "CANCELLED",
                                                        "EXPIRED",
                                                    ].includes(selectedRequest.status);

                                                    return (
                                                        <article
                                                            key={
                                                                hospitalId ||
                                                                `${hospital.name || "hospital"}-${index}`
                                                            }
                                                            className="rounded-xl border border-white/10 bg-slate-950/50 p-4 transition hover:border-sky-400/20"
                                                        >
                                                            <div className="flex flex-wrap items-start justify-between gap-3">
                                                                <div className="flex min-w-0 items-start gap-3">
                                                                    <div className="rounded-lg bg-sky-400/10 p-2">
                                                                        <Hospital
                                                                            size={19}
                                                                            className="text-sky-300"
                                                                        />
                                                                    </div>

                                                                    <div className="min-w-0">
                                                                        <h4 className="font-bold text-white">
                                                                            {hospital.name ||
                                                                                "Hospital"}
                                                                        </h4>

                                                                        {hospital.address && (
                                                                            <p className="mt-1 text-xs leading-relaxed text-slate-400">
                                                                                {hospital.address}
                                                                            </p>
                                                                        )}
                                                                    </div>
                                                                </div>

                                                                {hospital.distanceKm != null &&
                                                                    Number.isFinite(
                                                                        Number(hospital.distanceKm)
                                                                    ) && (
                                                                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-400/10 px-3 py-1.5 text-xs font-bold text-sky-200">
                                                                            <MapPin size={12} />
                                                                            {formatDistance(
                                                                                hospital.distanceKm,
                                                                                1
                                                                            )}
                                                                        </span>
                                                                    )}
                                                            </div>

                                                            {hospital.recommendationReason && (
                                                                <p className="mt-3 text-sm leading-relaxed text-slate-300">
                                                                    {hospital.recommendationReason}
                                                                </p>
                                                            )}

                                                            {hospital.contactNumber && (
                                                                <p className="mt-3 inline-flex items-center gap-2 text-xs text-slate-400">
                                                                    <Phone
                                                                        size={13}
                                                                        className="text-slate-500"
                                                                    />
                                                                    {hospital.contactNumber}
                                                                </p>
                                                            )}

                                                            <button
                                                                type="button"
                                                                disabled={
                                                                    !hospitalId ||
                                                                    selectionLocked ||
                                                                    alreadySelected ||
                                                                    hospitalLoading === hospitalId
                                                                }
                                                                onClick={() =>
                                                                    handleSelectHospital(
                                                                        hospitalId
                                                                    )
                                                                }
                                                                className={`mt-4 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${isSelected
                                                                        ? "border border-emerald-400/20 bg-emerald-400/10 text-emerald-300"
                                                                        : "border border-sky-400/20 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25"
                                                                    }`}
                                                            >
                                                                {hospitalLoading === hospitalId ? (
                                                                    <RefreshCw
                                                                        size={14}
                                                                        className="animate-spin"
                                                                    />
                                                                ) : isSelected ? (
                                                                    <CheckCircle2 size={14} />
                                                                ) : (
                                                                    <Hospital size={14} />
                                                                )}

                                                                {isSelected
                                                                    ? "Selected"
                                                                    : alreadySelected
                                                                        ? "Hospital already selected"
                                                                        : hospitalLoading === hospitalId
                                                                            ? "Selecting..."
                                                                            : "Select Hospital"}
                                                            </button>
                                                        </article>
                                                    );
                                                }
                                            )}
                                        </div>
                                    ) : (
                                        selectedRequest.hospitalRecommendationsStatus !== "PENDING" &&
                                        selectedRequest.hospitalRecommendationsStatus !== "FAILED" && (
                                            <div className="mt-4 rounded-xl border border-dashed border-slate-700 bg-slate-950/30 p-5 text-center">
                                                <Hospital
                                                    size={23}
                                                    className="mx-auto mb-2 text-slate-500"
                                                />

                                                <p className="text-sm text-slate-400">
                                                    No hospital recommendations
                                                    are available for this request yet.
                                                </p>
                                            </div>
                                        )
                                    )}

                                    <div className="mt-4 rounded-xl border border-sky-400/10 bg-black/20 p-3">
                                        <p className="text-xs leading-relaxed text-slate-400">
                                            Recommendations are advisory.
                                            Hospital availability, bed capacity
                                            and acceptance have not been verified.
                                            Do not delay ambulance dispatch or
                                            emergency treatment while considering
                                            these suggestions.
                                        </p>
                                    </div>
                                </div>

                                {/* ======================================
                                    AMBULANCE ASSIGNMENT
                                ====================================== */}

                                {hasAssignedDriver ? (
                                    <div className="rounded-2xl border border-emerald-400/20 bg-emerald-400/5 p-4">
                                        <div className="flex items-center gap-3">
                                            <div className="rounded-xl bg-emerald-400/10 p-2.5">
                                                <CheckCircle2
                                                    size={21}
                                                    className="text-emerald-300"
                                                />
                                            </div>

                                            <div>
                                                <p className="font-bold text-emerald-200">
                                                    Ambulance assigned
                                                </p>

                                                <p className="mt-1 text-xs text-slate-400">
                                                    Your emergency request has
                                                    been assigned to a driver.
                                                </p>
                                            </div>
                                        </div>

                                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-emerald-400/10 pt-3">
                                            <span className="text-xs text-slate-500">
                                                Driver assignment
                                            </span>

                                            <span className="text-xs font-bold text-emerald-300">
                                                {selectedRequest.status}
                                            </span>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="rounded-2xl border border-yellow-400/20 bg-yellow-400/5 p-4">
                                        <div className="flex items-center gap-3">
                                            <div className="rounded-xl bg-yellow-400/10 p-2.5">
                                                <Clock
                                                    size={21}
                                                    className="text-yellow-300"
                                                />
                                            </div>

                                            <div>
                                                <p className="font-bold text-yellow-200">
                                                    Awaiting ambulance assignment
                                                </p>

                                                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                                                    Your request is awaiting
                                                    driver assignment. Dispatch
                                                    status will update here.
                                                </p>
                                            </div>
                                        </div>

                                        {selectedRequest.status === "EXPIRED" && (
                                            <p className="mt-3 rounded-lg border border-red-400/15 bg-red-400/5 p-3 text-xs leading-relaxed text-red-200">
                                                Automatic dispatch attempts
                                                have ended. If this is a real
                                                emergency, contact local emergency
                                                services directly.
                                            </p>
                                        )}
                                    </div>
                                )}

                                {/* ======================================
                                    LIVE AMBULANCE ETA
                                ====================================== */}

                                {trackingActive && (
                                    <div className="rounded-2xl border border-emerald-400/20 bg-gradient-to-br from-emerald-500/10 to-cyan-500/5 p-5">
                                        <div className="flex flex-wrap items-center justify-between gap-3">
                                            <div className="flex items-center gap-3">
                                                <div className="rounded-xl bg-emerald-400/10 p-2.5">
                                                    <Clock
                                                        size={21}
                                                        className="text-emerald-300"
                                                    />
                                                </div>

                                                <div>
                                                    <p className="font-bold text-emerald-200">
                                                        Estimated Ambulance Arrival
                                                    </p>

                                                    <p className="mt-1 text-[11px] text-slate-500">
                                                        Driver location estimate
                                                    </p>
                                                </div>
                                            </div>

                                            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/15 bg-emerald-400/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                                                <span className="ll-status-dot ll-status-dot-green" />
                                                Tracking
                                            </span>
                                        </div>

                                        {etaData ? (
                                            <div className="mt-5 grid grid-cols-2 gap-3">
                                                <div className="rounded-xl border border-white/5 bg-black/20 p-4">
                                                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                                                        Estimated arrival
                                                    </p>

                                                    <p className="mt-2 text-3xl font-black text-white">
                                                        {Math.round(
                                                            etaData.estimatedArrivalMinutes
                                                        )}
                                                        <span className="ml-1 text-sm font-semibold text-emerald-300">
                                                            min
                                                        </span>
                                                    </p>
                                                </div>

                                                <div className="rounded-xl border border-white/5 bg-black/20 p-4">
                                                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                                                        Estimated distance
                                                    </p>

                                                    <p className="mt-2 text-3xl font-black text-white">
                                                        {Number(
                                                            etaData.distanceKm
                                                        ).toFixed(2)}
                                                        <span className="ml-1 text-sm font-semibold text-cyan-300">
                                                            km
                                                        </span>
                                                    </p>
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="mt-4 rounded-xl border border-white/5 bg-black/20 p-4">
                                                <div className="flex items-center gap-3">
                                                    <RefreshCw
                                                        size={17}
                                                        className="animate-spin text-emerald-300"
                                                    />

                                                    <p className="text-sm text-slate-300">
                                                        Waiting for the driver's
                                                        first ETA update...
                                                    </p>
                                                </div>
                                            </div>
                                        )}

                                        <p className="mt-4 text-xs leading-relaxed text-slate-500">
                                            GPS-based estimate only. Actual
                                            travel time may vary with road
                                            conditions, traffic and route changes.
                                        </p>

                                        {etaData?.calculatedAt && (
                                            <p className="mt-2 text-[11px] text-slate-600">
                                                Last updated:{" "}
                                                {new Date(
                                                    etaData.calculatedAt
                                                ).toLocaleTimeString()}
                                            </p>
                                        )}
                                    </div>
                                )}

                                {/* ======================================
                                    LIVE DRIVER LOCATION
                                ====================================== */}

                                {trackingActive && driverLocation && (
                                    <div className="rounded-2xl border border-cyan-400/20 bg-cyan-400/5 p-4">
                                        <div className="flex items-center gap-3">
                                            <div className="rounded-xl bg-cyan-400/10 p-2.5">
                                                <MapPinned
                                                    size={20}
                                                    className="text-cyan-300"
                                                />
                                            </div>

                                            <div>
                                                <p className="font-bold text-cyan-200">
                                                    Live Driver Location
                                                </p>

                                                <p className="mt-1 text-xs text-slate-500">
                                                    Latest coordinates received
                                                </p>
                                            </div>
                                        </div>

                                        <div className="mt-4 grid grid-cols-2 gap-3">
                                            <div className="rounded-xl border border-white/5 bg-black/20 p-3">
                                                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                                    Latitude
                                                </p>

                                                <p className="mt-1 break-all font-mono text-sm text-white">
                                                    {driverLocation.latitude.toFixed(5)}
                                                </p>
                                            </div>

                                            <div className="rounded-xl border border-white/5 bg-black/20 p-3">
                                                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                                    Longitude
                                                </p>

                                                <p className="mt-1 break-all font-mono text-sm text-white">
                                                    {driverLocation.longitude.toFixed(5)}
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {trackingActive && !driverLocation && (
                                    <div className="rounded-xl border border-cyan-400/15 bg-cyan-400/5 p-4">
                                        <div className="flex items-center gap-3">
                                            <RefreshCw
                                                size={17}
                                                className="animate-spin text-cyan-300"
                                            />

                                            <p className="text-sm text-cyan-200">
                                                Waiting for the driver's latest
                                                GPS location...
                                            </p>
                                        </div>
                                    </div>
                                )}

                                {/* ======================================
                                    CANCEL REQUEST
                                ====================================== */}

                                {canCancelSelectedRequest && (
                                    <button
                                        disabled={cancelling}
                                        onClick={handleCancel}
                                        className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-400/20 bg-red-500/10 p-3.5 text-sm font-bold text-red-300 transition hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        {cancelling ? (
                                            <RefreshCw
                                                size={17}
                                                className="animate-spin"
                                            />
                                        ) : (
                                            <XCircle size={18} />
                                        )}

                                        {cancelling
                                            ? "Cancelling Request..."
                                            : "Cancel Emergency Request"}
                                    </button>
                                )}
                            </div>
                        )}
                    </section>
                </div>

                {/* ======================================
                    SAFETY INFORMATION
                ====================================== */}

                <section className="rounded-2xl border border-white/10 bg-slate-950/40 p-5">
                    <div className="flex items-start gap-3">
                        <div className="rounded-xl bg-cyan-400/10 p-2.5">
                            <ShieldCheck
                                size={21}
                                className="text-cyan-300"
                            />
                        </div>

                        <div>
                            <h3 className="font-bold text-slate-200">
                                Important emergency information
                            </h3>

                            <p className="mt-2 text-xs leading-relaxed text-slate-400">
                                LifeLine provides emergency request and
                                dispatch coordination features. AI-generated
                                assessments and hospital recommendations are
                                advisory only and are not medical diagnoses.
                                Hospital availability is not guaranteed.
                                Do not delay emergency treatment while using
                                this application. Contact local emergency
                                services directly when immediate assistance
                                is needed.
                            </p>
                        </div>
                    </div>
                </section>
            </main>

            {/* ======================================
                MAP MODAL
            ====================================== */}

            {showMap && (
                <div
                    className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-5"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) {
                            setShowMap(false);
                        }
                    }}
                >
                    <div
                        ref={modalRef}
                        className="w-full max-w-3xl overflow-hidden rounded-2xl border border-white/10 bg-slate-950 shadow-2xl"
                    >
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
                            <div className="flex items-center gap-3">
                                <div className="rounded-xl bg-cyan-400/10 p-2.5">
                                    <MapPinned
                                        size={21}
                                        className="text-cyan-300"
                                    />
                                </div>

                                <div>
                                    <h3 className="font-bold text-white">
                                        Select Emergency Location
                                    </h3>

                                    <p className="mt-1 text-xs text-slate-500">
                                        Choose the pickup point on the map.
                                    </p>
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={() => setShowMap(false)}
                                className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-400 transition hover:bg-white/10 hover:text-white"
                                aria-label="Close map"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div className="p-3 sm:p-5">
                            <div className="overflow-hidden rounded-xl border border-white/10 bg-white">
                                <LocationPicker
                                    tracking={false}
                                    eta={null}
                                    onSelect={(latitude, longitude) => {
                                        setForm((previous) => ({
                                            ...previous,
                                            latitude,
                                            longitude,
                                        }));
                                    }}
                                />
                            </div>

                            {form.latitude !== null &&
                                form.longitude !== null && (
                                    <div className="mt-3 rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-3">
                                        <p className="text-xs font-bold text-emerald-300">
                                            Selected coordinates
                                        </p>

                                        <p className="mt-1 break-all font-mono text-xs text-slate-300">
                                            {form.latitude.toFixed(5)},{" "}
                                            {form.longitude.toFixed(5)}
                                        </p>
                                    </div>
                                )}

                            <div className="mt-4 flex flex-wrap justify-end gap-3">
                                <button
                                    type="button"
                                    onClick={() => setShowMap(false)}
                                    className="rounded-xl border border-white/10 bg-white/5 px-5 py-3 text-sm font-semibold text-slate-300 transition hover:bg-white/10"
                                >
                                    Close
                                </button>

                                <button
                                    type="button"
                                    disabled={
                                        form.latitude === null ||
                                        form.longitude === null
                                    }
                                    onClick={() => setShowMap(false)}
                                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-white transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                    <CheckCircle2 size={17} />
                                    Confirm Location
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ======================================
                FOOTER
            ====================================== */}

            <footer className="mt-10 border-t border-white/10 bg-slate-950/40 px-4 py-6 backdrop-blur-xl">
                <div className="mx-auto flex max-w-[1500px] flex-col items-center justify-between gap-3 text-center sm:flex-row sm:text-left">
                    <div>
                        <p className="text-sm font-bold tracking-wide text-slate-300">
                            LifeLine AI Ambulance Dispatch System
                        </p>

                        <p className="mt-1 text-xs text-slate-500">
                            Patient Emergency Response Portal
                        </p>
                    </div>

                    <p className="text-[11px] tracking-wider text-slate-600">
                        EMERGENCY RESPONSE NETWORK
                    </p>
                </div>
            </footer>
        </div>
    );
};

export default UserDashboard;

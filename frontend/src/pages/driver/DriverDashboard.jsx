
import { useCallback, useEffect, useRef, useState } from "react";

import API from "../../api/axios";
import socket, { connectSocket } from "../../api/socket";

import {
    Ambulance,
    MapPinned,
    CheckCircle2,
    Navigation,
    Activity,
    Clock,
    AlertTriangle,
    Check,
    X,
    Power,
    RefreshCw,
    FileText,
    ShieldCheck,
    Upload,
    Clock3,
    Truck,
    UserRound,
    MapPin,
    Radio,
    Wifi,
    WifiOff,
    ChevronRight,
    ClipboardCheck,
    CircleDot,
    CalendarClock,
    Gauge,
    ShieldAlert,
} from "lucide-react";

// ==========================================
// CONSTANTS
// ==========================================

const ACTIVE_STATUSES = [
    "OFFERED",
    "DISPATCHED",
    "ARRIVED",
    "IN_TRANSIT",
];

const REQUIRED_DOCUMENTS = [
    {
        type: "DRIVING_LICENSE",
        label: "Driving Licence",
        expiryRequired: true,
    },
    {
        type: "IDENTITY_PROOF",
        label: "Government Identity Proof",
        expiryRequired: false,
    },
    {
        type: "VEHICLE_REGISTRATION",
        label: "Vehicle Registration Certificate",
        expiryRequired: false,
    },
    {
        type: "INSURANCE",
        label: "Vehicle Insurance",
        expiryRequired: true,
    },
];

const getErrorMessage = (error) =>
    error?.response?.data?.message ||
    error?.response?.data?.error ||
    error?.message ||
    "Something went wrong. Please try again.";

const getResponseData = (response) =>
    response?.data?.data ?? response?.data ?? {};

const formatDate = (date) => {
    if (!date) return "Not available";

    const parsed = new Date(date);

    if (Number.isNaN(parsed.getTime())) {
        return "Not available";
    }

    return parsed.toLocaleString();
};

const getStatusColor = (status) => {
    const colors = {
        DISPATCHED:
            "border-blue-400/20 bg-blue-400/10 text-blue-300",
        ARRIVED:
            "border-yellow-400/20 bg-yellow-400/10 text-yellow-300",
        IN_TRANSIT:
            "border-cyan-400/20 bg-cyan-400/10 text-cyan-300",
        COMPLETED:
            "border-emerald-400/20 bg-emerald-400/10 text-emerald-300",
        OFFERED:
            "border-orange-400/20 bg-orange-400/10 text-orange-300",
    };

    return (
        colors[status] ||
        "border-slate-400/20 bg-slate-400/10 text-slate-300"
    );
};

// ==========================================
// REUSABLE COMPONENTS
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
                    <p className="mt-1 text-sm text-slate-400">
                        {description}
                    </p>
                )}
            </div>
        </div>

        {action}
    </div>
);

const EmptyState = ({
    icon: Icon = Clock3,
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
    index = 0,
}) => {
    const accents = {
        cyan: {
            icon: "text-cyan-300",
            background: "bg-cyan-400/10",
            glow: "group-hover:shadow-cyan-500/10",
        },
        blue: {
            icon: "text-blue-300",
            background: "bg-blue-400/10",
            glow: "group-hover:shadow-blue-500/10",
        },
        green: {
            icon: "text-emerald-300",
            background: "bg-emerald-400/10",
            glow: "group-hover:shadow-emerald-500/10",
        },
        violet: {
            icon: "text-violet-300",
            background: "bg-violet-400/10",
            glow: "group-hover:shadow-violet-500/10",
        },
    };

    const style = accents[accent] || accents.cyan;

    return (
        <div
            className={`ll-glass ll-glass-hover ll-metric group relative overflow-hidden p-5 shadow-xl transition-all ${style.glow}`}
            style={{ animationDelay: `${index * 70}ms` }}
        >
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

const StatusBadge = ({ status }) => (
    <span
        className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold tracking-wide ${getStatusColor(status)}`}
    >
        <span className="h-1.5 w-1.5 rounded-full bg-current" />
        {(status || "UNKNOWN").replaceAll("_", " ")}
    </span>
);

// ==========================================
// DRIVER DASHBOARD
// ==========================================

const DriverDashboard = () => {
    const [requests, setRequests] = useState([]);
    const [offers, setOffers] = useState([]);
    const [driver, setDriver] = useState(null);

    const [tracking, setTracking] = useState(false);
    const [loading, setLoading] = useState(true);
    const [availabilityLoading, setAvailabilityLoading] =
        useState(false);
    const [actionLoading, setActionLoading] = useState("");
    const [documentLoading, setDocumentLoading] = useState(false);

    const lastGpsSentAtRef = useRef(0);
    const gpsUpdateInFlightRef = useRef(false);

    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const [documentForm, setDocumentForm] = useState({
        DRIVING_LICENSE: {
            documentUrl: "",
            expiryDate: "",
        },
        IDENTITY_PROOF: {
            documentUrl: "",
            expiryDate: "",
        },
        VEHICLE_REGISTRATION: {
            documentUrl: "",
            expiryDate: "",
        },
        INSURANCE: {
            documentUrl: "",
            expiryDate: "",
        },
    });

    // ==========================================
    // FETCH DRIVER PROFILE
    // ==========================================

    const fetchDriverProfile = useCallback(async () => {
        const response = await API.get("/drivers/me");
        const profile = getResponseData(response);

        setDriver(profile);

        return profile;
    }, []);

    // ==========================================
    // FETCH ASSIGNED REQUESTS
    // ==========================================

    const fetchAssignedRequests = useCallback(async () => {
        try {
            const response = await API.get("/drivers/me/requests");
            const data = getResponseData(response);

            setRequests(
                Array.isArray(data)
                    ? data
                    : data.requests || []
            );
        } catch (err) {
            console.error(
                "Assigned requests error:",
                err.response?.data || err.message
            );
        }
    }, []);

    // ==========================================
    // FETCH PENDING OFFER
    // ==========================================

    const fetchPendingOffer = useCallback(async () => {
        try {
            const response = await API.get("/drivers/me/offers");
            const pendingOffer = getResponseData(response);

            setOffers(
                pendingOffer && pendingOffer._id
                    ? [pendingOffer]
                    : []
            );

            return pendingOffer?._id ? pendingOffer : null;
        } catch (err) {
            console.error(
                "Pending offer fetch error:",
                err.response?.data || err.message
            );

            setOffers([]);
            return null;
        }
    }, []);

    // ==========================================
    // REFRESH DASHBOARD
    // ==========================================

    const refreshDashboard = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            const profile = await fetchDriverProfile();

            if (profile?.approvalStatus === "APPROVED") {
                await Promise.all([
                    fetchAssignedRequests(),
                    fetchPendingOffer(),
                ]);
            } else {
                setRequests([]);
                setOffers([]);
            }
        } catch (err) {
            console.error("Dashboard error:", err);
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }, [
        fetchDriverProfile,
        fetchAssignedRequests,
        fetchPendingOffer,
    ]);

    // ==========================================
    // INITIAL LOAD
    // ==========================================

    useEffect(() => {
        refreshDashboard();
    }, [refreshDashboard]);

    // ==========================================
    // AUTO CLEAR NOTIFICATIONS
    // ==========================================

    useEffect(() => {
        if (!success) return;

        const timer = setTimeout(() => {
            setSuccess("");
        }, 6000);

        return () => clearTimeout(timer);
    }, [success]);

    // ==========================================
    // SOCKET.IO REAL-TIME EVENTS
    // ==========================================

    useEffect(() => {
        connectSocket();

        const handleNewRequest = (payload) => {
            if (!payload) return;

            const request =
                payload.request ||
                payload.emergencyRequest ||
                payload;

            const requestId =
                request._id ||
                request.requestId ||
                payload.requestId;

            if (!requestId) {
                fetchAssignedRequests();
                fetchPendingOffer();
                return;
            }

            const normalizedOffer = {
                ...request,
                _id: String(requestId),
                status: request.status || "OFFERED",
            };

            setOffers((current) => {
                const exists = current.some(
                    (offer) =>
                        String(offer._id) === String(requestId)
                );

                return exists
                    ? current.map((offer) =>
                        String(offer._id) === String(requestId)
                            ? { ...offer, ...normalizedOffer }
                            : offer
                    )
                    : [normalizedOffer, ...current];
            });

            fetchPendingOffer();
        };

        const handleOfferExpired = (payload) => {
            if (!payload) return;

            const expiredRequestId =
                payload.requestId || payload._id;

            if (!expiredRequestId) {
                fetchPendingOffer();
                return;
            }

            setOffers((current) =>
                current.filter(
                    (offer) =>
                        String(offer._id) !==
                        String(expiredRequestId)
                )
            );
        };

        const handleStatusUpdate = () => {
            fetchAssignedRequests();
            fetchPendingOffer();
            fetchDriverProfile();
        };

        const handleAvailabilityUpdate = () => {
            fetchDriverProfile();
        };

        const handleVerificationUpdate = () => {
            refreshDashboard();
        };

        socket.on("new_request", handleNewRequest);
        socket.on("offer_expired", handleOfferExpired);
        socket.on("status_update", handleStatusUpdate);

        socket.on(
            "driver_availability_update",
            handleAvailabilityUpdate
        );

        socket.on(
            "driver_verification_updated",
            handleVerificationUpdate
        );

        return () => {
            socket.off("new_request", handleNewRequest);
            socket.off("offer_expired", handleOfferExpired);
            socket.off("status_update", handleStatusUpdate);

            socket.off(
                "driver_availability_update",
                handleAvailabilityUpdate
            );

            socket.off(
                "driver_verification_updated",
                handleVerificationUpdate
            );
        };
    }, [
        fetchAssignedRequests,
        fetchPendingOffer,
        fetchDriverProfile,
        refreshDashboard,
    ]);

    // ==========================================
    // DOCUMENT FORM HANDLING
    // ==========================================

    const handleDocumentChange = (type, field, value) => {
        setDocumentForm((current) => ({
            ...current,
            [type]: {
                ...current[type],
                [field]: value,
            },
        }));
    };

    // ==========================================
    // SUBMIT VERIFICATION DOCUMENTS
    // ==========================================

    const submitDocuments = async (event) => {
        event.preventDefault();

        setDocumentLoading(true);
        setError("");
        setSuccess("");

        try {
            const documents = REQUIRED_DOCUMENTS.map((item) => {
                const formData = documentForm[item.type];

                return {
                    documentType: item.type,
                    documentUrl: formData.documentUrl.trim(),

                    ...(formData.expiryDate
                        ? {
                            expiryDate: formData.expiryDate,
                        }
                        : {}),
                };
            });

            const incomplete = documents.filter(
                (document) => !document.documentUrl
            );

            if (incomplete.length > 0) {
                throw new Error(
                    "Please provide references for all four required documents."
                );
            }

            for (const item of REQUIRED_DOCUMENTS) {
                const expiryDate =
                    documentForm[item.type].expiryDate;

                if (item.expiryRequired && !expiryDate) {
                    throw new Error(
                        `Please provide the expiry date for ${item.label}.`
                    );
                }

                const todayStart = new Date();
                todayStart.setHours(0, 0, 0, 0);

                if (
                    expiryDate &&
                    new Date(`${expiryDate}T00:00:00`).getTime() <
                    todayStart.getTime()
                ) {
                    throw new Error(
                        `${item.label} has an expired date.`
                    );
                }
            }

            await API.post("/drivers/me/documents", {
                documents,
            });

            setSuccess(
                "Documents submitted successfully. Your application is awaiting admin review."
            );

            await refreshDashboard();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setDocumentLoading(false);
        }
    };

    // ==========================================
    // ACCEPT DRIVER OFFER
    // ==========================================

    const acceptOffer = async (requestId) => {
        setActionLoading(requestId);
        setError("");
        setSuccess("");

        try {
            await API.patch(`/requests/${requestId}/accept`);

            setOffers((current) =>
                current.filter(
                    (offer) => offer._id !== requestId
                )
            );

            await refreshDashboard();

            setSuccess(
                "Emergency request accepted successfully."
            );
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setActionLoading("");
        }
    };

    // ==========================================
    // REJECT DRIVER OFFER
    // ==========================================

    const rejectOffer = async (requestId) => {
        setActionLoading(requestId);
        setError("");
        setSuccess("");

        try {
            await API.patch(`/requests/${requestId}/reject`);

            setOffers((current) =>
                current.filter(
                    (offer) => offer._id !== requestId
                )
            );

            await refreshDashboard();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setActionLoading("");
        }
    };

    // ==========================================
    // UPDATE REQUEST STATUS
    // ==========================================

    const updateStatus = async (requestId, status) => {
        setActionLoading(requestId);
        setError("");
        setSuccess("");

        try {
            await API.patch(
                `/requests/${requestId}/status`,
                { status }
            );

            await refreshDashboard();

            setSuccess(
                `Request status updated to ${status.replaceAll("_", " ")}.`
            );
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setActionLoading("");
        }
    };

    // ==========================================
    // GET A FRESH GPS POSITION
    // ==========================================

    const getCurrentGPSPosition = () =>
        new Promise((resolve, reject) => {
            if (!navigator.geolocation) {
                reject(
                    new Error(
                        "Your browser does not support GPS location."
                    )
                );
                return;
            }

            navigator.geolocation.getCurrentPosition(
                (position) => {
                    resolve({
                        latitude: position.coords.latitude,
                        longitude: position.coords.longitude,
                    });
                },
                (gpsError) => {
                    reject(
                        new Error(
                            gpsError.code === gpsError.PERMISSION_DENIED
                                ? "Please allow location access to go online."
                                : "Unable to get your current GPS location. Please try again."
                        )
                    );
                },
                {
                    enableHighAccuracy: true,
                    maximumAge: 0,
                    timeout: 15000,
                }
            );
        });

    // ==========================================
    // DRIVER ONLINE / OFFLINE
    // ==========================================

    const toggleAvailability = async () => {
        setAvailabilityLoading(true);
        setError("");
        setSuccess("");

        try {
            if (driver?.availabilityStatus !== "ONLINE") {
                const position = await getCurrentGPSPosition();

                await API.patch(
                    "/drivers/me/location",
                    position
                );
            }

            const response = await API.patch(
                "/drivers/me/availability"
            );

            const updatedDriver = getResponseData(response);

            setDriver((current) => ({
                ...current,
                ...updatedDriver,
            }));

            setSuccess(
                response.data?.message ||
                "Availability updated successfully."
            );
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setAvailabilityLoading(false);
        }
    };

    // ==========================================
    // REAL GPS TRACKING
    // ==========================================

    useEffect(() => {
        const approved =
            driver?.approvalStatus === "APPROVED";

        const online =
            driver?.availabilityStatus === "ONLINE";

        if (!approved || !online) {
            setTracking(false);
            return;
        }

        if (!navigator.geolocation) {
            setTracking(false);
            setError(
                "Your browser does not support GPS tracking."
            );
            return;
        }

        let active = true;

        const watchId = navigator.geolocation.watchPosition(
            async (position) => {
                if (!active || gpsUpdateInFlightRef.current) return;

                if (
                    Date.now() - lastGpsSentAtRef.current < 5000
                ) {
                    return;
                }

                const latitude = position.coords.latitude;
                const longitude = position.coords.longitude;

                gpsUpdateInFlightRef.current = true;

                try {
                    await API.patch("/drivers/me/location", {
                        latitude,
                        longitude,
                    });

                    lastGpsSentAtRef.current = Date.now();

                    if (active) {
                        setTracking(true);
                    }
                } catch (err) {
                    console.error(
                        "GPS update error:",
                        err.response?.data || err.message
                    );

                    if (active) {
                        setTracking(false);
                    }
                } finally {
                    gpsUpdateInFlightRef.current = false;
                }
            },
            (gpsError) => {
                console.error("GPS error:", gpsError);

                if (active) {
                    setTracking(false);

                    setError(
                        "GPS permission denied or location unavailable."
                    );
                }
            },
            {
                enableHighAccuracy: true,
                maximumAge: 5000,
                timeout: 15000,
            }
        );

        return () => {
            active = false;
            navigator.geolocation.clearWatch(watchId);
        };
    }, [
        driver?.approvalStatus,
        driver?.availabilityStatus,
    ]);

    // ==========================================
    // COUNTS AND DRIVER STATUS
    // ==========================================

    const activeCount = requests.filter((request) =>
        ACTIVE_STATUSES.includes(request.status)
    ).length;

    const completedCount = requests.filter(
        (request) => request.status === "COMPLETED"
    ).length;

    const isApproved =
        driver?.approvalStatus === "APPROVED";

    const isOnline =
        driver?.availabilityStatus === "ONLINE";

    const approvalStatus =
        driver?.approvalStatus || "PENDING";

    const submittedDocuments = driver?.documents || [];

    const getDocument = (type) =>
        submittedDocuments.find(
            (document) => document.documentType === type
        );

    // The backend hides documentUrl on the driver's own profile.
    // Check whether the document record exists, not whether its URL is visible.

    const allDocumentsVerified = REQUIRED_DOCUMENTS.every((item) => {
        const document = getDocument(item.type);

        return (
            document &&
            document.verified === true &&
            (
                !document.expiryDate ||
                new Date(document.expiryDate).getTime() >= Date.now()
            )
        );
    });

    // ==========================================
    // REQUEST STATUS BUTTONS
    // ==========================================

    const renderStatusButtons = (request) => {
        const status = request.status;
        const busy = actionLoading === request._id;

        return (
            <div className="mt-5 flex flex-wrap gap-3 border-t border-white/5 pt-4">

                {status === "DISPATCHED" && (
                    <button
                        disabled={busy}
                        onClick={() =>
                            updateStatus(request._id, "ARRIVED")
                        }
                        className="ll-button"
                    >
                        {busy ? (
                            <RefreshCw size={16} className="animate-spin" />
                        ) : (
                            <MapPin size={16} />
                        )}
                        Mark Arrived
                    </button>
                )}

                {status === "ARRIVED" && (
                    <button
                        disabled={busy}
                        onClick={() =>
                            updateStatus(request._id, "IN_TRANSIT")
                        }
                        className="ll-button"
                    >
                        {busy ? (
                            <RefreshCw size={16} className="animate-spin" />
                        ) : (
                            <Navigation size={16} />
                        )}
                        Start Transport
                    </button>
                )}

                {status === "IN_TRANSIT" && (
                    <button
                        disabled={busy}
                        onClick={() =>
                            updateStatus(request._id, "COMPLETED")
                        }
                        className="inline-flex items-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/15 px-4 py-3 text-sm font-bold text-emerald-300 transition hover:-translate-y-0.5 hover:bg-emerald-500/25 disabled:opacity-50"
                    >
                        {busy ? (
                            <RefreshCw size={16} className="animate-spin" />
                        ) : (
                            <CheckCircle2 size={16} />
                        )}
                        Complete Trip
                    </button>
                )}

                {busy && (
                    <span className="self-center text-xs text-slate-400">
                        Updating request...
                    </span>
                )}
            </div>
        );
    };

    // ==========================================
    // LOADING STATE
    // ==========================================

    if (loading) {
        return (
            <div className="ll-app-shell flex min-h-screen items-center justify-center px-5 text-white">
                <div className="ll-grid-background pointer-events-none fixed inset-0 -z-10" />

                <div className="ll-glass w-full max-w-md p-10 text-center">
                    <div className="relative mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-3xl border border-cyan-400/20 bg-cyan-400/10">
                        <Ambulance
                            size={38}
                            className="text-cyan-300"
                        />
                        <span className="absolute inset-0 animate-ping rounded-3xl border border-cyan-400/20" />
                    </div>

                    <p className="ll-eyebrow">
                        LifeLine Response Network
                    </p>

                    <h2 className="mt-3 text-xl font-bold text-white">
                        Preparing your dashboard
                    </h2>

                    <p className="mt-2 text-sm text-slate-400">
                        Loading driver profile and dispatch information...
                    </p>

                    <div className="mx-auto mt-7 h-1.5 max-w-[180px] overflow-hidden rounded-full bg-slate-800">
                        <div className="ll-live-line h-full w-2/3 rounded-full bg-gradient-to-r from-cyan-500 to-blue-500" />
                    </div>
                </div>
            </div>
        );
    }

    // ==========================================
    // MAIN DASHBOARD
    // ==========================================

    return (
        <div className="ll-app-shell ll-page-enter min-h-screen text-white">

            <div className="ll-grid-background pointer-events-none fixed inset-0 -z-10" />

            {/* ======================================
                TOP NAVIGATION
            ====================================== */}

            <header className="sticky top-0 z-40 border-b border-white/10 bg-slate-950/75 shadow-2xl backdrop-blur-2xl">
                <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 py-4 md:px-6 lg:px-8">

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
                                    Driver
                                </span>
                            </h1>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">

                        {/* CONNECTION STATUS */}

                        <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm shadow-inner backdrop-blur-xl">
                            <span
                                className={`ll-status-dot ${
                                    isOnline
                                        ? "ll-status-dot-green"
                                        : "ll-status-dot-red"
                                }`}
                            />

                            <span className="font-semibold text-slate-200">
                                {isOnline ? "Online" : "Offline"}
                            </span>
                        </div>

                        {/* REFRESH */}

                        <button
                            onClick={refreshDashboard}
                            disabled={loading}
                            className="rounded-xl border border-white/10 bg-white/5 p-3 text-slate-300 transition hover:border-cyan-400/30 hover:bg-cyan-400/10 hover:text-cyan-300 disabled:opacity-50"
                            title="Refresh dashboard"
                        >
                            <RefreshCw
                                size={18}
                                className={loading ? "animate-spin" : ""}
                            />
                        </button>

                        {/* AVAILABILITY */}

                        {isApproved && (
                            <button
                                onClick={toggleAvailability}
                                disabled={availabilityLoading}
                                className={`inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-bold transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50 ${
                                    isOnline
                                        ? "border border-red-400/20 bg-red-500/15 text-red-300 hover:bg-red-500/25"
                                        : "border border-emerald-400/20 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                                }`}
                            >
                                {availabilityLoading ? (
                                    <RefreshCw
                                        size={17}
                                        className="animate-spin"
                                    />
                                ) : (
                                    <Power size={17} />
                                )}

                                {isOnline ? "Go Offline" : "Go Online"}
                            </button>
                        )}
                    </div>
                </div>
            </header>

            {/* ======================================
                MAIN CONTENT
            ====================================== */}

            <main className="mx-auto max-w-[1440px] space-y-7 px-4 py-8 md:px-6 lg:px-8">

                {/* WELCOME SECTION */}

                <section className="relative overflow-hidden rounded-3xl border border-cyan-400/15 bg-gradient-to-br from-cyan-950/50 via-slate-900/80 to-indigo-950/40 p-6 shadow-2xl shadow-black/20 md:p-8">
                    <div className="absolute -right-20 -top-24 h-72 w-72 rounded-full bg-cyan-400/10 blur-3xl" />
                    <div className="absolute -bottom-24 left-1/3 h-60 w-60 rounded-full bg-blue-500/10 blur-3xl" />

                    <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center">

                        <div className="max-w-2xl">
                            <p className="ll-eyebrow">
                                Driver Operations Center
                            </p>

                            <h2 className="mt-3 text-3xl font-black tracking-tight text-white sm:text-4xl">
                                Welcome back,
                                <span className="ll-gradient-text block">
                                    {driver?.user?.name ||
                                        driver?.name ||
                                        "Driver"}
                                </span>
                            </h2>

                            <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
                                Manage emergency assignments, monitor your
                                availability and keep your ambulance ready
                                for the next response.
                            </p>

                            <div className="mt-5 flex flex-wrap gap-3">
                                <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/20 px-3 py-2 text-xs font-semibold text-slate-300">
                                    <Truck size={15} className="text-cyan-300" />
                                    {driver?.vehicleNumber || "Vehicle not assigned"}
                                </span>

                                <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/20 px-3 py-2 text-xs font-semibold text-slate-300">
                                    <ShieldCheck size={15} className="text-emerald-300" />
                                    {approvalStatus}
                                </span>
                            </div>
                        </div>

                        <div className="relative flex min-w-[180px] flex-col items-center justify-center rounded-2xl border border-white/10 bg-black/20 p-6 text-center backdrop-blur-xl">
                            <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-cyan-400/20 bg-cyan-400/10">
                                <Radio
                                    size={30}
                                    className="text-cyan-300"
                                />

                                {isOnline && (
                                    <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-emerald-400 shadow-lg shadow-emerald-400/50" />
                                )}
                            </div>

                            <p className="mt-4 text-xs font-bold uppercase tracking-[0.18em] text-slate-400">
                                Current Status
                            </p>

                            <p className={`mt-2 text-xl font-black ${
                                isOnline ? "text-emerald-300" : "text-slate-300"
                            }`}>
                                {isOnline ? "AVAILABLE" : "OFFLINE"}
                            </p>

                            <p className="mt-1 text-xs text-slate-500">
                                {tracking
                                    ? "GPS tracking active"
                                    : "GPS tracking inactive"}
                            </p>
                        </div>
                    </div>
                </section>

                {/* ======================================
                    ERROR AND SUCCESS MESSAGES
                ====================================== */}

                {error && (
                    <div
                        role="alert"
                        className="flex items-start gap-3 rounded-2xl border border-red-400/25 bg-red-500/10 p-4 text-red-200 shadow-lg shadow-red-950/10"
                    >
                        <AlertTriangle
                            size={20}
                            className="mt-0.5 shrink-0 text-red-400"
                        />

                        <p className="flex-1 text-sm leading-relaxed">
                            {error}
                        </p>

                        <button
                            onClick={() => setError("")}
                            className="rounded-lg p-1 transition hover:bg-red-400/10"
                            aria-label="Dismiss error"
                        >
                            <X size={18} />
                        </button>
                    </div>
                )}

                {success && (
                    <div
                        role="status"
                        className="flex items-start gap-3 rounded-2xl border border-emerald-400/25 bg-emerald-500/10 p-4 text-emerald-200 shadow-lg shadow-emerald-950/10"
                    >
                        <CheckCircle2
                            size={20}
                            className="mt-0.5 shrink-0 text-emerald-400"
                        />

                        <p className="flex-1 text-sm leading-relaxed">
                            {success}
                        </p>

                        <button
                            onClick={() => setSuccess("")}
                            className="rounded-lg p-1 transition hover:bg-emerald-400/10"
                            aria-label="Dismiss success message"
                        >
                            <X size={18} />
                        </button>
                    </div>
                )}

                {/* ======================================
                    DRIVER APPROVAL STATUS
                ====================================== */}

                {!isApproved && (
                    <section className="ll-glass overflow-hidden border-yellow-400/20">
                        <div className="border-l-4 border-yellow-400 p-5 md:p-6">
                            <div className="flex items-start gap-4">
                                <div className="rounded-xl bg-yellow-400/10 p-3">
                                    <ShieldAlert
                                        size={27}
                                        className="text-yellow-300"
                                    />
                                </div>

                                <div className="flex-1">
                                    <p className="text-xs font-bold uppercase tracking-[0.18em] text-yellow-300">
                                        Account verification
                                    </p>

                                    <h2 className="mt-1 text-xl font-bold text-white">
                                        Driver approval required
                                    </h2>

                                    <p className="mt-2 text-sm leading-relaxed text-slate-300">
                                        Your account status is{" "}
                                        <span className="font-bold text-yellow-300">
                                            {approvalStatus}
                                        </span>.
                                        You must be approved before accepting
                                        emergency requests or going online.
                                    </p>

                                    {driver?.verificationNotes && (
                                        <div className="mt-4 rounded-xl border border-yellow-400/15 bg-yellow-400/5 p-3">
                                            <p className="text-xs font-bold text-yellow-200">
                                                Admin notes
                                            </p>

                                            <p className="mt-1 text-sm text-slate-300">
                                                {driver.verificationNotes}
                                            </p>
                                        </div>
                                    )}

                                    <p className="mt-4 text-xs text-slate-500">
                                        You can submit or update your verification
                                        documents below.
                                    </p>
                                </div>
                            </div>
                        </div>
                    </section>
                )}

                {/* ======================================
                    DASHBOARD METRICS
                ====================================== */}

                <section>
                    <div className="mb-4 flex items-center justify-between">
                        <div>
                            <p className="ll-eyebrow">
                                Live overview
                            </p>

                            <h2 className="mt-1 text-xl font-bold text-white">
                                Operations at a glance
                            </h2>
                        </div>

                        <span className="hidden items-center gap-2 text-xs text-slate-500 sm:flex">
                            <span className="ll-status-dot ll-status-dot-green" />
                            Dashboard overview
                        </span>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        <MetricCard
                            title="Driver"
                            value={
                                driver?.user?.name ||
                                driver?.name ||
                                "Driver"
                            }
                            description={
                                driver?.vehicleNumber ||
                                "Vehicle not assigned"
                            }
                            icon={UserRound}
                            accent="blue"
                            index={0}
                        />

                        <MetricCard
                            title="Active Requests"
                            value={activeCount}
                            description="Current active assignments"
                            icon={Activity}
                            accent="cyan"
                            index={1}
                        />

                        <MetricCard
                            title="Completed Trips"
                            value={completedCount}
                            description="Completed assignments"
                            icon={CheckCircle2}
                            accent="green"
                            index={2}
                        />

                        <MetricCard
                            title="GPS Tracking"
                            value={tracking ? "Active" : "Inactive"}
                            description={
                                tracking
                                    ? "Location updates enabled"
                                    : "Waiting for GPS"
                            }
                            icon={MapPinned}
                            accent="violet"
                            index={3}
                        />
                    </div>
                </section>

                {/* ======================================
                    INCOMING EMERGENCY OFFERS
                ====================================== */}

                {isApproved && (
                    <section className="ll-glass relative overflow-hidden p-5 md:p-7">

                        <div className="absolute -right-16 -top-20 h-52 w-52 rounded-full bg-blue-500/5 blur-3xl" />

                        <div className="relative">
                            <SectionHeading
                                eyebrow="Dispatch center"
                                title="Incoming Emergency Requests"
                                description="Review new dispatch offers and respond to incoming emergencies."
                                icon={Radio}
                                action={
                                    <span className="inline-flex items-center gap-2 rounded-full border border-blue-400/20 bg-blue-400/10 px-3 py-2 text-xs font-bold text-blue-300">
                                        <span className="ll-status-dot ll-status-dot-cyan" />
                                        {offers.length} New Offers
                                    </span>
                                }
                            />

                            {offers.length === 0 ? (
                                <EmptyState
                                    icon={Radio}
                                    title="No new emergency offers"
                                    description="You are all caught up. New dispatch offers will appear here automatically."
                                />
                            ) : (
                                <div className="grid gap-5 lg:grid-cols-2">
                                    {offers.map((offer) => (
                                        <article
                                            key={offer._id}
                                            className="ll-glass-hover relative overflow-hidden rounded-2xl border border-cyan-400/20 bg-slate-950/65 p-5 shadow-xl shadow-cyan-950/20"
                                        >
                                            <div className="absolute left-0 top-0 h-full w-1 bg-gradient-to-b from-red-400 via-orange-400 to-transparent" />

                                            <div className="flex flex-wrap items-start justify-between gap-3">
                                                <div className="flex items-start gap-3">
                                                    <div className="rounded-xl border border-red-400/20 bg-red-400/10 p-3">
                                                        <Ambulance
                                                            size={23}
                                                            className="text-red-300"
                                                        />
                                                    </div>

                                                    <div>
                                                        <p className="ll-eyebrow text-red-300">
                                                            New dispatch offer
                                                        </p>

                                                        <h3 className="mt-1 text-lg font-bold text-white">
                                                            {offer.emergencyType ||
                                                                "Emergency Request"}
                                                        </h3>

                                                        <p className="mt-1 text-xs text-slate-500">
                                                            Request ID:{" "}
                                                            {String(offer._id).slice(-8)}
                                                        </p>
                                                    </div>
                                                </div>

                                                <StatusBadge
                                                    status={offer.status || "OFFERED"}
                                                />
                                            </div>

                                            <div className="mt-5 space-y-4">
                                                <div className="flex items-start gap-3">
                                                    <FileText
                                                        size={17}
                                                        className="mt-0.5 shrink-0 text-slate-500"
                                                    />

                                                    <div>
                                                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                                                            Description
                                                        </p>

                                                        <p className="mt-1 text-sm leading-relaxed text-slate-200">
                                                            {offer.descriptionText ||
                                                                offer.description ||
                                                                "No description provided"}
                                                        </p>
                                                    </div>
                                                </div>

                                                <div className="flex items-start gap-3">
                                                    <MapPin
                                                        size={17}
                                                        className="mt-0.5 shrink-0 text-cyan-400"
                                                    />

                                                    <div>
                                                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                                                            Pickup location
                                                        </p>

                                                        <p className="mt-1 text-sm text-slate-200">
                                                            {offer.pickupAddress ||
                                                                offer.address ||
                                                                offer.location?.address ||
                                                                "Location details unavailable"}
                                                        </p>
                                                    </div>
                                                </div>

                                                <div className="flex items-start gap-3">
                                                    <Activity
                                                        size={17}
                                                        className="mt-0.5 shrink-0 text-orange-300"
                                                    />

                                                    <div>
                                                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                                                            Severity
                                                        </p>

                                                        <p className="mt-1 text-sm font-semibold text-orange-200">
                                                            {offer.severity ||
                                                                offer.aiAssessment?.severity ||
                                                                offer.ai?.severity ||
                                                                "Not specified"}
                                                        </p>
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="mt-6 grid grid-cols-2 gap-3 border-t border-white/5 pt-5">
                                                <button
                                                    disabled={actionLoading === offer._id}
                                                    onClick={() =>
                                                        acceptOffer(offer._id)
                                                    }
                                                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-400/20 bg-emerald-500/15 px-3 py-3 text-sm font-bold text-emerald-300 transition hover:-translate-y-0.5 hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-50"
                                                >
                                                    {actionLoading === offer._id ? (
                                                        <RefreshCw
                                                            size={16}
                                                            className="animate-spin"
                                                        />
                                                    ) : (
                                                        <Check size={17} />
                                                    )}
                                                    Accept
                                                </button>

                                                <button
                                                    disabled={actionLoading === offer._id}
                                                    onClick={() =>
                                                        rejectOffer(offer._id)
                                                    }
                                                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-400/20 bg-red-500/10 px-3 py-3 text-sm font-bold text-red-300 transition hover:-translate-y-0.5 hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                                                >
                                                    <X size={17} />
                                                    Reject
                                                </button>
                                            </div>
                                        </article>
                                    ))}
                                </div>
                            )}
                        </div>
                    </section>
                )}

                {/* ======================================
                    ASSIGNED EMERGENCY REQUESTS
                ====================================== */}

                <section className="ll-glass p-5 md:p-7">

                    <SectionHeading
                        eyebrow="Mission control"
                        title="Assigned Emergency Requests"
                        description="Manage your active ambulance assignments and update trip progress."
                        icon={ClipboardCheck}
                        action={
                            <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-2 text-xs font-bold text-emerald-300">
                                {requests.length} Requests
                            </span>
                        }
                    />

                    {requests.length === 0 ? (
                        <EmptyState
                            icon={Ambulance}
                            title="No assigned requests"
                            description="Your assigned emergency requests will appear here once a dispatch has been accepted."
                        />
                    ) : (
                        <div className="space-y-5">
                            {requests.map((request, index) => (
                                <article
                                    key={request._id}
                                    className="ll-glass-hover relative overflow-hidden rounded-2xl border border-white/10 bg-slate-950/55 p-5 md:p-6"
                                >
                                    <div className="absolute left-0 top-0 h-full w-1 bg-gradient-to-b from-cyan-400/70 to-blue-500/10" />

                                    <div className="flex flex-wrap items-start justify-between gap-4">
                                        <div className="flex items-start gap-3">
                                            <div className="rounded-xl border border-cyan-400/15 bg-cyan-400/10 p-3">
                                                <Ambulance
                                                    size={23}
                                                    className="text-cyan-300"
                                                />
                                            </div>

                                            <div>
                                                <p className="ll-eyebrow">
                                                    Mission {String(index + 1).padStart(2, "0")}
                                                </p>

                                                <h3 className="mt-1 text-lg font-bold text-white">
                                                    {request.emergencyType ||
                                                        "Emergency"}
                                                </h3>

                                                <p className="mt-1 text-xs text-slate-500">
                                                    Request ID:{" "}
                                                    {String(request._id).slice(-8)}
                                                </p>
                                            </div>
                                        </div>

                                        <StatusBadge status={request.status} />
                                    </div>

                                    <div className="mt-6 grid gap-5 md:grid-cols-2">
                                        <div className="flex items-start gap-3">
                                            <div className="rounded-lg bg-blue-400/10 p-2">
                                                <MapPinned
                                                    size={18}
                                                    className="text-blue-300"
                                                />
                                            </div>

                                            <div className="min-w-0">
                                                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                                                    Pickup Location
                                                </p>

                                                <p className="mt-1 break-words text-sm leading-relaxed text-slate-200">
                                                    {request.address ||
                                                        request.location?.address ||
                                                        "Location unavailable"}
                                                </p>
                                            </div>
                                        </div>

                                        <div className="flex items-start gap-3">
                                            <div className="rounded-lg bg-yellow-400/10 p-2">
                                                <CalendarClock
                                                    size={18}
                                                    className="text-yellow-300"
                                                />
                                            </div>

                                            <div>
                                                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                                                    Request Time
                                                </p>

                                                <p className="mt-1 text-sm text-slate-200">
                                                    {formatDate(request.createdAt)}
                                                </p>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="mt-5 rounded-xl border border-white/5 bg-black/20 p-4">
                                        <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                                            Emergency Description
                                        </p>

                                        <p className="mt-2 text-sm leading-relaxed text-slate-300">
                                            {request.descriptionText ||
                                                request.description ||
                                                "No additional description"}
                                        </p>
                                    </div>

                                    <div className="mt-5 flex flex-wrap gap-3">
                                        {request.severity && (
                                            <span className="inline-flex items-center gap-2 rounded-lg border border-orange-400/15 bg-orange-400/5 px-3 py-2 text-xs font-semibold text-orange-200">
                                                <Activity size={14} />
                                                Severity: {request.severity}
                                            </span>
                                        )}

                                        {request.requestedAmbulanceType && (
                                            <span className="inline-flex items-center gap-2 rounded-lg border border-cyan-400/15 bg-cyan-400/5 px-3 py-2 text-xs font-semibold text-cyan-200">
                                                <Ambulance size={14} />
                                                {request.requestedAmbulanceType}
                                            </span>
                                        )}
                                    </div>

                                    {renderStatusButtons(request)}
                                </article>
                            ))}
                        </div>
                    )}
                </section>

                {/* ======================================
                    DRIVER DOCUMENT VERIFICATION
                ====================================== */}

                {!allDocumentsVerified && (
                    <section className="ll-glass p-5 md:p-7">

                        <SectionHeading
                            eyebrow="Account compliance"
                            title="Driver Verification Documents"
                            description="Submit your required documents for administrator verification."
                            icon={ShieldCheck}
                        />

                        <div className="mb-6 rounded-xl border border-violet-400/15 bg-violet-400/5 p-4">
                            <div className="flex items-start gap-3">
                                <FileText
                                    size={20}
                                    className="mt-0.5 text-violet-300"
                                />

                                <p className="text-sm leading-relaxed text-slate-300">
                                    Provide valid document URLs and expiry
                                    dates where required. Your documents will
                                    be reviewed by an administrator before
                                    your driver account is approved.
                                </p>
                            </div>
                        </div>

                        <form
                            onSubmit={submitDocuments}
                            className="space-y-6"
                        >
                            <div className="grid gap-4 md:grid-cols-2">
                                {REQUIRED_DOCUMENTS.map((item, index) => {
                                    const existingDocument =
                                        getDocument(item.type);

                                    return (
                                        <div
                                            key={item.type}
                                            className="ll-glass-hover rounded-2xl border border-white/10 bg-slate-950/45 p-5"
                                        >
                                            <div className="mb-4 flex items-start justify-between gap-3">
                                                <div className="flex items-start gap-3">
                                                    <div className="rounded-xl bg-violet-400/10 p-2.5">
                                                        <FileText
                                                            size={19}
                                                            className="text-violet-300"
                                                        />
                                                    </div>

                                                    <div>
                                                        <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                                                            Document {index + 1}
                                                        </p>

                                                        <h3 className="mt-1 text-sm font-bold text-slate-200">
                                                            {item.label}
                                                        </h3>
                                                    </div>
                                                </div>

                                                {existingDocument?.verified ? (
                                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/10 px-2 py-1 text-[10px] font-bold text-emerald-300">
                                                        <CheckCircle2 size={12} />
                                                        Verified
                                                    </span>
                                                ) : existingDocument ? (
                                                    <span className="rounded-full bg-yellow-400/10 px-2 py-1 text-[10px] font-bold text-yellow-300">
                                                        Pending
                                                    </span>
                                                ) : (
                                                    <span className="rounded-full bg-slate-400/10 px-2 py-1 text-[10px] font-bold text-slate-400">
                                                        Not submitted
                                                    </span>
                                                )}
                                            </div>

                                            <label
                                                className="mb-2 block text-xs font-semibold text-slate-400"
                                                htmlFor={`document-${item.type}`}
                                            >
                                                Document URL
                                            </label>

                                            <input
                                                id={`document-${item.type}`}
                                                type="url"
                                                value={
                                                    documentForm[item.type].documentUrl
                                                }
                                                onChange={(event) =>
                                                    handleDocumentChange(
                                                        item.type,
                                                        "documentUrl",
                                                        event.target.value
                                                    )
                                                }
                                                placeholder="https://example.com/document"
                                                required={!existingDocument}
                                                className="ll-input text-sm"
                                            />

                                            {item.expiryRequired && (
                                                <div className="mt-4">
                                                    <label
                                                        className="mb-2 block text-xs font-semibold text-slate-400"
                                                        htmlFor={`expiry-${item.type}`}
                                                    >
                                                        Expiry Date
                                                    </label>

                                                    <input
                                                        id={`expiry-${item.type}`}
                                                        type="date"
                                                        value={
                                                            documentForm[item.type].expiryDate
                                                        }
                                                        onChange={(event) =>
                                                            handleDocumentChange(
                                                                item.type,
                                                                "expiryDate",
                                                                event.target.value
                                                            )
                                                        }
                                                        required={!existingDocument}
                                                        className="ll-input text-sm"
                                                    />
                                                </div>
                                            )}

                                            {existingDocument?.expiryDate && (
                                                <p className="mt-3 text-xs text-slate-500">
                                                    Current expiry:{" "}
                                                    {new Date(
                                                        existingDocument.expiryDate
                                                    ).toLocaleDateString()}
                                                </p>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/5 pt-5">
                                <p className="max-w-lg text-xs leading-relaxed text-slate-500">
                                    Ensure that your document references
                                    are accessible to the reviewing administrator.
                                </p>

                                <button
                                    type="submit"
                                    disabled={documentLoading}
                                    className="ll-button min-w-[190px]"
                                >
                                    {documentLoading ? (
                                        <RefreshCw
                                            size={17}
                                            className="animate-spin"
                                        />
                                    ) : (
                                        <Upload size={17} />
                                    )}

                                    {documentLoading
                                        ? "Submitting..."
                                        : "Submit Documents"}
                                </button>
                            </div>
                        </form>
                    </section>
                )}

                {/* ======================================
                    DOCUMENT VERIFICATION SUCCESS
                ====================================== */}

                {allDocumentsVerified && (
                    <section className="rounded-2xl border border-emerald-400/20 bg-emerald-400/5 p-5">
                        <div className="flex items-center gap-3">
                            <div className="rounded-xl bg-emerald-400/10 p-3">
                                <ClipboardCheck
                                    size={23}
                                    className="text-emerald-300"
                                />
                            </div>

                            <div>
                                <h3 className="font-bold text-emerald-200">
                                    All required documents verified
                                </h3>

                                <p className="mt-1 text-sm text-slate-400">
                                    Your submitted document records are verified
                                    and their recorded expiry dates are valid.
                                </p>
                            </div>
                        </div>
                    </section>
                )}

                {/* ======================================
                    DRIVER PROFILE
                ====================================== */}

                <section className="ll-glass p-5 md:p-7">

                    <SectionHeading
                        eyebrow="Personal information"
                        title="Driver Profile"
                        description="Your registered driver and ambulance information."
                        icon={UserRound}
                    />

                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                        <div className="rounded-xl border border-white/5 bg-slate-950/40 p-4">
                            <div className="flex items-center gap-2 text-slate-500">
                                <UserRound size={15} />
                                <p className="text-xs font-semibold uppercase tracking-wider">
                                    Driver Name
                                </p>
                            </div>

                            <p className="mt-3 font-bold text-white">
                                {driver?.user?.name ||
                                    driver?.name ||
                                    "Not available"}
                            </p>
                        </div>

                        <div className="rounded-xl border border-white/5 bg-slate-950/40 p-4">
                            <div className="flex items-center gap-2 text-slate-500">
                                <Truck size={15} />
                                <p className="text-xs font-semibold uppercase tracking-wider">
                                    Vehicle Number
                                </p>
                            </div>

                            <p className="mt-3 font-bold text-white">
                                {driver?.vehicleNumber || "Not assigned"}
                            </p>
                        </div>

                        <div className="rounded-xl border border-white/5 bg-slate-950/40 p-4">
                            <div className="flex items-center gap-2 text-slate-500">
                                <Ambulance size={15} />
                                <p className="text-xs font-semibold uppercase tracking-wider">
                                    Vehicle Type
                                </p>
                            </div>

                            <p className="mt-3 font-bold text-white">
                                {driver?.vehicleType || "Not specified"}
                            </p>
                        </div>

                        <div className="rounded-xl border border-white/5 bg-slate-950/40 p-4">
                            <div className="flex items-center gap-2 text-slate-500">
                                <ShieldCheck size={15} />
                                <p className="text-xs font-semibold uppercase tracking-wider">
                                    Approval Status
                                </p>
                            </div>

                            <p className="mt-3 font-bold text-white">
                                {driver?.approvalStatus || "PENDING"}
                            </p>
                        </div>

                        <div className="rounded-xl border border-white/5 bg-slate-950/40 p-4">
                            <div className="flex items-center gap-2 text-slate-500">
                                {isOnline ? (
                                    <Wifi size={15} />
                                ) : (
                                    <WifiOff size={15} />
                                )}

                                <p className="text-xs font-semibold uppercase tracking-wider">
                                    Availability
                                </p>
                            </div>

                            <p className={`mt-3 font-bold ${
                                isOnline ? "text-emerald-300" : "text-slate-300"
                            }`}>
                                {driver?.availabilityStatus || "OFFLINE"}
                            </p>
                        </div>

                        <div className="rounded-xl border border-white/5 bg-slate-950/40 p-4">
                            <div className="flex items-center gap-2 text-slate-500">
                                <Gauge size={15} />
                                <p className="text-xs font-semibold uppercase tracking-wider">
                                    Completed Trips
                                </p>
                            </div>

                            <p className="mt-3 font-bold text-white">
                                {driver?.completedTrips ??
                                    driver?.performance?.completedTrips ??
                                    0}
                            </p>
                        </div>
                    </div>

                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/5 pt-5">
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                            <CircleDot
                                size={14}
                                className="text-cyan-400"
                            />
                            LifeLine Emergency Response Network
                        </div>

                        <button
                            onClick={refreshDashboard}
                            className="inline-flex items-center gap-2 text-xs font-semibold text-cyan-300 transition hover:text-cyan-200"
                        >
                            Refresh profile
                            <ChevronRight size={15} />
                        </button>
                    </div>
                </section>
            </main>

            {/* ======================================
                FOOTER
            ====================================== */}

            <footer className="mt-10 border-t border-white/10 bg-slate-950/40 px-4 py-6 backdrop-blur-xl">
                <div className="mx-auto flex max-w-[1440px] flex-col items-center justify-between gap-3 text-center sm:flex-row sm:text-left">
                    <div>
                        <p className="text-sm font-bold tracking-wide text-slate-300">
                            LifeLine AI Ambulance Dispatch System
                        </p>

                        <p className="mt-1 text-xs text-slate-500">
                            Driver Emergency Response Portal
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

export default DriverDashboard;

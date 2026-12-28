
import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";

import API from "../../api/axios";
import socket, { connectSocket } from "../../api/socket";

import {
    Ambulance,
    AlertTriangle,
    Activity,
    ShieldAlert,
    UserCheck,
    RefreshCw,
    FileText,
    CheckCircle,
    XCircle,
    Users,
    Eye,
    ClipboardCheck,
    Clock,
    Mail,
    Search,
    Car,
    ShieldCheck,
    Download,
    X,
    Radio,
    Zap,
    CalendarDays,
} from "lucide-react";

// =====================================================
// CONSTANTS
// =====================================================

const REQUIRED_DOCUMENTS = [
    { type: "DRIVING_LICENSE", label: "Driving Licence" },
    { type: "IDENTITY_PROOF", label: "Identity Proof" },
    { type: "VEHICLE_REGISTRATION", label: "Vehicle Registration" },
    { type: "INSURANCE", label: "Vehicle Insurance" },
];

const ACTIVE_REQUEST_STATUSES = [
    "PENDING",
    "OFFERED",
    "DISPATCHED",
    "ARRIVED",
    "IN_TRANSIT",
];

const APPLICATION_FILTERS = [
    "PENDING",
    "APPROVED",
    "REJECTED",
];

// =====================================================
// HELPERS
// =====================================================

const getResponseData = (response) =>
    response?.data?.data ?? response?.data ?? {};

const getList = (data, keys = []) => {
    if (Array.isArray(data)) return data;

    for (const key of keys) {
        if (Array.isArray(data?.[key])) return data[key];
    }

    return [];
};

const getErrorMessage = (error) =>
    error?.response?.data?.message ||
    error?.response?.data?.error ||
    error?.message ||
    "Something went wrong.";

const getRequestId = (request) =>
    request?._id?.toString() || null;

const formatDate = (date) => {
    if (!date) return "Not provided";

    const parsed = new Date(date);

    if (Number.isNaN(parsed.getTime())) {
        return "Invalid date";
    }

    return parsed.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    });
};

const formatTime = (date) => {
    if (!date) return "Not available";

    const parsed = new Date(date);

    if (Number.isNaN(parsed.getTime())) return "Not available";

    return parsed.toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
    });
};

const getStatusStyle = (status) => {
    const styles = {
        PENDING: "bg-yellow-400/10 text-yellow-300 border-yellow-400/20",
        OFFERED: "bg-purple-400/10 text-purple-300 border-purple-400/20",
        DISPATCHED: "bg-blue-400/10 text-blue-300 border-blue-400/20",
        ARRIVED: "bg-orange-400/10 text-orange-300 border-orange-400/20",
        IN_TRANSIT: "bg-cyan-400/10 text-cyan-300 border-cyan-400/20",
        COMPLETED: "bg-green-400/10 text-green-300 border-green-400/20",
        CANCELLED: "bg-red-400/10 text-red-300 border-red-400/20",
        EXPIRED: "bg-gray-400/10 text-gray-300 border-gray-400/20",
        APPROVED: "bg-green-400/10 text-green-300 border-green-400/20",
        REJECTED: "bg-red-400/10 text-red-300 border-red-400/20",
    };

    return (
        styles[status] ||
        "bg-gray-400/10 text-gray-300 border-gray-400/20"
    );
};

const getDocument = (documents, type) =>
    documents?.find((document) => document.documentType === type);

// =====================================================
// MAIN ADMIN DASHBOARD
// =====================================================

const AdminDashboard = () => {
    // Emergency data
    const [requests, setRequests] = useState([]);
    const [drivers, setDrivers] = useState([]);
    const [liveETAs, setLiveETAs] = useState({});

    // Driver applications
    const [applications, setApplications] = useState([]);
    const [selectedApplication, setSelectedApplication] = useState(null);
    const [applicationFilter, setApplicationFilter] = useState("PENDING");
    const [applicationSearch, setApplicationSearch] = useState("");

    // Document verification
    const [documentReviews, setDocumentReviews] = useState({});
    const [verificationNotes, setVerificationNotes] = useState("");
    const [previewingDocumentId, setPreviewingDocumentId] = useState(null);

    // Loading states
    const [loading, setLoading] = useState(false);
    const [applicationLoading, setApplicationLoading] = useState(false);
    const [reviewLoading, setReviewLoading] = useState(false);
    const [resendingApplicationId, setResendingApplicationId] = useState(null);
    const [assigningRequestId, setAssigningRequestId] = useState(null);

    const [error, setError] = useState("");
    const refreshTimerRef = useRef(null);
    const mountedRef = useRef(true);

    // =================================================
    // FETCH EMERGENCY REQUESTS
    // =================================================

    const fetchRequests = useCallback(async () => {
        try {
            const response = await API.get("/requests");
            const data = getResponseData(response);

            setRequests(getList(data, ["requests", "items"]));
        } catch (err) {
            console.error("Request fetch error:", err);
            setError(getErrorMessage(err));
        }
    }, []);

    // =================================================
    // FETCH REGISTERED DRIVERS
    // =================================================

    const fetchDrivers = useCallback(async () => {
        try {
            const response = await API.get("/drivers");
            const data = getResponseData(response);

            setDrivers(getList(data, ["drivers", "items"]));
        } catch (err) {
            console.error("Driver fetch error:", err);
            setError(getErrorMessage(err));
        }
    }, []);

    // =================================================
    // FETCH DRIVER APPLICATIONS
    // New application workflow
    // =================================================

    const fetchApplications = useCallback(async () => {
        try {
            const query =
                applicationFilter === "ALL"
                    ? ""
                    : `?status=${applicationFilter}`;

            const response = await API.get(
                `/admin/driver-applications${query}`
            );

            const data = getResponseData(response);

            setApplications(
                getList(data, ["applications", "items"])
            );
        } catch (err) {
            console.error("Application fetch error:", err);
            setError(getErrorMessage(err));
        }
    }, [applicationFilter]);

    // =================================================
    // REFRESH DASHBOARD
    // =================================================

    const refreshDashboard = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            await Promise.all([
                fetchRequests(),
                fetchDrivers(),
                fetchApplications(),
            ]);
        } finally {
            if (mountedRef.current) {
                setLoading(false);
            }
        }
    }, [fetchRequests, fetchDrivers, fetchApplications]);

    useEffect(() => {
        mountedRef.current = true;
        refreshDashboard();

        return () => {
            mountedRef.current = false;
        };
    }, [refreshDashboard]);

    // =================================================
    // SOCKET.IO LIVE UPDATES
    // =================================================

    useEffect(() => {
        connectSocket();

        const scheduleRefresh = () => {
            if (refreshTimerRef.current) {
                clearTimeout(refreshTimerRef.current);
            }

            refreshTimerRef.current = setTimeout(() => {
                refreshDashboard();
            }, 350);
        };

        const handleETAUpdate = (payload) => {
            if (!payload?.requestId) return;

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

            setLiveETAs((previous) => ({
                ...previous,
                [String(payload.requestId)]: {
                    distanceKm,
                    estimatedArrivalMinutes,
                    calculatedAt:
                        payload.calculatedAt || new Date().toISOString(),
                },
            }));
        };

        const events = [
            "request_created",
            "status_update",
            "driver_assigned",
            "driver_accepted",
            "driver_rejected",
            "ai_assessment_updated",
            "emergency_cancelled",
            "dispatch_retry_succeeded",
            "dispatch_exhausted",
        ];

        events.forEach((event) => {
            socket.on(event, scheduleRefresh);
        });

        socket.on("eta_updated", handleETAUpdate);

        return () => {
            if (refreshTimerRef.current) {
                clearTimeout(refreshTimerRef.current);
                refreshTimerRef.current = null;
            }

            events.forEach((event) => {
                socket.off(event, scheduleRefresh);
            });

            socket.off("eta_updated", handleETAUpdate);
        };
    }, [refreshDashboard]);

    // =================================================
    // MANUAL DRIVER ASSIGNMENT
    // =================================================

    const handleAssignDriver = async (requestId, driverId) => {
        if (!requestId || !driverId || assigningRequestId) return;

        setAssigningRequestId(requestId);
        setError("");

        try {
            await API.patch(
                `/requests/${requestId}/assign-driver`,
                { driverId }
            );

            alert("Driver assignment request completed.");

            await Promise.all([
                fetchRequests(),
                fetchDrivers(),
            ]);
        } catch (err) {
            console.error("Assignment error:", err);
            alert(getErrorMessage(err));

            await Promise.all([
                fetchRequests(),
                fetchDrivers(),
            ]);
        } finally {
            setAssigningRequestId(null);
        }
    };

    // =================================================
    // OPEN APPLICATION DETAILS
    // =================================================

    const openApplication = async (applicationId) => {
        setApplicationLoading(true);
        setSelectedApplication(null);
        setDocumentReviews({});
        setVerificationNotes("");

        try {
            const response = await API.get(
                `/admin/driver-applications/${applicationId}`
            );

            const application = getResponseData(response);

            setSelectedApplication(application);

            const initialReviews = {};

            (application.documents || []).forEach((document) => {
                if (document._id) {
                    initialReviews[document._id] =
                        Boolean(document.verified);
                }
            });

            setDocumentReviews(initialReviews);
            setVerificationNotes(application.adminNotes || "");
        } catch (err) {
            console.error("Application details error:", err);
            alert(getErrorMessage(err));
        } finally {
            setApplicationLoading(false);
        }
    };

    // =================================================
    // PRIVATE DOCUMENT PREVIEW
    // Uses authenticated admin endpoint
    // =================================================

    const previewApplicationDocument = async (
        applicationId,
        documentId
    ) => {
        if (!applicationId || !documentId) return;

        const previewTab = window.open("about:blank", "_blank");

        if (!previewTab) {
            alert("Please allow pop-ups to preview documents.");
            return;
        }

        setPreviewingDocumentId(documentId);

        try {
            const response = await API.get(
                `/admin/driver-applications/${applicationId}/documents/${documentId}`,
                { responseType: "blob" }
            );

            const blobUrl = URL.createObjectURL(response.data);

            previewTab.location.href = blobUrl;

            setTimeout(() => {
                URL.revokeObjectURL(blobUrl);
            }, 60000);
        } catch (err) {
            previewTab.close();
            console.error("Document preview error:", err);
            alert(getErrorMessage(err));
        } finally {
            setPreviewingDocumentId(null);
        }
    };

    // =================================================
    // DOCUMENT REVIEW CHECKBOX
    // =================================================

    const handleDocumentReview = (documentId, checked) => {
        setDocumentReviews((previous) => ({
            ...previous,
            [documentId]: checked,
        }));
    };

    // =================================================
    // APPROVE OR REJECT APPLICATION
    // =================================================

    const handleApplicationReview = async (status) => {
        if (!selectedApplication?._id || reviewLoading) return;

        if (status === "REJECTED" && !verificationNotes.trim()) {
            alert("Please enter a reason before rejecting the application.");
            return;
        }

        const documents = selectedApplication.documents || [];

        if (status === "APPROVED") {
            const missingDocuments = REQUIRED_DOCUMENTS.filter(
                (required) => {
                    const document = getDocument(
                        documents,
                        required.type
                    );

                    return (
                        !document ||
                        !document._id ||
                        !documentReviews[document._id]
                    );
                }
            );

            if (missingDocuments.length > 0) {
                alert(
                    "Cannot approve. Verify all four required documents first."
                );
                return;
            }

            const confirmed = window.confirm(
                "Approve this application and create the driver's login account?"
            );

            if (!confirmed) return;
        }

        if (
            status === "REJECTED" &&
            !window.confirm("Are you sure you want to reject this application?")
        ) {
            return;
        }

        const documentReviewPayload = documents
            .filter((document) => document._id)
            .map((document) => ({
                documentId: document._id,
                verified: Boolean(documentReviews[document._id]),
                notes: "",
            }));

        setReviewLoading(true);

        try {
            const response = await API.patch(
                `/admin/driver-applications/${selectedApplication._id}/review`,
                {
                    status,
                    documentReviews: documentReviewPayload,
                    adminNotes: verificationNotes.trim(),
                }
            );

            alert(
                response.data?.message ||
                (status === "APPROVED"
                    ? "Application approved."
                    : "Application rejected.")
            );

            setSelectedApplication(null);
            setDocumentReviews({});
            setVerificationNotes("");

            await Promise.all([
                fetchApplications(),
                fetchDrivers(),
            ]);
        } catch (err) {
            console.error("Application review error:", err);
            alert(getErrorMessage(err));
        } finally {
            setReviewLoading(false);
        }
    };

    // =================================================
    // RESEND DRIVER CREDENTIALS
    // =================================================

    const handleResendCredentials = async (applicationId) => {
        if (!applicationId || resendingApplicationId) return;

        const confirmed = window.confirm(
            "Generate a new temporary password and email it to this approved driver?"
        );

        if (!confirmed) return;

        setResendingApplicationId(applicationId);

        try {
            const response = await API.post(
                `/admin/driver-applications/${applicationId}/resend-credentials`
            );

            alert(
                response.data?.message ||
                "New temporary credentials emailed successfully."
            );

            await fetchApplications();
        } catch (err) {
            console.error("Credential resend error:", err);
            alert(getErrorMessage(err));
        } finally {
            setResendingApplicationId(null);
        }
    };

    // =================================================
    // DASHBOARD STATISTICS
    // =================================================

    const total = requests.length;

    const pending = requests.filter((request) =>
        ["PENDING", "OFFERED"].includes(request.status)
    ).length;

    const dispatched = requests.filter((request) =>
        ["DISPATCHED", "ARRIVED", "IN_TRANSIT"].includes(request.status)
    ).length;

    const completed = requests.filter(
        (request) => request.status === "COMPLETED"
    ).length;

    const approvedDrivers = drivers.filter(
        (driver) => driver.approvalStatus === "APPROVED"
    ).length;

    const availableDrivers = drivers.filter(
        (driver) =>
            driver.approvalStatus === "APPROVED" &&
            driver.availabilityStatus === "ONLINE" &&
            driver.isAvailable === true &&
            driver.isOnDuty === true &&
            !driver.currentRequestId
    );

    const pendingApplications = applications.filter(
        (application) => application.status === "PENDING"
    ).length;

    // =================================================
    // ELIGIBLE DRIVERS
    // =================================================

    const eligibleDrivers = useMemo(
        () =>
            drivers.filter((driver) => {
                const coordinates = driver.location?.coordinates || [];

                const longitude = Number(coordinates[0]);
                const latitude = Number(coordinates[1]);

                const hasValidGPS =
                    coordinates.length === 2 &&
                    Number.isFinite(longitude) &&
                    Number.isFinite(latitude) &&
                    longitude >= -180 &&
                    longitude <= 180 &&
                    latitude >= -90 &&
                    latitude <= 90 &&
                    !(longitude === 0 && latitude === 0);

                const gpsTime = driver.lastLocationAt
                    ? new Date(driver.lastLocationAt).getTime()
                    : 0;

                const now = Date.now();

                const gpsIsFresh =
                    Number.isFinite(gpsTime) &&
                    gpsTime > 0 &&
                    gpsTime <= now &&
                    now - gpsTime <= 5 * 60 * 1000;

                const maintenanceAllowsDispatch =
                    !["UNDER_MAINTENANCE", "CRITICAL"].includes(
                        driver.maintenanceStatus
                    );

                return (
                    driver.approvalStatus === "APPROVED" &&
                    driver.availabilityStatus === "ONLINE" &&
                    driver.isAvailable === true &&
                    driver.isOnDuty === true &&
                    !driver.currentRequestId &&
                    hasValidGPS &&
                    gpsIsFresh &&
                    maintenanceAllowsDispatch
                );
            }),
        [drivers]
    );

    // =================================================
    // APPLICATION SEARCH
    // =================================================

    const filteredApplications = useMemo(() => {
        const search = applicationSearch.trim().toLowerCase();

        if (!search) return applications;

        return applications.filter((application) =>
            [
                application.name,
                application.email,
                application.phone,
                application.vehicleNumber,
                application.vehicleModel,
            ]
                .filter(Boolean)
                .some((value) =>
                    String(value).toLowerCase().includes(search)
                )
        );
    }, [applications, applicationSearch]);

    // =================================================
    // RENDER
    // =================================================

    return (
        <div className="min-h-screen overflow-hidden bg-[#050b16] text-white">

            {/* BACKGROUND EFFECTS */}

            <div className="pointer-events-none fixed inset-0 overflow-hidden">
                <div className="absolute -top-48 -right-40 h-[500px] w-[500px] rounded-full bg-cyan-500/10 blur-[140px]" />
                <div className="absolute top-[45%] -left-48 h-[450px] w-[450px] rounded-full bg-blue-600/10 blur-[140px]" />
                <div className="absolute bottom-0 right-1/3 h-96 w-96 rounded-full bg-purple-500/5 blur-[130px]" />
            </div>

            <main className="relative mx-auto max-w-[1600px] px-4 py-6 md:px-7 lg:px-9">

                {/* ===================================== */}
                {/* HEADER */}
                {/* ===================================== */}

                <header className="mb-9 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">

                    <div>
                        <div className="flex items-center gap-3">
                            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-red-400/20 bg-red-500/10 shadow-lg shadow-red-500/10">
                                <ShieldAlert className="text-red-400" size={30} />
                            </div>

                            <div>
                                <div className="flex flex-wrap items-center gap-3">
                                    <h1 className="text-2xl font-black tracking-tight md:text-4xl">
                                        Emergency Control Center
                                    </h1>

                                    <span className="flex items-center gap-1.5 rounded-full border border-green-400/20 bg-green-400/10 px-3 py-1 text-[10px] font-bold tracking-widest text-green-300">
                                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-green-400" />
                                        LIVE SYSTEM
                                    </span>
                                </div>

                                <p className="mt-1 text-sm text-slate-400">
                                    LifeLine Emergency Response Management Platform
                                </p>
                            </div>
                        </div>
                    </div>

                    <button
                        onClick={refreshDashboard}
                        disabled={loading}
                        className="flex items-center justify-center gap-2 rounded-xl border border-cyan-400/20 bg-cyan-500/10 px-5 py-3 text-sm font-semibold text-cyan-200 transition hover:border-cyan-300/40 hover:bg-cyan-500/20 disabled:opacity-50"
                    >
                        <RefreshCw
                            size={17}
                            className={loading ? "animate-spin" : ""}
                        />
                        {loading ? "Refreshing..." : "Refresh Dashboard"}
                    </button>
                </header>

                {error && (
                    <div className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-red-400/20 bg-red-500/10 p-4 text-sm text-red-300">
                        <span>{error}</span>
                        <button onClick={() => setError("")}>
                            <X size={17} />
                        </button>
                    </div>
                )}

                {/* ===================================== */}
                {/* STATISTICS */}
                {/* ===================================== */}

                <section className="mb-10 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">

                    <StatCard
                        title="Total Emergencies"
                        value={total}
                        icon={<Activity size={24} />}
                        accent="cyan"
                    />

                    <StatCard
                        title="Pending Cases"
                        value={pending}
                        icon={<AlertTriangle size={24} />}
                        accent="yellow"
                    />

                    <StatCard
                        title="Active Dispatches"
                        value={dispatched}
                        icon={<Ambulance size={24} />}
                        accent="blue"
                    />

                    <StatCard
                        title="Resolved Cases"
                        value={completed}
                        icon={<CheckCircle size={24} />}
                        accent="green"
                    />

                    <StatCard
                        title="Approved Drivers"
                        value={approvedDrivers}
                        icon={<Users size={24} />}
                        accent="purple"
                    />
                </section>

                {/* ===================================== */}
                {/* DRIVER APPLICATION CENTER */}
                {/* ===================================== */}

                <section className="mb-12">

                    <div className="mb-6 flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">

                        <div>
                            <div className="flex items-center gap-3">
                                <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-400/20 bg-cyan-400/10">
                                    <ClipboardCheck className="text-cyan-300" size={23} />
                                </div>

                                <div>
                                    <h2 className="text-xl font-bold md:text-2xl">
                                        Driver Verification Center
                                    </h2>
                                    <p className="mt-1 text-sm text-slate-400">
                                        Review applications, verify documents and manage driver accounts.
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="flex flex-col gap-3 sm:flex-row">

                            <div className="relative">
                                <Search
                                    size={16}
                                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
                                />

                                <input
                                    value={applicationSearch}
                                    onChange={(event) =>
                                        setApplicationSearch(event.target.value)
                                    }
                                    placeholder="Search applicants..."
                                    className="w-full rounded-xl border border-white/10 bg-white/5 py-3 pl-9 pr-4 text-sm outline-none transition placeholder:text-slate-500 focus:border-cyan-400/40 sm:w-64"
                                />
                            </div>

                            <button
                                onClick={fetchApplications}
                                className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-slate-300 transition hover:bg-white/10"
                            >
                                <RefreshCw size={15} />
                                Refresh Applications
                            </button>
                        </div>
                    </div>

                    {/* APPLICATION FILTERS */}

                    <div className="mb-5 flex flex-wrap gap-2">
                        {APPLICATION_FILTERS.map((filter) => (
                            <button
                                key={filter}
                                onClick={() => {
                                    setApplicationFilter(filter);
                                    setSelectedApplication(null);
                                }}
                                className={`rounded-xl border px-4 py-2.5 text-xs font-bold tracking-wide transition ${applicationFilter === filter
                                        ? filter === "PENDING"
                                            ? "border-yellow-400/30 bg-yellow-400/10 text-yellow-300"
                                            : filter === "APPROVED"
                                                ? "border-green-400/30 bg-green-400/10 text-green-300"
                                                : "border-red-400/30 bg-red-400/10 text-red-300"
                                        : "border-white/10 bg-white/5 text-slate-400 hover:bg-white/10"
                                    }`}
                            >
                                {filter}
                            </button>
                        ))}
                    </div>

                    {/* APPLICATION CARDS */}

                    {filteredApplications.length === 0 ? (
                        <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-6 py-12 text-center">
                            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-800">
                                <FileText className="text-slate-400" size={25} />
                            </div>

                            <h3 className="font-semibold text-slate-200">
                                No {applicationFilter.toLowerCase()} applications
                            </h3>

                            <p className="mt-2 text-sm text-slate-500">
                                Applications matching this filter will appear here.
                            </p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">

                            {filteredApplications.map((application) => (
                                <article
                                    key={application._id}
                                    className="group relative overflow-hidden rounded-2xl border border-white/10 bg-[#0c1727]/80 p-5 shadow-xl shadow-black/10 transition duration-300 hover:-translate-y-1 hover:border-cyan-400/30 hover:shadow-cyan-950/30"
                                >
                                    <div className="absolute right-0 top-0 h-28 w-28 rounded-full bg-cyan-400/5 blur-2xl transition group-hover:bg-cyan-400/10" />

                                    <div className="relative">

                                        <div className="mb-4 flex items-start justify-between gap-3">
                                            <div className="flex min-w-0 items-center gap-3">
                                                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500/20 to-blue-500/10 text-lg font-bold text-cyan-300">
                                                    {application.name?.charAt(0)?.toUpperCase() || "D"}
                                                </div>

                                                <div className="min-w-0">
                                                    <h3 className="truncate font-bold text-white">
                                                        {application.name || "Driver Applicant"}
                                                    </h3>
                                                    <p className="truncate text-xs text-slate-400">
                                                        {application.email}
                                                    </p>
                                                </div>
                                            </div>

                                            <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-bold ${getStatusStyle(application.status)}`}>
                                                {application.status}
                                            </span>
                                        </div>

                                        <div className="space-y-3 rounded-xl border border-white/5 bg-black/20 p-3">

                                            <div className="flex items-center justify-between gap-2 text-sm">
                                                <span className="flex items-center gap-2 text-slate-500">
                                                    <Car size={15} />
                                                    Vehicle
                                                </span>
                                                <span className="font-semibold text-slate-200">
                                                    {application.vehicleNumber || "Not provided"}
                                                </span>
                                            </div>

                                            <div className="flex items-center justify-between gap-2 text-sm">
                                                <span className="text-slate-500">
                                                    Ambulance type
                                                </span>
                                                <span className="text-slate-200">
                                                    {application.vehicleType || "Not provided"}
                                                </span>
                                            </div>

                                            <div className="flex items-center justify-between gap-2 text-sm">
                                                <span className="text-slate-500">
                                                    Documents
                                                </span>
                                                <span className="text-cyan-300">
                                                    {application.documents?.length || 0} submitted
                                                </span>
                                            </div>

                                            <div className="flex items-center justify-between gap-2 text-sm">
                                                <span className="flex items-center gap-2 text-slate-500">
                                                    <CalendarDays size={14} />
                                                    Applied
                                                </span>
                                                <span className="text-slate-300">
                                                    {formatDate(application.createdAt)}
                                                </span>
                                            </div>
                                        </div>

                                        {application.status === "APPROVED" && (
                                            <div className="mt-3 flex items-center gap-2 rounded-lg border border-green-400/10 bg-green-400/5 p-2.5 text-xs text-green-300">
                                                <ShieldCheck size={15} />
                                                Driver account created
                                            </div>
                                        )}

                                        {application.status === "APPROVED" && (
                                            <div className="mt-3 text-xs text-slate-400">
                                                Credentials email:{" "}
                                                <span className={
                                                    application.credentialsEmailSent
                                                        ? "text-green-300"
                                                        : "text-yellow-300"
                                                }>
                                                    {application.credentialsEmailSent
                                                        ? "Sent"
                                                        : "Not confirmed"}
                                                </span>
                                            </div>
                                        )}

                                        <div className="mt-5 flex gap-2">
                                            <button
                                                onClick={() =>
                                                    openApplication(application._id)
                                                }
                                                disabled={applicationLoading}
                                                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-cyan-400/20 bg-cyan-500/10 px-3 py-3 text-sm font-semibold text-cyan-200 transition hover:bg-cyan-500/20 disabled:opacity-50"
                                            >
                                                <Eye size={16} />
                                                View Details
                                            </button>

                                            {application.status === "APPROVED" && (
                                                <button
                                                    onClick={() =>
                                                        handleResendCredentials(application._id)
                                                    }
                                                    disabled={
                                                        resendingApplicationId === application._id
                                                    }
                                                    title="Resend temporary login credentials"
                                                    className="flex items-center justify-center rounded-xl border border-purple-400/20 bg-purple-500/10 px-4 text-purple-300 transition hover:bg-purple-500/20 disabled:opacity-50"
                                                >
                                                    {resendingApplicationId === application._id
                                                        ? <RefreshCw size={17} className="animate-spin" />
                                                        : <Mail size={17} />}
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </article>
                            ))}
                        </div>
                    )}

                    {/* ================================= */}
                    {/* APPLICATION DETAIL PANEL */}
                    {/* ================================= */}

                    {applicationLoading && (
                        <div className="mt-6 flex items-center gap-3 rounded-xl border border-cyan-400/10 bg-cyan-400/5 p-5 text-sm text-cyan-200">
                            <RefreshCw className="animate-spin" size={18} />
                            Loading application details...
                        </div>
                    )}

                    {selectedApplication && (
                        <section className="mt-8 overflow-hidden rounded-2xl border border-cyan-400/20 bg-[#0b1626] shadow-2xl shadow-black/30">

                            {/* DETAIL HEADER */}

                            <div className="flex flex-col gap-4 border-b border-white/10 bg-gradient-to-r from-cyan-500/10 to-blue-500/5 p-5 md:flex-row md:items-center md:justify-between md:p-7">

                                <div className="flex items-center gap-3">
                                    <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-cyan-400/10 text-cyan-300">
                                        <ClipboardCheck size={25} />
                                    </div>

                                    <div>
                                        <p className="text-xs font-bold uppercase tracking-[0.2em] text-cyan-300">
                                            Application Review
                                        </p>

                                        <h3 className="mt-1 text-xl font-bold md:text-2xl">
                                            {selectedApplication.name}
                                        </h3>

                                        <p className="text-sm text-slate-400">
                                            {selectedApplication.email}
                                        </p>
                                    </div>
                                </div>

                                <button
                                    onClick={() => {
                                        setSelectedApplication(null);
                                        setDocumentReviews({});
                                        setVerificationNotes("");
                                    }}
                                    className="flex items-center justify-center gap-2 rounded-lg border border-white/10 px-4 py-2 text-sm text-slate-400 transition hover:bg-white/5 hover:text-white"
                                >
                                    <X size={16} />
                                    Close Review
                                </button>
                            </div>

                            <div className="p-5 md:p-7">

                                {/* DRIVER DETAILS */}

                                <div className="mb-8">
                                    <h4 className="mb-4 flex items-center gap-2 font-bold text-white">
                                        <Users size={18} className="text-cyan-300" />
                                        Applicant Information
                                    </h4>

                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                        <InfoItem
                                            label="Full Name"
                                            value={selectedApplication.name}
                                        />

                                        <InfoItem
                                            label="Email Address"
                                            value={selectedApplication.email}
                                        />

                                        <InfoItem
                                            label="Phone Number"
                                            value={selectedApplication.phone}
                                        />

                                        <InfoItem
                                            label="Vehicle Registration"
                                            value={selectedApplication.vehicleNumber}
                                        />

                                        <InfoItem
                                            label="Ambulance Type"
                                            value={selectedApplication.vehicleType}
                                        />

                                        <InfoItem
                                            label="Vehicle Model"
                                            value={selectedApplication.vehicleModel}
                                        />

                                        <InfoItem
                                            label="Application Date"
                                            value={formatDate(selectedApplication.createdAt)}
                                        />

                                        <InfoItem
                                            label="Application Status"
                                            value={selectedApplication.status}
                                        />

                                        <InfoItem
                                            label="Reviewed Date"
                                            value={formatDate(selectedApplication.reviewedAt)}
                                        />
                                    </div>
                                </div>

                                {/* DOCUMENT VERIFICATION */}

                                <div className="mb-8">
                                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                                        <h4 className="flex items-center gap-2 font-bold text-white">
                                            <FileText size={19} className="text-cyan-300" />
                                            Required Document Verification
                                        </h4>

                                        <span className="rounded-full border border-cyan-400/20 bg-cyan-400/10 px-3 py-1 text-xs text-cyan-300">
                                            {
                                                REQUIRED_DOCUMENTS.filter((required) => {
                                                    const document = getDocument(
                                                        selectedApplication.documents,
                                                        required.type
                                                    );

                                                    return document && documentReviews[document._id];
                                                }).length
                                            } / 4 verified
                                        </span>
                                    </div>

                                    <div className="space-y-4">
                                        {REQUIRED_DOCUMENTS.map((required) => {
                                            const document = getDocument(
                                                selectedApplication.documents,
                                                required.type
                                            );

                                            const verified = Boolean(
                                                document?._id &&
                                                documentReviews[document._id]
                                            );

                                            return (
                                                <div
                                                    key={required.type}
                                                    className="rounded-xl border border-white/10 bg-black/20 p-4 transition hover:border-cyan-400/20"
                                                >
                                                    <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">

                                                        <div className="flex items-center gap-3">
                                                            <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${verified
                                                                    ? "bg-green-400/10 text-green-300"
                                                                    : "bg-slate-700/50 text-slate-400"
                                                                }`}>
                                                                {verified
                                                                    ? <CheckCircle size={19} />
                                                                    : <FileText size={19} />}
                                                            </div>

                                                            <div>
                                                                <p className="font-semibold text-white">
                                                                    {required.label}
                                                                </p>

                                                                <p className="mt-1 max-w-xs truncate text-xs text-slate-500">
                                                                    {document?.originalName || "Document not uploaded"}
                                                                </p>
                                                            </div>
                                                        </div>

                                                        {document?._id ? (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    previewApplicationDocument(
                                                                        selectedApplication._id,
                                                                        document._id
                                                                    )
                                                                }
                                                                disabled={
                                                                    previewingDocumentId === document._id
                                                                }
                                                                className="flex items-center justify-center gap-2 rounded-lg border border-cyan-400/20 bg-cyan-400/10 px-4 py-2.5 text-sm font-medium text-cyan-200 transition hover:bg-cyan-400/20 disabled:opacity-50"
                                                            >
                                                                {previewingDocumentId === document._id
                                                                    ? <RefreshCw size={15} className="animate-spin" />
                                                                    : <Eye size={15} />}
                                                                Preview Document
                                                            </button>
                                                        ) : (
                                                            <span className="text-sm text-red-300">
                                                                Not submitted
                                                            </span>
                                                        )}
                                                    </div>

                                                    {document?._id && (
                                                        <label className="mt-4 flex cursor-pointer items-center gap-3 border-t border-white/5 pt-4">
                                                            <input
                                                                type="checkbox"
                                                                checked={verified}
                                                                onChange={(event) =>
                                                                    handleDocumentReview(
                                                                        document._id,
                                                                        event.target.checked
                                                                    )
                                                                }
                                                                className="h-4 w-4 accent-cyan-400"
                                                            />

                                                            <span className="text-sm text-slate-300">
                                                                I have opened and verified this document.
                                                            </span>
                                                        </label>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* ADDITIONAL DOCUMENTS */}

                                {(selectedApplication.documents || []).filter(
                                    (document) =>
                                        !REQUIRED_DOCUMENTS.some(
                                            (required) =>
                                                required.type === document.documentType
                                        )
                                ).length > 0 && (
                                        <div className="mb-8">
                                            <h4 className="mb-3 font-bold text-white">
                                                Additional Documents
                                            </h4>

                                            {(selectedApplication.documents || [])
                                                .filter(
                                                    (document) =>
                                                        !REQUIRED_DOCUMENTS.some(
                                                            (required) =>
                                                                required.type === document.documentType
                                                        )
                                                )
                                                .map((document) => (
                                                    <div
                                                        key={document._id}
                                                        className="mb-2 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 p-4"
                                                    >
                                                        <span className="text-sm text-slate-300">
                                                            {document.documentType}
                                                        </span>

                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                previewApplicationDocument(
                                                                    selectedApplication._id,
                                                                    document._id
                                                                )
                                                            }
                                                            className="flex items-center gap-2 text-sm text-cyan-300 hover:text-cyan-200"
                                                        >
                                                            <Eye size={15} />
                                                            Preview
                                                        </button>
                                                    </div>
                                                ))}
                                        </div>
                                    )}

                                {/* ADMIN NOTES */}

                                {selectedApplication.status === "PENDING" ? (
                                    <div className="mb-7">
                                        <label className="mb-2 block text-sm font-semibold text-slate-200">
                                            Verification Notes / Rejection Reason
                                        </label>

                                        <textarea
                                            value={verificationNotes}
                                            onChange={(event) =>
                                                setVerificationNotes(event.target.value)
                                            }
                                            rows={4}
                                            maxLength={2000}
                                            placeholder="Enter document verification observations or reason for rejection..."
                                            className="w-full resize-y rounded-xl border border-white/10 bg-black/30 p-4 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-cyan-400/40"
                                        />

                                        <p className="mt-2 text-right text-xs text-slate-500">
                                            {verificationNotes.length}/2000 characters
                                        </p>
                                    </div>
                                ) : (
                                    <div className="mb-7 rounded-xl border border-white/10 bg-black/20 p-4">
                                        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                                            Admin Review Notes
                                        </p>
                                        <p className="text-sm text-slate-300">
                                            {selectedApplication.adminNotes || "No review notes available."}
                                        </p>
                                    </div>
                                )}

                                {/* REVIEW ACTIONS */}

                                {selectedApplication.status === "PENDING" && (
                                    <div className="flex flex-col gap-3 border-t border-white/10 pt-6 sm:flex-row">

                                        <button
                                            onClick={() =>
                                                handleApplicationReview("APPROVED")
                                            }
                                            disabled={reviewLoading}
                                            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-green-600 px-5 py-3.5 font-bold text-white transition hover:bg-green-500 disabled:opacity-50"
                                        >
                                            {reviewLoading
                                                ? <RefreshCw size={18} className="animate-spin" />
                                                : <CheckCircle size={18} />}
                                            Approve & Create Driver Account
                                        </button>

                                        <button
                                            onClick={() =>
                                                handleApplicationReview("REJECTED")
                                            }
                                            disabled={reviewLoading}
                                            className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-red-400/20 bg-red-500/10 px-5 py-3.5 font-bold text-red-300 transition hover:bg-red-500/20 disabled:opacity-50"
                                        >
                                            <XCircle size={18} />
                                            Reject Application
                                        </button>
                                    </div>
                                )}

                                {selectedApplication.status === "APPROVED" && (
                                    <div className="flex flex-col gap-3 rounded-xl border border-green-400/20 bg-green-400/5 p-4 sm:flex-row sm:items-center sm:justify-between">
                                        <div>
                                            <p className="flex items-center gap-2 font-semibold text-green-300">
                                                <ShieldCheck size={18} />
                                                Driver account approved
                                            </p>
                                            <p className="mt-1 text-xs text-slate-400">
                                                Credentials email:{" "}
                                                {selectedApplication.credentialsEmailSent
                                                    ? "Sent"
                                                    : "Not confirmed"}
                                            </p>
                                        </div>

                                        <button
                                            onClick={() =>
                                                handleResendCredentials(selectedApplication._id)
                                            }
                                            disabled={
                                                resendingApplicationId === selectedApplication._id
                                            }
                                            className="flex items-center justify-center gap-2 rounded-lg border border-purple-400/20 bg-purple-500/10 px-4 py-3 text-sm font-semibold text-purple-300 transition hover:bg-purple-500/20 disabled:opacity-50"
                                        >
                                            {resendingApplicationId === selectedApplication._id
                                                ? <RefreshCw size={16} className="animate-spin" />
                                                : <Mail size={16} />}
                                            Resend Credentials
                                        </button>
                                    </div>
                                )}
                            </div>
                        </section>
                    )}
                </section>

                {/* ===================================== */}
                {/* DRIVER OVERVIEW */}
                {/* ===================================== */}

                <section className="mb-12">

                    <SectionHeading
                        icon={<Users size={20} />}
                        title="Driver Operations"
                        subtitle="Current registered driver fleet and availability."
                    />

                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">

                        <MiniStat
                            title="Registered Drivers"
                            value={drivers.length}
                            icon={<Users size={21} />}
                        />

                        <MiniStat
                            title="Approved Drivers"
                            value={approvedDrivers}
                            icon={<ShieldCheck size={21} />}
                        />

                        <MiniStat
                            title="Available Drivers"
                            value={availableDrivers.length}
                            icon={<Radio size={21} />}
                        />
                    </div>
                </section>

                {/* ===================================== */}
                {/* EMERGENCY FEED */}
                {/* ===================================== */}

                <section className="pb-10">

                    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                        <SectionHeading
                            icon={<AlertTriangle size={20} />}
                            title="Live Emergency Feed"
                            subtitle="Monitor incoming emergency requests and dispatch progress."
                        />

                        <span className="text-sm text-slate-400">
                            {requests.length} total requests
                        </span>
                    </div>

                    {requests.length === 0 ? (
                        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center">
                            <Ambulance className="mx-auto mb-3 text-slate-600" size={35} />
                            <p className="font-semibold text-slate-300">
                                No emergency requests found
                            </p>
                            <p className="mt-1 text-sm text-slate-500">
                                New emergency requests will appear here.
                            </p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">

                            {requests.map((request) => {
                                const requestId = getRequestId(request);
                                const assignedDriver = request.assignedDriverId;

                                const assignedDriverName =
                                    assignedDriver?.user?.name ||
                                    assignedDriver?.user?.email ||
                                    "Assigned";

                                const liveETA = liveETAs[requestId];

                                const savedETA =
                                    request.route?.estimatedDurationMinutes ??
                                    request.aiRecommendation?.estimatedArrivalMinutes;

                                const savedDistance =
                                    request.route?.distanceKm ??
                                    request.aiRecommendation?.estimatedDistanceKm;

                                const eta =
                                    liveETA?.estimatedArrivalMinutes ?? savedETA;

                                const distanceKm =
                                    liveETA?.distanceKm ?? savedDistance;

                                const isAssigning =
                                    assigningRequestId === request._id;

                                return (
                                    <article
                                        key={request._id}
                                        className="rounded-2xl border border-white/10 bg-[#0c1727]/80 p-5 shadow-lg shadow-black/10 transition hover:border-cyan-400/20"
                                    >
                                        <div className="mb-4 flex items-start justify-between gap-3">
                                            <div>
                                                <p className="mb-1 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                                                    Emergency Request
                                                </p>
                                                <h3 className="text-lg font-bold">
                                                    {request.emergencyType || "Emergency"}
                                                </h3>
                                            </div>

                                            <span className={`shrink-0 rounded-full border px-3 py-1 text-[10px] font-bold ${getStatusStyle(request.status)}`}>
                                                {request.status}
                                            </span>
                                        </div>

                                        <p className="mb-4 line-clamp-3 text-sm leading-relaxed text-slate-400">
                                            {request.descriptionText ||
                                                "No description provided."}
                                        </p>

                                        <p className="break-all text-[10px] text-slate-600">
                                            ID: {request._id}
                                        </p>

                                        {assignedDriver && (
                                            <div className="mt-4 rounded-xl border border-green-400/10 bg-green-400/5 p-3">
                                                <p className="flex items-center gap-2 text-xs text-green-300">
                                                    <UserCheck size={14} />
                                                    Assigned Driver
                                                </p>

                                                <p className="mt-1 font-semibold text-white">
                                                    {assignedDriverName}
                                                </p>
                                            </div>
                                        )}

                                        {ACTIVE_REQUEST_STATUSES.includes(request.status) &&
                                            !assignedDriver && (
                                                <div className="mt-5">
                                                    <label className="mb-2 flex items-center gap-2 text-xs font-semibold text-cyan-300">
                                                        <UserCheck size={15} />
                                                        Assign Approved Driver
                                                    </label>

                                                    <select
                                                        key={request._id}
                                                        defaultValue=""
                                                        disabled={isAssigning}
                                                        onChange={(event) => {
                                                            const driverId = event.target.value;

                                                            if (driverId) {
                                                                handleAssignDriver(
                                                                    request._id,
                                                                    driverId
                                                                );
                                                            }
                                                        }}
                                                        className="w-full rounded-xl border border-white/10 bg-[#111e31] p-3 text-sm text-white outline-none focus:border-cyan-400/40 disabled:opacity-50"
                                                    >
                                                        <option value="">
                                                            {isAssigning
                                                                ? "Assigning..."
                                                                : "Select available driver"}
                                                        </option>

                                                        {eligibleDrivers.map((driver) => (
                                                            <option
                                                                key={driver._id}
                                                                value={driver._id}
                                                            >
                                                                {driver.user?.name ||
                                                                    driver.vehicleNumber ||
                                                                    "Driver"}{" "}
                                                                -{" "}
                                                                {driver.vehicleNumber ||
                                                                    "No vehicle"}
                                                            </option>
                                                        ))}
                                                    </select>

                                                    {eligibleDrivers.length === 0 && (
                                                        <p className="mt-2 text-xs text-yellow-300">
                                                            No eligible online drivers with fresh GPS and dispatch-ready maintenance status.
                                                        </p>
                                                    )}
                                                </div>
                                            )}

                                        {/* ETA */}

                                        {eta != null && (
                                            <div className="mt-4 rounded-xl border border-cyan-400/20 bg-cyan-400/5 p-4">
                                                <p className="flex items-center gap-2 text-xs font-semibold text-cyan-300">
                                                    <Zap size={15} />
                                                    Estimated Ambulance Arrival
                                                </p>

                                                <div className="mt-2 flex items-end justify-between">
                                                    <p className="text-3xl font-black text-white">
                                                        {eta}
                                                        <span className="ml-1 text-sm font-medium text-slate-400">
                                                            min
                                                        </span>
                                                    </p>

                                                    {distanceKm != null &&
                                                        Number.isFinite(Number(distanceKm)) && (
                                                            <p className="text-xs text-slate-400">
                                                                {Number(distanceKm).toFixed(2)} km
                                                            </p>
                                                        )}
                                                </div>

                                                <p className="mt-2 text-[10px] text-slate-500">
                                                    GPS-based estimate. Actual arrival may vary.
                                                </p>

                                                {liveETA?.calculatedAt && (
                                                    <p className="mt-1 text-[10px] text-slate-500">
                                                        Updated: {formatTime(liveETA.calculatedAt)}
                                                    </p>
                                                )}
                                            </div>
                                        )}

                                        {eta == null && assignedDriver && (
                                            <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                                                <p className="text-xs text-slate-400">
                                                    Waiting for the first GPS-based ETA update.
                                                </p>
                                            </div>
                                        )}
                                    </article>
                                );
                            })}
                        </div>
                    )}
                </section>
            </main>
        </div>
    );
};

// =====================================================
// STAT CARD
// =====================================================

const ACCENT_STYLES = {
    cyan: "border-cyan-400/20 bg-cyan-400/5 text-cyan-300",
    yellow: "border-yellow-400/20 bg-yellow-400/5 text-yellow-300",
    blue: "border-blue-400/20 bg-blue-400/5 text-blue-300",
    green: "border-green-400/20 bg-green-400/5 text-green-300",
    purple: "border-purple-400/20 bg-purple-400/5 text-purple-300",
};

const StatCard = ({ title, value, icon, accent = "cyan" }) => (
    <div className={`group rounded-2xl border p-5 shadow-lg shadow-black/10 transition duration-300 hover:-translate-y-1 hover:bg-white/[0.04] ${ACCENT_STYLES[accent]}`}>
        <div className="flex items-center justify-between gap-3">
            <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    {title}
                </p>

                <p className="mt-3 text-3xl font-black tracking-tight text-white">
                    {value}
                </p>
            </div>

            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-black/20 transition group-hover:scale-110">
                {icon}
            </div>
        </div>
    </div>
);

// =====================================================
// MINI STAT
// =====================================================

const MiniStat = ({ title, value, icon }) => (
    <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-5 transition hover:border-cyan-400/20">
        <div>
            <p className="text-sm text-slate-400">{title}</p>
            <p className="mt-2 text-3xl font-bold text-white">{value}</p>
        </div>

        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-400/10 text-cyan-300">
            {icon}
        </div>
    </div>
);

// =====================================================
// SECTION HEADING
// =====================================================

const SectionHeading = ({ icon, title, subtitle }) => (
    <div>
        <h2 className="flex items-center gap-2 text-xl font-bold text-white">
            <span className="text-cyan-300">{icon}</span>
            {title}
        </h2>

        {subtitle && (
            <p className="mt-1 text-sm text-slate-400">
                {subtitle}
            </p>
        )}
    </div>
);

// =====================================================
// INFORMATION ITEM
// =====================================================

const InfoItem = ({ label, value }) => (
    <div className="rounded-xl border border-white/10 bg-black/20 p-4">
        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            {label}
        </p>

        <p className="mt-2 break-words text-sm font-semibold text-slate-200">
            {value || "Not provided"}
        </p>
    </div>
);

export default AdminDashboard;

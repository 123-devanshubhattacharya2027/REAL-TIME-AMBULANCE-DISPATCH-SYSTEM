
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import {
  Activity,
  Siren,
  Radio,
  UserRound,
  Ambulance,
  HeartPulse,
  Cross,
  Mail,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  Loader2,
  Info,
  Phone,
  FileText,
  Upload,
  CheckCircle2,
  ShieldCheck,
  CarFront,
  X,
  Sparkles,
  ClipboardCheck,
} from "lucide-react";

import API from "../../api/axios";
import registerBg from "../../assets/register-bg.jpg";

const journeySteps = [
  {
    number: "01",
    title: "Connect",
    description: "Join the LifeLine network",
    icon: UserRound,
  },
  {
    number: "02",
    title: "Request",
    description: "Request emergency assistance",
    icon: Radio,
  },
  {
    number: "03",
    title: "Respond",
    description: "Ambulances get moving",
    icon: Ambulance,
  },
  {
    number: "04",
    title: "Reach care",
    description: "Connect with medical help",
    icon: HeartPulse,
  },
];

const documentFields = [
  {
    name: "drivingLicense",
    label: "Driving License",
    description: "Upload a valid driving license",
    icon: ShieldCheck,
  },
  {
    name: "identityProof",
    label: "Identity Proof",
    description: "Aadhaar, passport or other identity proof",
    icon: UserRound,
  },
  {
    name: "vehicleRegistration",
    label: "Vehicle Registration",
    description: "Upload the ambulance registration document",
    icon: CarFront,
  },
  {
    name: "insurance",
    label: "Vehicle Insurance",
    description: "Upload valid insurance documentation",
    icon: FileText,
  },
];

const initialUserForm = {
  name: "",
  email: "",
  password: "",
};

const initialDriverForm = {
  name: "",
  email: "",
  phone: "",
  vehicleNumber: "",
  vehicleModel: "",
  vehicleType: "BLS",
};

const inputClass =
  "w-full rounded-xl border border-white/10 bg-[#061522]/80 px-4 py-3.5 text-sm text-white outline-none transition duration-300 placeholder:text-slate-500 hover:border-cyan-400/30 focus:border-cyan-400 focus:ring-4 focus:ring-cyan-400/10";

const labelClass =
  "mb-2 block text-xs font-bold tracking-wide text-slate-200";

function FormField({
  label,
  name,
  value,
  onChange,
  placeholder,
  type = "text",
  icon: Icon,
  required = true,
  ...props
}) {
  return (
    <div>
      <label htmlFor={name} className={labelClass}>
        {label}
      </label>

      <div className="relative">
        {Icon && (
          <Icon
            size={17}
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-cyan-400/70"
          />
        )}

        <input
          id={name}
          name={name}
          type={type}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          required={required}
          className={`${inputClass} ${Icon ? "pl-11" : ""}`}
          {...props}
        />
      </div>
    </div>
  );
}

export default function Register() {
  const navigate = useNavigate();

  const [mode, setMode] = useState("user");

  const [userForm, setUserForm] = useState(initialUserForm);

  const [driverForm, setDriverForm] = useState(initialDriverForm);

  const [documents, setDocuments] = useState({
    drivingLicense: null,
    identityProof: null,
    vehicleRegistration: null,
    insurance: null,
  });

  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);

  const [error, setError] = useState("");

  const [success, setSuccess] = useState("");

  const [submittedApplicationId, setSubmittedApplicationId] =
    useState("");

  const handleUserChange = (e) => {
    setUserForm((prev) => ({
      ...prev,
      [e.target.name]: e.target.value,
    }));
  };

  const handleDriverChange = (e) => {
    setDriverForm((prev) => ({
      ...prev,
      [e.target.name]: e.target.value,
    }));
  };

  const handleModeChange = (nextMode) => {
    setMode(nextMode);
    setError("");
    setSuccess("");
    setSubmittedApplicationId("");
  };

  // ==========================================
  // PATIENT / FAMILY REGISTRATION
  // ==========================================

  const handleRegister = async (e) => {
    e.preventDefault();

    setError("");
    setSuccess("");

    const name = userForm.name.trim();
    const email = userForm.email.trim().toLowerCase();

    if (name.length < 3) {
      setError("Full name must contain at least 3 characters.");
      return;
    }

    if (userForm.password.length < 6) {
      setError("Password must contain at least 6 characters.");
      return;
    }

    if (userForm.password.length > 128) {
      setError("Password cannot exceed 128 characters.");
      return;
    }

    setLoading(true);

    try {
      const { data } = await API.post("/auth/register", {
        name,
        email,
        password: userForm.password,
        role: "USER",
      });

      setSuccess(
        data?.message || "Your account has been created successfully."
      );

      setTimeout(() => {
        navigate("/login", {
          replace: true,
          state: {
            message: "Registration successful. Please sign in.",
          },
        });
      }, 1200);
    } catch (err) {
      setError(
        err.response?.data?.message ||
        err.message ||
        "Unable to create your account. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  // ==========================================
  // DRIVER APPLICATION
  // ==========================================

  const handleDocumentChange = (e) => {
    const { name, files } = e.target;

    const file = files?.[0];

    if (!file) return;

    const allowedTypes = [
      "application/pdf",
      "image/jpeg",
      "image/png",
      "image/webp",
    ];

    if (!allowedTypes.includes(file.type)) {
      setError("Only PDF, JPG, PNG and WEBP files are allowed.");
      e.target.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError("Each document must be smaller than 5 MB.");
      e.target.value = "";
      return;
    }

    setError("");

    setDocuments((prev) => ({
      ...prev,
      [name]: file,
    }));
  };

  const removeDocument = (name) => {
    setDocuments((prev) => ({
      ...prev,
      [name]: null,
    }));
  };

  const handleDriverApplication = async (e) => {
    e.preventDefault();

    setError("");
    setSuccess("");
    setSubmittedApplicationId("");

    const name = driverForm.name.trim();
    const email = driverForm.email.trim().toLowerCase();
    const phone = driverForm.phone.trim();
    const vehicleNumber = driverForm.vehicleNumber.trim().toUpperCase();
    const vehicleModel = driverForm.vehicleModel.trim();

    if (name.length < 3) {
      setError("Please enter your complete name.");
      return;
    }

    if (!/^[6-9]\d{9}$/.test(phone)) {
      setError("Enter a valid 10-digit Indian mobile number.");
      return;
    }

    if (!vehicleNumber) {
      setError("Please enter your ambulance registration number.");
      return;
    }

    if (!vehicleModel) {
      setError("Please enter your ambulance model.");
      return;
    }

    const missingDocument = documentFields.find(
      (item) => !documents[item.name]
    );

    if (missingDocument) {
      setError(`Please upload ${missingDocument.label}.`);
      return;
    }

    const formData = new FormData();

    formData.append("name", name);
    formData.append("email", email);
    formData.append("phone", phone);
    formData.append("vehicleNumber", vehicleNumber);
    formData.append("vehicleModel", vehicleModel);
    formData.append("vehicleType", driverForm.vehicleType);

    documentFields.forEach((item) => {
      formData.append(item.name, documents[item.name]);
    });

    setLoading(true);

    try {
      const { data } = await API.post(
        "/driver-applications",
        formData,
        {
          headers: {
            "Content-Type": "multipart/form-data",
          },
        }
      );

      setSubmittedApplicationId(
        data?.data?.applicationId || ""
      );

      setSuccess(
        data?.message ||
        "Your driver application has been submitted successfully."
      );

      setDriverForm(initialDriverForm);

      setDocuments({
        drivingLicense: null,
        identityProof: null,
        vehicleRegistration: null,
        insurance: null,
      });

      e.target.reset();
    } catch (err) {
      setError(
        err.response?.data?.message ||
        err.message ||
        "Unable to submit your application. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  const uploadedCount = Object.values(documents).filter(Boolean).length;

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#04111d] text-white">

      {/* ======================================
          CINEMATIC BACKGROUND
      ====================================== */}

      <div
        className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-30"
        style={{
          backgroundImage: `url(${registerBg})`,
        }}
      />

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#04111d]/90 via-[#061a2a]/90 to-[#020914]/95" />

      <div className="pointer-events-none absolute -left-40 top-40 h-96 w-96 animate-pulse rounded-full bg-cyan-500/15 blur-[130px]" />

      <div className="pointer-events-none absolute -right-40 bottom-20 h-96 w-96 animate-pulse rounded-full bg-blue-500/15 blur-[130px]" />

      <div
        className="pointer-events-none absolute inset-0 opacity-[0.04]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />

      {/* ======================================
          HEADER
      ====================================== */}

      <header className="relative z-10 flex items-center justify-between border-b border-white/[0.07] px-6 py-5 backdrop-blur-xl sm:px-10 lg:px-14">

        <Link to="/login" className="group flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-400 text-[#041522] shadow-lg shadow-cyan-400/20 transition duration-300 group-hover:rotate-6 group-hover:scale-110">
            <Siren size={26} />
          </div>

          <div>
            <h1 className="text-xl font-black tracking-[0.17em]">
              LIFELINE
            </h1>

            <p className="mt-1 text-[9px] font-bold tracking-[0.28em] text-cyan-300">
              EMERGENCY RESPONSE NETWORK
            </p>
          </div>
        </Link>

        <div className="hidden items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/[0.07] px-4 py-2.5 text-[10px] font-bold tracking-wider text-emerald-300 sm:flex">
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
          NETWORK ONLINE
        </div>
      </header>

      {/* ======================================
          MAIN LAYOUT
      ====================================== */}

      <section className="relative z-10 mx-auto grid max-w-[1500px] grid-cols-1 items-start gap-10 px-5 py-10 sm:px-8 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16 lg:px-14 lg:py-16">

        {/* ======================================
            LEFT HERO
        ====================================== */}

        <div className="mx-auto w-full max-w-xl lg:sticky lg:top-10">

          <div className="mb-8 inline-flex items-center gap-3 rounded-full border border-cyan-400/20 bg-cyan-400/[0.07] px-5 py-3 text-[10px] font-black tracking-[0.17em] text-cyan-300 backdrop-blur-xl">
            <Sparkles size={15} />
            A SMARTER WAY TO REACH EMERGENCY CARE
          </div>

          <h2 className="text-5xl font-black leading-[1.08] tracking-tight sm:text-6xl lg:text-[66px]">
            Every second
            <br />
            matters.
            <br />
            <span className="bg-gradient-to-r from-cyan-300 via-cyan-400 to-blue-400 bg-clip-text text-transparent">
              Every life counts.
            </span>
          </h2>

          <p className="mt-7 max-w-lg text-sm leading-8 text-slate-300 sm:text-base">
            Connect with an intelligent emergency response
            network that brings patients, ambulance teams
            and medical assistance closer together.
          </p>

          {/* JOURNEY */}

          <div className="mb-5 mt-10 text-[10px] font-black tracking-[0.25em] text-cyan-300">
            HOW LIFELINE WORKS
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">

            {journeySteps.map((step) => {
              const Icon = step.icon;

              return (
                <div
                  key={step.number}
                  className="group rounded-2xl border border-white/[0.09] bg-white/[0.035] p-5 backdrop-blur-xl transition duration-300 hover:-translate-y-1 hover:border-cyan-400/40 hover:bg-cyan-400/[0.06]"
                >
                  <div className="mb-4 flex items-center justify-between">
                    <span className="text-xs font-black text-cyan-400">
                      {step.number}
                    </span>

                    <Icon
                      size={21}
                      className="text-cyan-300 transition duration-300 group-hover:scale-125"
                    />
                  </div>

                  <h3 className="font-bold">{step.title}</h3>

                  <p className="mt-1 text-xs text-slate-400">
                    {step.description}
                  </p>
                </div>
              );
            })}

          </div>

          {/* NETWORK CARD */}

          <div className="mt-5 flex items-center gap-4 rounded-2xl border border-cyan-400/20 bg-cyan-400/[0.06] p-5 backdrop-blur-xl">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-cyan-400/15 text-cyan-300">
              <Cross size={26} />
            </div>

            <div>
              <h3 className="text-sm font-bold">
                One network. Every response.
              </h3>

              <p className="mt-1 text-xs text-slate-400">
                Patients · Ambulance crews · Hospitals
              </p>
            </div>
          </div>

          {/* TRUST INDICATORS */}

          <div className="mt-6 flex flex-wrap gap-5 text-[10px] font-semibold text-slate-400">
            <span className="flex items-center gap-2">
              <ShieldCheck size={15} className="text-emerald-400" />
              Secure onboarding
            </span>

            <span className="flex items-center gap-2">
              <Activity size={15} className="text-cyan-400" />
              Smart dispatch
            </span>
          </div>
        </div>

        {/* ======================================
            RIGHT REGISTRATION PANEL
        ====================================== */}

        <div className="mx-auto w-full max-w-[650px]">

          <div className="overflow-hidden rounded-[30px] border border-white/[0.12] bg-[#071a29]/90 shadow-2xl shadow-black/50 backdrop-blur-2xl">

            {/* TOP ACCENT */}

            <div className="h-1.5 w-full bg-gradient-to-r from-cyan-400 via-blue-400 to-emerald-400" />

            <div className="p-6 sm:p-9">

              <Link
                to="/login"
                className="mb-7 inline-flex items-center gap-2 text-xs text-slate-400 transition hover:text-cyan-300"
              >
                <ArrowLeft size={15} />
                Back to sign in
              </Link>

              <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-400/20 bg-cyan-400/10 text-cyan-300">
                <Activity size={25} />
              </div>

              <p className="text-[10px] font-black tracking-[0.25em] text-cyan-400">
                JOIN THE LIFELINE NETWORK
              </p>

              <h2 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">
                Become a part of us.
              </h2>

              <p className="mt-3 text-sm leading-6 text-slate-400">
                Choose how you want to join the emergency
                response network.
              </p>

              {/* ======================================
                  MODE SELECTOR
              ====================================== */}

              <div className="mt-8 grid grid-cols-2 gap-3 rounded-2xl border border-white/[0.08] bg-[#020e19] p-2">

                <button
                  type="button"
                  onClick={() => handleModeChange("user")}
                  className={`flex items-center justify-center gap-2 rounded-xl px-3 py-4 text-xs font-bold transition duration-300 ${mode === "user"
                      ? "bg-cyan-400 text-[#041522] shadow-lg shadow-cyan-400/20"
                      : "text-slate-400 hover:bg-white/[0.05] hover:text-white"
                    }`}
                >
                  <UserRound size={17} />
                  Patient / Family
                </button>

                <button
                  type="button"
                  onClick={() => handleModeChange("driver")}
                  className={`flex items-center justify-center gap-2 rounded-xl px-3 py-4 text-xs font-bold transition duration-300 ${mode === "driver"
                      ? "bg-cyan-400 text-[#041522] shadow-lg shadow-cyan-400/20"
                      : "text-slate-400 hover:bg-white/[0.05] hover:text-white"
                    }`}
                >
                  <Ambulance size={17} />
                  Join as Driver
                </button>

              </div>

              {/* ======================================
                  ERROR MESSAGE
              ====================================== */}

              {error && (
                <div className="mt-6 flex items-start gap-3 rounded-xl border border-red-400/25 bg-red-500/[0.08] p-4 text-sm text-red-300">
                  <AlertCircle size={18} className="mt-0.5 shrink-0" />
                  <span>{error}</span>

                  <button
                    type="button"
                    onClick={() => setError("")}
                    className="ml-auto text-red-300 hover:text-white"
                  >
                    <X size={16} />
                  </button>
                </div>
              )}

              {/* ======================================
                  SUCCESS MESSAGE
              ====================================== */}

              {success && (
                <div className="mt-6 rounded-2xl border border-emerald-400/25 bg-emerald-400/[0.07] p-5">

                  <div className="flex items-center gap-3 text-emerald-300">
                    <CheckCircle2 size={23} />

                    <h3 className="font-bold">
                      {mode === "driver"
                        ? "Application submitted"
                        : "Account created"}
                    </h3>
                  </div>

                  <p className="mt-3 text-sm leading-6 text-slate-300">
                    {success}
                  </p>

                  {submittedApplicationId && (
                    <p className="mt-3 break-all rounded-lg bg-black/20 p-3 text-xs text-slate-300">
                      Application ID: {submittedApplicationId}
                    </p>
                  )}

                  {mode === "driver" && (
                    <div className="mt-4 rounded-xl border border-cyan-400/20 bg-cyan-400/[0.05] p-4 text-xs leading-6 text-slate-300">
                      Your application will be reviewed by the
                      LifeLine administrator. Your driver login
                      credentials will be sent to your registered
                      email after approval.
                    </div>
                  )}

                  {mode === "user" && (
                    <button
                      type="button"
                      onClick={() => navigate("/login")}
                      className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 py-3 font-bold text-[#041522] transition hover:bg-emerald-300"
                    >
                      Continue to login
                      <ArrowRight size={17} />
                    </button>
                  )}
                </div>
              )}

              {/* ======================================
                  USER REGISTRATION FORM
              ====================================== */}

              {mode === "user" && !success && (
                <form
                  onSubmit={handleRegister}
                  className="mt-7 space-y-5"
                >

                  <div>
                    <FormField
                      label="Full name"
                      name="name"
                      value={userForm.name}
                      onChange={handleUserChange}
                      placeholder="Enter your full name"
                      icon={UserRound}
                      autoComplete="name"
                      minLength={3}
                      maxLength={100}
                    />
                  </div>

                  <div>
                    <FormField
                      label="Email address"
                      name="email"
                      type="email"
                      value={userForm.email}
                      onChange={handleUserChange}
                      placeholder="you@example.com"
                      icon={Mail}
                      autoComplete="email"
                      maxLength={254}
                    />
                  </div>

                  <div>
                    <label htmlFor="password" className={labelClass}>
                      Create password
                    </label>

                    <div className="relative">
                      <Lock
                        size={17}
                        className="absolute left-4 top-1/2 -translate-y-1/2 text-cyan-400/70"
                      />

                      <input
                        id="password"
                        type={showPassword ? "text" : "password"}
                        name="password"
                        value={userForm.password}
                        onChange={handleUserChange}
                        placeholder="Create a strong password"
                        autoComplete="new-password"
                        minLength={6}
                        maxLength={128}
                        required
                        className={`${inputClass} pl-11 pr-12`}
                      />

                      <button
                        type="button"
                        onClick={() =>
                          setShowPassword((prev) => !prev)
                        }
                        aria-label="Toggle password visibility"
                        className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 transition hover:text-cyan-300"
                      >
                        {showPassword ? (
                          <EyeOff size={17} />
                        ) : (
                          <Eye size={17} />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 rounded-xl border border-cyan-400/15 bg-cyan-400/[0.05] p-4">
                    <Info
                      size={17}
                      className="mt-0.5 shrink-0 text-cyan-300"
                    />

                    <p className="text-xs leading-5 text-slate-400">
                      Patient and family accounts can be created
                      directly. Driver accounts require administrator
                      verification and approval.
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="group flex w-full items-center justify-center gap-3 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-400 py-4 text-sm font-black text-[#041522] shadow-lg shadow-cyan-400/10 transition duration-300 hover:-translate-y-0.5 hover:shadow-cyan-400/25 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {loading ? (
                      <>
                        <Loader2 size={18} className="animate-spin" />
                        Creating account...
                      </>
                    ) : (
                      <>
                        Create user account
                        <ArrowRight
                          size={18}
                          className="transition group-hover:translate-x-1"
                        />
                      </>
                    )}
                  </button>
                </form>
              )}

              {/* ======================================
                  DRIVER APPLICATION FORM
              ====================================== */}

              {mode === "driver" && !success && (
                <form
                  onSubmit={handleDriverApplication}
                  className="mt-7 space-y-7"
                >

                  {/* DRIVER INTRO */}

                  <div className="rounded-2xl border border-cyan-400/20 bg-gradient-to-br from-cyan-400/[0.09] to-blue-500/[0.04] p-5">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-400/15 text-cyan-300">
                        <Ambulance size={23} />
                      </div>

                      <div>
                        <h3 className="text-sm font-bold">
                          Driver onboarding
                        </h3>

                        <p className="mt-1 text-xs text-slate-400">
                          Submit your details for verification.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* PERSONAL DETAILS */}

                  <div>
                    <div className="mb-4 flex items-center gap-2">
                      <UserRound size={17} className="text-cyan-400" />

                      <h3 className="text-sm font-black">
                        Personal information
                      </h3>
                    </div>

                    <div className="space-y-4">

                      <FormField
                        label="Full name"
                        name="name"
                        value={driverForm.name}
                        onChange={handleDriverChange}
                        placeholder="Enter your full name"
                        icon={UserRound}
                        minLength={3}
                        maxLength={100}
                      />

                      <FormField
                        label="Email address"
                        name="email"
                        type="email"
                        value={driverForm.email}
                        onChange={handleDriverChange}
                        placeholder="Enter your email address"
                        icon={Mail}
                        maxLength={254}
                      />

                      <FormField
                        label="Mobile number"
                        name="phone"
                        type="tel"
                        value={driverForm.phone}
                        onChange={handleDriverChange}
                        placeholder="10-digit mobile number"
                        icon={Phone}
                        maxLength={10}
                        minLength={10}
                        pattern="[6-9][0-9]{9}"
                      />

                    </div>
                  </div>

                  {/* VEHICLE DETAILS */}

                  <div>
                    <div className="mb-4 flex items-center gap-2">
                      <CarFront size={17} className="text-cyan-400" />

                      <h3 className="text-sm font-black">
                        Ambulance information
                      </h3>
                    </div>

                    <div className="space-y-4">

                      <FormField
                        label="Vehicle registration number"
                        name="vehicleNumber"
                        value={driverForm.vehicleNumber}
                        onChange={handleDriverChange}
                        placeholder="Example: UP80AB1234"
                        icon={CarFront}
                        maxLength={20}
                      />

                      <FormField
                        label="Ambulance model"
                        name="vehicleModel"
                        value={driverForm.vehicleModel}
                        onChange={handleDriverChange}
                        placeholder="Example: Force Traveller"
                        icon={Ambulance}
                        maxLength={100}
                      />

                      <div>
                        <label
                          htmlFor="vehicleType"
                          className={labelClass}
                        >
                          Ambulance category
                        </label>

                        <select
                          id="vehicleType"
                          name="vehicleType"
                          value={driverForm.vehicleType}
                          onChange={handleDriverChange}
                          className={inputClass}
                          required
                        >
                          <option value="BLS" className="bg-[#061522]">
                            BLS – Basic Life Support
                          </option>

                          <option value="ALS" className="bg-[#061522]">
                            ALS – Advanced Life Support
                          </option>
                        </select>
                      </div>

                    </div>
                  </div>

                  {/* DOCUMENT UPLOADS */}

                  <div>
                    <div className="mb-4 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <FileText
                          size={17}
                          className="text-cyan-400"
                        />

                        <h3 className="text-sm font-black">
                          Required documents
                        </h3>
                      </div>

                      <span className="rounded-full border border-cyan-400/20 bg-cyan-400/[0.06] px-3 py-1.5 text-[10px] font-bold text-cyan-300">
                        {uploadedCount}/4 UPLOADED
                      </span>
                    </div>

                    <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-500"
                        style={{
                          width: `${(uploadedCount / 4) * 100}%`,
                        }}
                      />
                    </div>

                    <div className="space-y-3">
                      {documentFields.map((item) => {
                        const Icon = item.icon;
                        const file = documents[item.name];

                        return (
                          <div
                            key={item.name}
                            className={`rounded-2xl border p-4 transition duration-300 ${file
                                ? "border-emerald-400/30 bg-emerald-400/[0.05]"
                                : "border-white/[0.09] bg-white/[0.025] hover:border-cyan-400/30"
                              }`}
                          >
                            <div className="flex items-center gap-3">

                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-400/10 text-cyan-300">
                                <Icon size={19} />
                              </div>

                              <div className="min-w-0 flex-1">
                                <h4 className="text-xs font-bold">
                                  {item.label}
                                </h4>

                                <p className="mt-1 text-[10px] text-slate-400">
                                  {file
                                    ? file.name
                                    : item.description}
                                </p>
                              </div>

                              {file ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    removeDocument(item.name)
                                  }
                                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-red-400/20 text-red-300 transition hover:bg-red-400/10"
                                  aria-label={`Remove ${item.label}`}
                                >
                                  <X size={16} />
                                </button>
                              ) : (
                                <label className="flex shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-cyan-400/25 bg-cyan-400/[0.07] px-3 py-2.5 text-[10px] font-bold text-cyan-300 transition hover:bg-cyan-400/15">
                                  <Upload size={14} />
                                  Upload

                                  <input
                                    type="file"
                                    name={item.name}
                                    accept=".pdf,.jpg,.jpeg,.png,.webp"
                                    onChange={handleDocumentChange}
                                    className="hidden"
                                  />
                                </label>
                              )}
                            </div>

                            {file && (
                              <div className="mt-3 flex items-center gap-2 text-[10px] text-emerald-300">
                                <CheckCircle2 size={13} />
                                Document selected
                                <span className="text-slate-500">
                                  {(file.size / (1024 * 1024)).toFixed(2)} MB
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <p className="mt-3 text-[10px] leading-5 text-slate-500">
                      Accepted formats: PDF, JPG, PNG and WEBP.
                      Maximum size: 5 MB per document.
                    </p>
                  </div>

                  {/* APPROVAL INFORMATION */}

                  <div className="rounded-2xl border border-amber-400/20 bg-amber-400/[0.045] p-4">
                    <div className="flex items-start gap-3">
                      <ClipboardCheck
                        size={19}
                        className="mt-0.5 shrink-0 text-amber-300"
                      />

                      <div>
                        <h4 className="text-xs font-bold text-amber-200">
                          Admin verification required
                        </h4>

                        <p className="mt-2 text-xs leading-6 text-slate-400">
                          Your documents will be reviewed by a
                          LifeLine administrator. Your driver
                          account will only be created after
                          successful approval. Login credentials
                          will be sent to your registered email.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* SUBMIT */}

                  <button
                    type="submit"
                    disabled={loading}
                    className="group flex w-full items-center justify-center gap-3 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-400 py-4 text-sm font-black text-[#041522] shadow-lg shadow-cyan-400/10 transition duration-300 hover:-translate-y-0.5 hover:shadow-cyan-400/25 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {loading ? (
                      <>
                        <Loader2 size={18} className="animate-spin" />
                        Submitting application...
                      </>
                    ) : (
                      <>
                        Submit driver application
                        <ArrowRight
                          size={18}
                          className="transition group-hover:translate-x-1"
                        />
                      </>
                    )}
                  </button>

                </form>
              )}

              {/* ======================================
                  FOOTER
              ====================================== */}

              <div className="mt-8 border-t border-white/[0.08] pt-6 text-center text-xs text-slate-400">
                Already registered?{" "}

                <Link
                  to="/login"
                  className="font-bold text-cyan-300 transition hover:text-cyan-200"
                >
                  Sign in
                </Link>
              </div>

              <div className="mt-5 flex items-center justify-center gap-2 text-[9px] font-semibold tracking-wider text-slate-600">
                <ShieldCheck size={13} />
                LIFELINE SECURE ONBOARDING
              </div>

            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

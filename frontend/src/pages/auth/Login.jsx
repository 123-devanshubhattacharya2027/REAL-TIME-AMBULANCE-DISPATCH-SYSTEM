
import { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";

import {
  Activity,
  Siren,
  Radio,
  UserRound,
  Ambulance,
  HeartPulse,
  ShieldCheck,
  Mail,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  Loader2,
  ArrowRight,
  ArrowLeft,
  Cross,
} from "lucide-react";

import API from "../../api/axios";
import {
  connectSocket,
  disconnectSocket,
} from "../../api/socket";

import loginBg from "../../assets/login-bg.jpg";

const roles = [
  {
    value: "USER",
    label: "Patient / Family",
    description: "Request emergency ambulance assistance",
    icon: UserRound,
  },
  {
    value: "DRIVER",
    label: "Ambulance Crew",
    description: "Manage ambulance assignments",
    icon: Ambulance,
  },
  {
    value: "ADMIN",
    label: "Dispatch Control",
    description: "Manage emergency operations",
    icon: ShieldCheck,
  },
];

const journeySteps = [
  {
    number: "01",
    title: "Locate",
    description: "Find nearby help",
    icon: Radio,
  },
  {
    number: "02",
    title: "Respond",
    description: "Ambulance gets moving",
    icon: Ambulance,
  },
  {
    number: "03",
    title: "Reach care",
    description: "Connect with hospitals",
    icon: HeartPulse,
  },
];

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();

  const [role, setRole] = useState("USER");

  const [form, setForm] = useState({
    email: "",
    password: "",
  });

  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState(
    location.state?.message || ""
  );

  const handleChange = (e) => {
    setForm((prev) => ({
      ...prev,
      [e.target.name]: e.target.value,
    }));
  };

  const handleLogin = async (e) => {
    e.preventDefault();

    setError("");
    setSuccess("");
    setLoading(true);

    try {
      const { data } = await API.post("/auth/login", {
        email: form.email.trim().toLowerCase(),
        password: form.password,
        role,
      });

      const token = data?.token;
      const user = data?.user;

      if (!token || !user?.role) {
        throw new Error(
          "The server returned an incomplete login response."
        );
      }

      if (user.role !== role) {
        throw new Error(
          `This account is registered as ${user.role}. Select the matching workspace.`
        );
      }

      // Disconnect any previous socket.
      disconnectSocket();

      // Store authentication details.
      localStorage.setItem("token", token);
      localStorage.setItem("user", JSON.stringify(user));

      // Connect Socket.IO using the stored JWT.
      connectSocket();

      // Redirect according to account role.
      if (user.role === "ADMIN") {
        navigate("/admin", { replace: true });
      } else if (user.role === "DRIVER") {
        navigate("/driver", { replace: true });
      } else if (user.role === "USER") {
        navigate("/user", { replace: true });
      } else {
        throw new Error("Unsupported account role.");
      }
    } catch (err) {
      setError(
        err.response?.data?.message ||
        err.message ||
        "Unable to sign in. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="cinema-page relative min-h-screen overflow-hidden bg-[#041321] text-white">

      {/* Cinematic background */}
      <div
        className="cinema-background"
        style={{
          backgroundImage: `url(${loginBg})`,
        }}
      />

      {/* Dark cinematic overlay */}
      <div className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-b from-[#061522]/30 via-[#061522]/20 to-[#020b14]/80" />

      {/* Ambient cyan lighting */}
      <div className="cinema-glow pointer-events-none absolute -left-40 top-20 -z-10 h-[450px] w-[450px] rounded-full bg-cyan-500/15 blur-[140px]" />

      <div className="cinema-glow pointer-events-none absolute -right-40 bottom-0 -z-10 h-[450px] w-[450px] rounded-full bg-blue-500/15 blur-[140px]" />

      {/* Subtle grid */}
      <div
        className="pointer-events-none absolute inset-0 -z-10 opacity-[0.035]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)",
          backgroundSize: "50px 50px",
        }}
      />

      {/* HEADER */}
      <header className="cinema-header relative z-10 flex items-center justify-between px-6 py-6 sm:px-10 lg:px-12">

        <Link to="/login" className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-cyan-400 text-[#06202c] shadow-lg shadow-cyan-400/30">
            <Siren size={27} />
          </div>

          <div>
            <h1 className="text-xl font-extrabold tracking-[0.15em]">
              LIFELINE <span className="text-cyan-400">AI</span>
            </h1>

            <p className="mt-1 text-[9px] font-bold tracking-[0.28em] text-cyan-100/80">
              EMERGENCY NETWORK
            </p>
          </div>
        </Link>

        <div className="hidden items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-5 py-2.5 text-xs font-semibold text-emerald-100 backdrop-blur-xl sm:flex">
          <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_12px_#34d399]" />
          EMERGENCY RESPONSE NETWORK
        </div>
      </header>

      {/* MAIN CONTENT */}
      <section className="relative z-10 mx-auto grid min-h-[calc(100vh-100px)] max-w-[1450px] grid-cols-1 items-center gap-12 px-6 pb-12 pt-5 sm:px-10 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16 lg:px-16">

        {/* LEFT HERO */}
        <div className="cinema-hero mx-auto w-full max-w-2xl py-8 lg:py-0">

          <div className="mb-9 inline-flex items-center gap-3 rounded-full border border-white/20 bg-[#061522]/65 px-5 py-3 text-xs font-bold text-white shadow-xl backdrop-blur-xl">
            <Radio size={16} className="text-cyan-400" />
            A NEW WAY TO REACH CARE
          </div>

          <h2 className="max-w-2xl text-5xl font-extrabold leading-[1.12] tracking-tight sm:text-6xl lg:text-[65px]">
            One connection.
            <br />
            One response.
            <br />
            <span className="text-cyan-400">
              A step closer to care.
            </span>
          </h2>

          <p className="mt-7 max-w-xl text-base leading-7 text-slate-200 sm:text-lg">
            Join LifeLine AI and become part of an intelligent
            emergency response network connecting patients,
            ambulance crews and hospitals.
          </p>

          {/* Journey heading */}
          <div className="mb-4 mt-10 text-xs font-extrabold tracking-[0.2em] text-cyan-300">
            YOUR CONNECTION TO EMERGENCY CARE
          </div>

          {/* Journey cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {journeySteps.map((step) => {
              const Icon = step.icon;

              return (
                <div
                  key={step.number}
                  className="cinema-step group rounded-2xl border border-cyan-100/20 bg-[#061522]/70 p-4 shadow-xl backdrop-blur-xl transition duration-300 hover:-translate-y-1 hover:border-cyan-400/60 hover:bg-cyan-400/10"
                >
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-sm font-extrabold text-cyan-400">
                      {step.number}
                    </span>

                    <Icon
                      size={23}
                      className="text-cyan-300 transition group-hover:scale-110"
                    />
                  </div>

                  <h3 className="font-bold">
                    {step.title}
                  </h3>

                  <p className="mt-1 text-xs text-slate-300">
                    {step.description}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Network banner */}
          <div className="cinema-step mt-5 flex items-center gap-4 rounded-2xl border border-white/20 bg-[#061522]/75 p-5 shadow-xl backdrop-blur-xl">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-cyan-400/15 text-cyan-400">
              <Cross size={27} />
            </div>

            <div>
              <h3 className="font-bold">
                More than a platform.
              </h3>

              <p className="mt-1 text-sm text-slate-300">
                A connected emergency response ecosystem.
              </p>
            </div>
          </div>
        </div>

        {/* RIGHT LOGIN CARD */}
        <div className="mx-auto w-full max-w-[465px]">

          <div className="cinema-card rounded-[28px] border border-cyan-100/25 bg-[#071625]/90 p-6 shadow-2xl shadow-black/50 backdrop-blur-2xl sm:p-8">

            {/* Register link */}
            <Link
              to="/register"
              className="mb-7 inline-flex items-center gap-2 text-xs text-slate-300 transition hover:text-cyan-400"
            >
              <ArrowLeft size={15} />
              Create an account
            </Link>

            {/* Logo */}
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-400/40 bg-cyan-400/10 text-cyan-400">
              <Activity size={26} />
            </div>

            <p className="text-xs font-extrabold tracking-[0.2em] text-cyan-400">
              SECURE ACCESS
            </p>

            <h2 className="mt-2 text-3xl font-bold tracking-tight">
              Welcome Back
            </h2>

            <p className="mt-3 text-sm leading-6 text-slate-300">
              Sign in to access your LifeLine account and
              connect with emergency care.
            </p>

            {/* Success */}
            {success && (
              <div className="mt-5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">
                {success}
              </div>
            )}

            {/* Error */}
            {error && (
              <div className="mt-5 flex items-start gap-2 rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-300">
                <AlertCircle size={18} className="mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Workspace selection */}
            <div className="mb-6 mt-6">
              <label className="mb-3 block text-sm font-semibold text-slate-200">
                Select your workspace
              </label>

              <div className="grid grid-cols-3 gap-2">
                {roles.map((item) => {
                  const Icon = item.icon;
                  const selected = role === item.value;

                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => {
                        setRole(item.value);
                        setError("");
                      }}
                      className={`flex min-h-[76px] flex-col items-center justify-center gap-2 rounded-xl border p-2 text-center transition duration-200 ${selected
                          ? "border-cyan-400 bg-cyan-400/10 text-cyan-300 shadow-lg shadow-cyan-400/10"
                          : "border-white/10 bg-white/[0.04] text-slate-400 hover:border-white/30 hover:bg-white/[0.08]"
                        }`}
                    >
                      <Icon size={21} />

                      <span className="text-[10px] font-semibold leading-tight sm:text-[11px]">
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              <p className="mt-2 text-xs text-slate-400">
                {roles.find((item) => item.value === role)?.description}
              </p>
            </div>

            {/* Login form */}
            <form onSubmit={handleLogin} className="space-y-5">

              {/* Email */}
              <div>
                <label
                  htmlFor="email"
                  className="mb-2 block text-xs font-semibold"
                >
                  Email address
                </label>

                <div className="relative">
                  <Mail
                    size={17}
                    className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                  />

                  <input
                    id="email"
                    type="email"
                    name="email"
                    value={form.email}
                    onChange={handleChange}
                    placeholder="you@example.com"
                    autoComplete="email"
                    required
                    className="w-full rounded-xl border border-slate-500/50 bg-[#020d19]/85 py-3.5 pl-11 pr-4 text-sm text-white outline-none transition placeholder:text-slate-400 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/10"
                  />
                </div>
              </div>

              {/* Password */}
              <div>
                <label
                  htmlFor="password"
                  className="mb-2 block text-xs font-semibold"
                >
                  Password
                </label>

                <div className="relative">
                  <Lock
                    size={17}
                    className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                  />

                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    name="password"
                    value={form.password}
                    onChange={handleChange}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    required
                    className="w-full rounded-xl border border-slate-500/50 bg-[#020d19]/85 py-3.5 pl-11 pr-12 text-sm text-white outline-none transition placeholder:text-slate-400 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/10"
                  />

                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 transition hover:text-cyan-400"
                  >
                    {showPassword ? (
                      <EyeOff size={18} />
                    ) : (
                      <Eye size={18} />
                    )}
                  </button>
                </div>
              </div>

              {/* Submit */}
              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-3 rounded-xl bg-cyan-400 py-4 font-bold text-[#041522] shadow-lg shadow-cyan-400/15 transition hover:bg-cyan-300 hover:shadow-cyan-400/30 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 size={20} className="animate-spin" />
                    Signing in...
                  </>
                ) : (
                  <>
                    Sign In
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </form>

            {/* Register */}
            <div className="mt-7 border-t border-white/15 pt-6 text-center text-sm text-slate-300">
              Don't have an account?{" "}
              <Link
                to="/register"
                className="font-bold text-cyan-400 transition hover:text-cyan-300"
              >
                Create Account
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

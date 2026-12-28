
import User from "../models/User.js";
import Driver from "../models/Driver.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import asyncHandler from "express-async-handler";

// ==========================================
// ALLOWED DATABASE ROLES
// ==========================================

const ALLOWED_ROLES = ["USER", "DRIVER", "ADMIN"];

// ==========================================
// REGISTRATION VALIDATION
// ==========================================

const registerSchema = z.object({
  name: z.string().trim().min(3).max(100),
  email: z.string().trim().email().max(254),
  password: z.string().min(6).max(128),
  role: z.string().optional(),
});

// ==========================================
// LOGIN VALIDATION
// ==========================================

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
  role: z.string().optional(),
  workspace: z.string().optional(),
  accountType: z.string().optional(),
});

// ==========================================
// PASSWORD CHANGE VALIDATION
// ==========================================

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
});

// ==========================================
// WORKSPACE ROLE NORMALIZATION
// ==========================================

const normalizeRole = (value) => {
  if (!value) return null;

  const normalized = value.trim().toUpperCase();

  const roleAliases = {
    USER: "USER",
    PATIENT: "USER",
    "PATIENT / FAMILY": "USER",
    "PATIENT/FAMILY": "USER",

    DRIVER: "DRIVER",
    "AMBULANCE CREW": "DRIVER",
    AMBULANCE: "DRIVER",

    ADMIN: "ADMIN",
    "DISPATCH CONTROL": "ADMIN",
    DISPATCH: "ADMIN",
  };

  return roleAliases[normalized] || null;
};

// ==========================================
// PUBLIC USER REGISTRATION
// Only USER accounts can be created.
// ==========================================

export const register = asyncHandler(async (req, res) => {
  const result = registerSchema.safeParse(req.body);

  if (!result.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid registration details.",
      errors: result.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });
  }

  const { name, email, password, role } = result.data;

  if (role !== undefined && normalizeRole(role) !== "USER") {
    return res.status(403).json({
      success: false,
      message:
        "Public registration is only available for patients and family members.",
    });
  }

  const normalizedEmail = email.trim().toLowerCase();

  const existingUser = await User.findOne({
    email: normalizedEmail,
  });

  if (existingUser) {
    return res.status(409).json({
      success: false,
      message: "An account with this email already exists.",
    });
  }

  const hashedPassword = await bcrypt.hash(password, 12);

  let user;

  try {
    user = await User.create({
      name,
      email: normalizedEmail,
      password: hashedPassword,
      role: "USER",
      mustChangePassword: false,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists.",
      });
    }

    throw error;
  }

  return res.status(201).json({
    success: true,
    message: "Patient account registered successfully.",
    data: {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
  });
});

// ==========================================
// LOGIN CONTROLLER
// Only APPROVED drivers can log in.
// ==========================================

export const login = asyncHandler(async (req, res) => {
  const result = loginSchema.safeParse(req.body);

  if (!result.success) {
    return res.status(400).json({
      success: false,
      message: "Please provide a valid email and password.",
    });
  }

  const {
    email,
    password,
    role,
    workspace,
    accountType,
  } = result.data;

  // Validate JWT secret
  if (
    !process.env.JWT_SECRET ||
    process.env.JWT_SECRET.length < 32
  ) {
    throw new Error(
      "JWT_SECRET must contain at least 32 characters."
    );
  }

  // Normalize email
  const normalizedEmail = email.trim().toLowerCase();

  // Find user and include hidden password field
  const user = await User.findOne({
    email: normalizedEmail,
  }).select("+password");

  console.log("DRIVER LOGIN DIAGNOSTIC:", {
    emailFound: Boolean(user),
    role: user?.role,
    active: user?.isActive,
    passwordHashExists: Boolean(user?.password),
  });

  // IMPORTANT: Check user before accessing us
  // er.password
  if (!user) {
    return res.status(401).json({
      success: false,
      message: "Invalid email or password.",
    });
  }

  // Check whether account is active
  if (user.isActive === false) {
    return res.status(403).json({
      success: false,
      message:
        "Your account has been deactivated. Contact support.",
    });
  }

  // Compare entered password with stored bcrypt hash
  const isMatch = await bcrypt.compare(
    password,
    user.password
  );

  if (!isMatch) {
    return res.status(401).json({
      success: false,
      message: "Invalid email or password.",
    });
  }

  // Validate database role
  const actualRole = user.role;

  if (!ALLOWED_ROLES.includes(actualRole)) {
    return res.status(403).json({
      success: false,
      message: "Your account has an invalid access role.",
    });
  }

  // Validate selected workspace
  const selectedWorkspace = role || workspace || accountType;

  if (selectedWorkspace) {
    const requestedRole = normalizeRole(selectedWorkspace);

    if (!requestedRole) {
      return res.status(400).json({
        success: false,
        message: "Please select a valid account workspace.",
      });
    }

    if (requestedRole !== actualRole) {
      return res.status(403).json({
        success: false,
        message: `This account does not have ${requestedRole} access.`,
      });
    }
  }

  // ========================================
  // DRIVER APPROVAL VERIFICATION
  // ========================================

  let driverProfile = null;

  if (actualRole === "DRIVER") {
    driverProfile = await Driver.findOne({
      user: user._id,
    }).select(
      "approvalStatus availabilityStatus isOnDuty verificationNotes"
    );

    if (!driverProfile) {
      return res.status(403).json({
        success: false,
        message:
          "Driver profile not found. Contact the administrator.",
      });
    }

    if (driverProfile.approvalStatus === "PENDING") {
      return res.status(403).json({
        success: false,
        message:
          "Your driver application is awaiting admin approval.",
        approvalStatus: "PENDING",
      });
    }

    if (driverProfile.approvalStatus === "REJECTED") {
      return res.status(403).json({
        success: false,
        message: "Your driver application has been rejected.",
        approvalStatus: "REJECTED",
        verificationNotes:
          driverProfile.verificationNotes || "",
      });
    }

    if (driverProfile.approvalStatus === "SUSPENDED") {
      return res.status(403).json({
        success: false,
        message:
          "Your driver account is suspended. Contact the administrator.",
        approvalStatus: "SUSPENDED",
      });
    }

    if (driverProfile.approvalStatus !== "APPROVED") {
      return res.status(403).json({
        success: false,
        message:
          "Your driver account does not have valid approval status.",
      });
    }
  }

  // ========================================
  // JWT GENERATION
  // ========================================

  const token = jwt.sign(
    {
      id: user._id,
      role: actualRole,
    },
    process.env.JWT_SECRET,
    {
      expiresIn: process.env.JWT_EXPIRE || "1d",
    }
  );

  await User.updateOne(
    { _id: user._id },
    {
      $set: {
        lastLoginAt: new Date(),
      },
    }
  );

  // ========================================
  // LOGIN RESPONSE
  // ========================================

  return res.status(200).json({
    success: true,

    message: user.mustChangePassword
      ? "Login successful. Please change your temporary password."
      : "Login successful.",

    token,

    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      role: actualRole,
      mustChangePassword: user.mustChangePassword === true,
    },

    ...(driverProfile && {
      driver: {
        approvalStatus: driverProfile.approvalStatus,
        availabilityStatus: driverProfile.availabilityStatus,
        isOnDuty: driverProfile.isOnDuty,
        verificationNotes:
          driverProfile.verificationNotes || "",
      },
    }),
  });
});

// ==========================================
// CHANGE PASSWORD
// POST /api/auth/change-password
// ==========================================

export const changePassword = asyncHandler(async (req, res) => {
  const result = changePasswordSchema.safeParse(req.body);

  if (!result.success) {
    return res.status(400).json({
      success: false,
      message: "Provide a valid current and new password.",
      errors: result.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });
  }

  const { currentPassword, newPassword } = result.data;

  if (currentPassword === newPassword) {
    return res.status(400).json({
      success: false,
      message:
        "Your new password must be different from your current password.",
    });
  }

  const user = await User.findById(req.user._id).select(
    "+password"
  );

  if (!user || !user.isActive) {
    return res.status(404).json({
      success: false,
      message: "Active user account not found.",
    });
  }

  const isMatch = await bcrypt.compare(
    currentPassword,
    user.password
  );

  if (!isMatch) {
    return res.status(401).json({
      success: false,
      message: "Current password is incorrect.",
    });
  }

  user.password = await bcrypt.hash(newPassword, 12);
  user.mustChangePassword = false;

  await user.save();

  return res.status(200).json({
    success: true,
    message:
      "Password changed successfully. You can now access your dashboard.",
    mustChangePassword: false,
  });
});

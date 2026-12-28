
import mongoose from "mongoose";
import { USER_ROLES } from "../constants/enums.js";

// ==========================================
// USER SCHEMA
// ==========================================

const userSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: [true, "Name is required"],
            trim: true,
            minlength: 2,
            maxlength: 100,
        },

        email: {
            type: String,
            required: [true, "Email is required"],
            unique: true,
            lowercase: true,
            trim: true,
            match: [
                /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                "Please provide a valid email address",
            ],
        },

        password: {
            type: String,
            required: [true, "Password is required"],
            minlength: 6,
            select: false,
        },

        phone: {
            type: String,
            trim: true,
            default: "",
        },

        role: {
            type: String,
            enum: Object.values(USER_ROLES),
            default: USER_ROLES.USER,
            required: true,
        },

        isActive: {
            type: Boolean,
            default: true,
        },

        isEmailVerified: {
            type: Boolean,
            default: false,
        },

        // ======================================
        // FIRST LOGIN PASSWORD SECURITY
        // ======================================

        mustChangePassword: {
            type: Boolean,
            default: false,
        },

        lastLoginAt: {
            type: Date,
            default: null,
        },
    },
    {
        timestamps: true,
        versionKey: false,
    }
);

// ==========================================
// ADDITIONAL INDEX
// ==========================================

userSchema.index({
    role: 1,
    isActive: 1,
});

// ==========================================
// MODEL
// ==========================================

const User = mongoose.model("User", userSchema);

export default User;

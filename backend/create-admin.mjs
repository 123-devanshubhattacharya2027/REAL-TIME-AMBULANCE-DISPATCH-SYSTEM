
import "dotenv/config";

import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import readline from "node:readline";

import User from "./models/User.js";

const ADMIN_NAME = "Admin";
const ADMIN_EMAIL = "admin@gmail.com";
const EXPECTED_DATABASE = "lifeline";

function readHiddenPassword() {
    return new Promise((resolve, reject) => {
        const stdin = process.stdin;
        let password = "";

        if (!stdin.isTTY || !stdin.setRawMode) {
            reject(new Error("Run this script in an interactive terminal."));
            return;
        }

        console.log("Enter a new Admin password (input hidden):");

        stdin.setRawMode(true);
        stdin.resume();
        stdin.setEncoding("utf8");

        const cleanup = () => {
            stdin.setRawMode(false);
            stdin.pause();
            stdin.removeListener("data", onData);
        };

        const onData = (chunk) => {
            for (const char of chunk) {
                if (char === "\u0003") {
                    cleanup();
                    reject(new Error("Cancelled."));
                    return;
                }

                if (char === "\r" || char === "\n") {
                    cleanup();
                    console.log();
                    resolve(password);
                    return;
                }

                if (char === "\u007f" || char === "\b") {
                    password = password.slice(0, -1);
                } else if (char >= " ") {
                    password += char;
                }
            }
        };

        stdin.on("data", onData);
    });
}

async function createAdmin() {
    if (!process.env.MONGO_URI) {
        throw new Error("MONGO_URI is missing from backend/.env");
    }

    await mongoose.connect(process.env.MONGO_URI);

    const databaseName = mongoose.connection.name;

    console.log("Connected database:", databaseName);

    if (databaseName !== EXPECTED_DATABASE) {
        throw new Error(
            `Wrong database. Expected ${EXPECTED_DATABASE}, got ${databaseName}.`
        );
    }

    const existing = await User.findOne({
        email: ADMIN_EMAIL,
    }).select("name email role");

    if (existing) {
        throw new Error(
            `Account ${ADMIN_EMAIL} already exists with role ${existing.role}. No changes made.`
        );
    }

    const password = await readHiddenPassword();

    if (password.length < 12 || password.length > 128) {
        throw new Error("Password must contain 12–128 characters.");
    }

    const confirmation = await new Promise((resolve, reject) => {
        const rl = readline.createInterface({
            input: process.stdin,
            output: process.stdout,
        });

        rl.question("Type CREATE ADMIN to confirm: ", (answer) => {
            rl.close();
            resolve(answer);
        });
    });

    if (confirmation !== "CREATE ADMIN") {
        throw new Error("Confirmation did not match. No account created.");
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const admin = await User.create({
        name: ADMIN_NAME,
        email: ADMIN_EMAIL,
        password: passwordHash,
        role: "ADMIN",
        isActive: true,
    });

    console.log("\nAdmin account created successfully.");
    console.log("Database:", databaseName);
    console.log("Email:", admin.email);
    console.log("Role:", admin.role);
    console.log("User ID:", admin._id.toString());
    console.log("Password was securely hashed.");
}

try {
    await createAdmin();
} catch (error) {
    console.error("\nAdmin creation stopped:", error.message);
    process.exitCode = 1;
} finally {
    if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
    }
}

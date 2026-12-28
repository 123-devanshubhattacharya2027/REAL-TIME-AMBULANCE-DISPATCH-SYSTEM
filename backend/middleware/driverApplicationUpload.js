import multer from "multer";
import path from "path";
import fs from "fs";

const uploadDir = path.resolve("uploads/driver-applications");
fs.mkdirSync(uploadDir, { recursive: true });

const allowedTypes = new Set(["image/jpeg", "image/png", "application/pdf", "image/webp"]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}-${safeName}`);
  },
});

export const driverApplicationUpload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 3 },
  fileFilter: (_req, file, cb) => {
    if (!allowedTypes.has(file.mimetype)) return cb(new Error("Only PDF, JPG, PNG or WEBP documents are allowed"));
    cb(null, true);
  },
}).fields([
  { name: "drivingLicense", maxCount: 1 },
  { name: "identityProof", maxCount: 1 },
  { name: "profilePhoto", maxCount: 1 },
]);

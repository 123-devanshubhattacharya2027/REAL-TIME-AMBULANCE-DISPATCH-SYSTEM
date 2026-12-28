import mongoose from "mongoose";

const documentSchema = new mongoose.Schema({
  originalName: { type: String, required: true },
  filename: { type: String, required: true },
  path: { type: String, required: true },
  mimetype: { type: String, required: true },
  size: { type: Number, required: true },
}, { _id: false });

const driverApplicationSchema = new mongoose.Schema({
  fullName: { type: String, required: true, trim: true },
  email: { type: String, required: true, lowercase: true, trim: true },
  phone: { type: String, required: true, trim: true },
  address: { type: String, required: true, trim: true },
  licenseNumber: { type: String, required: true, uppercase: true, trim: true },
  vehicleNumber: { type: String, required: true, uppercase: true, trim: true },
  experienceYears: { type: Number, default: 0, min: 0 },
  documents: {
    drivingLicense: { type: documentSchema, required: true },
    identityProof: { type: documentSchema, required: true },
    profilePhoto: { type: documentSchema, required: true },
  },
  status: { type: String, enum: ["PENDING", "UNDER_REVIEW", "APPROVED", "REJECTED"], default: "PENDING", index: true },
  reviewNote: { type: String, default: "" },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  reviewedAt: Date,
  createdUser: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
}, { timestamps: true });

export default mongoose.model("DriverApplication", driverApplicationSchema);

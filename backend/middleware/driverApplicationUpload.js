
import multer from "multer";

const allowedMimeTypes = [
    "application/pdf",
    "image/jpeg",
    "image/png",
    "image/webp",
];

const upload = multer({
    storage: multer.memoryStorage(),

    limits: {
        fileSize: 5 * 1024 * 1024,
        files: 4,
        fields: 10,
        parts: 14,
    },

    fileFilter: (_req, file, callback) => {
        if (!allowedMimeTypes.includes(file.mimetype)) {
            return callback(
                new Error(
                    "Only PDF, JPG, PNG and WEBP documents are allowed."
                )
            );
        }

        callback(null, true);
    },
});

export const uploadDriverDocuments = upload.fields([
    { name: "drivingLicense", maxCount: 1 },
    { name: "identityProof", maxCount: 1 },
    { name: "vehicleRegistration", maxCount: 1 },
    { name: "insurance", maxCount: 1 },
]);


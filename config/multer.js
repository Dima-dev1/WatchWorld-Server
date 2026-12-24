import { randomUUID } from "crypto";
import multer from "multer";

// The type decides the extension, so an upload can never be saved as a web page.
const TYPES = {
  "image/avif": ".avif",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

const storage = multer.diskStorage({
  destination: "public/uploads/products",
  filename: (req, file, cb) => cb(null, `new-${randomUUID()}${TYPES[file.mimetype]}`),
});

export default multer({
  storage,
  limits: { fileSize: 3 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, file.mimetype in TYPES),
});

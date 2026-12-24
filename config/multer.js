import { randomUUID } from "crypto";
import { unlink } from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import multer from "multer";

// The type decides the extension, so an upload can never be saved as a web page.
const TYPES = {
  "image/avif": ".avif",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

const DIR = fileURLToPath(new URL("../public/uploads/products/", import.meta.url));
// Only names made below: the seed images never match, so they are never deleted.
const UPLOADED = /^\/uploads\/products\/(new-[0-9a-f-]+\.(?:avif|jpg|png|webp))$/;

/** Deletes an uploaded image. A failure is only logged: the change itself is already saved. */
export const removeUpload = async (image) => {
  const name = UPLOADED.exec(image ?? "")?.[1];
  if (!name) return;
  await unlink(path.join(DIR, name)).catch((err) => {
    if (err.code !== "ENOENT") console.error(err);
  });
};

const storage = multer.diskStorage({
  destination: DIR,
  filename: (req, file, cb) => cb(null, `new-${randomUUID()}${TYPES[file.mimetype]}`),
});

export default multer({
  storage,
  limits: { fileSize: 3 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const allowed = Object.hasOwn(TYPES, file.mimetype);
    // The route shows the form error.
    if (!allowed) req.refusedFile = true;
    cb(null, allowed);
  },
});

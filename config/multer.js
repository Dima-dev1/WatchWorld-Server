import multer from 'multer'
import path from 'path'
import { randomUUID } from 'crypto'
import { unlink } from 'fs/promises'
import { fileURLToPath } from 'url'

const uploadsDir = fileURLToPath(new URL('../public/uploads/products', import.meta.url))

// the extension comes from the type, so a file can never be saved as a web page
const extensions = {
    "image/avif": ".avif",
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp"
}

const storage = multer.diskStorage({
    destination: uploadsDir,
    filename: (req, file, cb) => {
        cb(null, "new-" + randomUUID() + extensions[file.mimetype])
    }
})

const fileFilter = (req, file, cb) => {
    const isAllowed = Object.hasOwn(extensions, file.mimetype)
    if (!isAllowed) req.refusedFile = true
    cb(null, isAllowed)
}

// deletes an uploaded image, never the original shop images (their names have no "new-")
export const removeUpload = async (image) => {
    const name = path.basename(image)
    if (!/^new-[0-9a-f-]+\.(avif|jpg|png|webp)$/.test(name)) return
    try {
        await unlink(path.join(uploadsDir, name))
    } catch (err) {
        if (err.code !== "ENOENT") console.error(err)
    }
}

const upload = multer({ storage, fileFilter, limits: { fileSize: 3 * 1024 * 1024, files: 1 } })
export default upload

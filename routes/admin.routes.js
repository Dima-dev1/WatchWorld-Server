import express from "express";
import upload, { removeUpload } from "../config/multer.js";
import { canManage, canViewAdmin } from "../middleware/auth.middleware.js";
import * as Orders from "../models/order.model.js";
import * as Product from "../models/product.model.js";

const router = express.Router();

router.use(canViewAdmin);

/* Products */

router.get("/", async (req, res) => {
  res.render("admin/dashboard", { products: await Product.getAll() });
});

/** The product fields of a form, or null when the title or price is wrong. */
function readProduct({ title, description, characteristics, price }) {
  const product = {
    title: String(title ?? "").trim(),
    description: String(description ?? "").trim(),
    characteristics: String(characteristics ?? "").trim(),
    price: Number(price),
  };
  return product.title && Number.isFinite(product.price) && product.price > 0 ? product : null;
}

const imageOf = (req) => (req.file ? `/uploads/products/${req.file.filename}` : null);
/** Deletes an uploaded image that nothing shows any more. */
const discard = async (image) => {
  if (image && !(await Product.isImageUsed(image))) await removeUpload(image);
};
const WRONG = "Enter a title and a price above 0. Images can be AVIF, JPEG, PNG or WebP, up to 3 MB.";

router.get("/products/create", canManage, (req, res) => {
  res.render("admin/product-form", { product: null, error: null });
});

router.post("/products/create", canManage, upload.single("image"), async (req, res) => {
  const product = readProduct(req.body);
  if (!product || req.refusedFile) {
    await discard(imageOf(req));
    return res.status(400).render("admin/product-form", { product: null, error: WRONG });
  }
  await Product.create({ ...product, image: imageOf(req) });
  res.redirect("/admin");
});

router.get("/products/:id/edit", canManage, async (req, res) => {
  const product = await Product.getById(req.params.id);
  if (!product) return res.redirect("/admin");
  res.render("admin/product-form", { product, error: null });
});

router.post("/products/:id/edit", canManage, upload.single("image"), async (req, res) => {
  const existing = await Product.getById(req.params.id);
  if (!existing) {
    await discard(imageOf(req));
    return res.redirect("/admin");
  }
  const product = readProduct(req.body);
  if (!product || req.refusedFile) {
    await discard(imageOf(req));
    return res.status(400).render("admin/product-form", { product: existing, error: WRONG });
  }
  await Product.update(existing.id, { ...product, image: imageOf(req) ?? existing.image });
  if (imageOf(req)) await discard(existing.image);
  res.redirect("/admin");
});

router.post("/products/:id/delete", canManage, async (req, res) => {
  const existing = await Product.getById(req.params.id);
  await Product.remove(req.params.id);
  await discard(existing?.image);
  res.redirect("/admin");
});

/* Orders */

const HIDDEN = "hidden in the demo";

router.get("/orders", async (req, res) => {
  const orders = await Orders.getAll();
  // The demo account is public, so it never receives customers' details.
  const shown = res.locals.canManage
    ? orders
    : orders.map((order) => ({
        ...order,
        first_name: "Customer",
        last_name: String(order.id),
        email: HIDDEN,
        phone: HIDDEN,
        address: HIDDEN,
      }));
  res.render("admin/orders", { orders: shown });
});

router.post("/orders/:id/status", canManage, async (req, res) => {
  const { status } = req.body;
  if (Orders.STATUSES.includes(status)) await Orders.setStatus(req.params.id, status);
  res.redirect("/admin/orders");
});

export default router;

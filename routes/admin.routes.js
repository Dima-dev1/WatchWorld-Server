import express from "express";
import * as Product from "../models/product.model.js";
import * as Orders from "../models/order.model.js";
import upload, { removeUpload } from "../config/multer.js";
import { canManage, canViewAdmin } from "../middleware/auth.middleware.js";

const router = express.Router();

router.use("/admin", canViewAdmin);

const WRONG_PRODUCT =
  "Enter a title and a price above 0. Images can be AVIF, JPEG, PNG or WebP, up to 3 MB.";

// the product fields of the form, or null if the title or price is wrong
const readProduct = (body) => {
  const title = String(body.title || "").trim();
  const description = String(body.description || "").trim();
  const characteristics = String(body.characteristics || "").trim();
  const price = Number(body.price);
  if (!title || !Number.isFinite(price) || price <= 0) return null;
  return { title, description, characteristics, price };
};

// deletes an uploaded image that nothing shows any more
const removeUnusedImage = async (image) => {
  if (image && !(await Product.isImageUsed(image))) await removeUpload(image);
};

router.get("/admin", async (req, res) => {
  try {
    const products = await Product.getAll();
    res.render("admin/dashboard", { products });
  } catch (err) {
    console.error(err);
    res.render("admin/dashboard", {
      products: [],
      error: "Failed to load products",
    });
  }
});

router.get("/admin/products/create", canManage, async (req, res) => {
  res.render("admin/product-form", { product: null, error: null });
});

router.get("/admin/products/:id/edit", canManage, async (req, res) => {
  try {
    const product = await Product.getById(req.params.id);
    if (!product) return res.redirect("/admin");
    res.render("admin/product-form", { product, error: null });
  } catch (err) {
    console.error(err);
    res.redirect("/admin");
  }
});

router.post(
  "/admin/products/create",
  canManage,
  upload.single("image"),
  async (req, res) => {
    let image = null;
    if (req.file) image = "/uploads/products/" + req.file.filename;

    try {
      const product = readProduct(req.body);
      if (!product || req.refusedFile) {
        await removeUnusedImage(image);
        return res.status(400).render("admin/product-form", {
          product: null,
          error: WRONG_PRODUCT,
        });
      }

      await Product.create({ ...product, image });
      res.redirect("/admin");
    } catch (err) {
      console.error(err);

      res.status(500).render("admin/product-form", {
        product: null,
        error: "Something went wrong while creating the product",
      });
    }
  },
);

router.post(
  "/admin/products/:id/edit",
  canManage,
  upload.single("image"),
  async (req, res) => {
    let newImage = null;
    if (req.file) newImage = "/uploads/products/" + req.file.filename;

    try {
      const existingProduct = await Product.getById(req.params.id);
      if (!existingProduct) {
        await removeUnusedImage(newImage);
        return res.redirect("/admin");
      }

      const product = readProduct(req.body);
      if (!product || req.refusedFile) {
        await removeUnusedImage(newImage);
        return res.status(400).render("admin/product-form", {
          product: existingProduct,
          error: WRONG_PRODUCT,
        });
      }

      const image = newImage || existingProduct.image;
      await Product.update(req.params.id, { ...product, image });
      if (newImage) await removeUnusedImage(existingProduct.image);

      res.redirect("/admin");
    } catch (err) {
      console.error(err);

      const existingProduct = await Product.getById(req.params.id);
      res.status(500).render("admin/product-form", {
        product: existingProduct || null,
        error: "Something went wrong while updating the product",
      });
    }
  },
);

router.post("/admin/products/:id/delete", canManage, async (req, res) => {
  try {
    const existingProduct = await Product.getById(req.params.id);
    await Product.remove(req.params.id);
    if (existingProduct) await removeUnusedImage(existingProduct.image);
    res.redirect("/admin");
  } catch (err) {
    console.error(err);

    res.status(500).render("admin/product-form", {
      product: null,
      error: "Something went wrong while deleting the product",
    });
  }
});

router.get("/admin/orders", async (req, res) => {
  try {
    const orders = await Orders.getAll();
    const ordersWithItems = await Promise.all(
      orders.map(async (order) => {
        const full = await Orders.getById(order.id);
        // the demo admin is public, so it never gets the customers' details
        if (!res.locals.canManage) {
          full.first_name = "Customer";
          full.last_name = String(full.id);
          full.email = "hidden in the demo";
          full.phone = "hidden in the demo";
          full.address = "hidden in the demo";
        }
        return full;
      }),
    );
    res.render("admin/orders", { orders: ordersWithItems });
  } catch (err) {
    console.error(err);
    res.render("admin/orders", {
      orders: [],
      error: "Failed to load orders",
    });
  }
});

router.post("/admin/orders/:id/status", canManage, async (req, res) => {
  try {
    const { status } = req.body;
    if (Orders.STATUSES.includes(status)) {
      await Orders.update(req.params.id, status);
    }
    res.redirect("/admin/orders");
  } catch (err) {
    console.error(err);
    res.redirect("/admin/orders");
  }
});

export default router;

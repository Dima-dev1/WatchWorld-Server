import express from "express";

import { orderLimit } from "../middleware/security.middleware.js";
import * as Orders from "../models/order.model.js";
import * as Product from "../models/product.model.js";

const router = express.Router();

router.get("/", async (req, res) => {
  res.render("index");
});

router.get("/favourite", async (req, res) => {
  res.render("favourite");
});

router.get("/basket", async (req, res) => {
  res.render("basket");
});

router.get("/checkout", async (req, res) => {
  res.render("checkout", { error: null });
});

// a demo shop: the form is checked, but nothing is sent or saved
router.post("/contact", async (req, res) => {
  const [name, email, phone, message] = ["name", "email", "phone", "message"].map(
    (field) => String(req.body[field] || "").trim(),
  );
  if (!name || !phone || !message || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).render("errors/forbidden", {
      title: "Message not sent",
      message: "Fill in every field and use a valid email.",
    });
  }
  res.render("errors/forbidden", {
    title: "Message not sent",
    message: "WatchWorld is a demo shop, so messages are not sent.",
  });
});

router.post("/orders", orderLimit, async (req, res) => {
  const fail = (error) => res.status(400).render("checkout", { error });

  try {
    const customer = {};
    for (const field of ["first_name", "last_name", "address", "phone", "email"]) {
      customer[field] = String(req.body[field] || "").trim().slice(0, 200);
      if (!customer[field]) return fail("all fields are required");
    }

    let cartItems = [];

    try {
      cartItems = JSON.parse(req.body.cart);
    } catch {
      return fail("invalid cart data");
    }

    if (!Array.isArray(cartItems) || cartItems.length > 50) {
      return fail("invalid cart data");
    }
    if (!cartItems.length) {
      return fail("cart is empty");
    }

    // the cart comes from the browser, so only the id and quantity are used
    const items = [];
    let total = 0;
    for (const cartItem of cartItems) {
      const id = Number(cartItem?.id);
      const quantity = Number(cartItem?.quantity);
      const isRepeated = items.some((item) => item.product_id === id);
      if (
        !Number.isInteger(id) ||
        !Number.isInteger(quantity) ||
        quantity < 1 ||
        quantity > 20 ||
        isRepeated
      ) {
        return fail("invalid cart data");
      }

      const product = await Product.getById(id);
      if (!product) return fail("One of the watches is no longer available");

      items.push({
        product_id: product.id,
        title: product.title,
        price: product.price,
        quantity,
        image: product.image,
      });
      total += product.price * quantity;
    }

    const orderId = await Orders.create({ ...customer, total }, items);
    res.render("order-success", { orderId, total });
  } catch (error) {
    console.error(error);
    res.status(500).render("checkout", { error: "something went wrong" });
  }
});

export default router;

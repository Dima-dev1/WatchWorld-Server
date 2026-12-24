import express from "express";
import { orderLimit } from "../middleware/security.middleware.js";
import * as Orders from "../models/order.model.js";

const router = express.Router();
const FIELDS = ["first_name", "last_name", "email", "phone", "address"];
const CONTACT = ["name", "email", "phone", "message"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.get("/", (req, res) => res.render("index"));
router.get("/favourite", (req, res) => res.render("favourite"));
router.get("/basket", (req, res) => res.render("basket"));
router.get("/checkout", (req, res) => res.render("checkout", { error: null }));

/** A demo shop: the form is checked, and nothing is sent or saved. */
router.post("/contact", (req, res) => {
  const form = Object.fromEntries(CONTACT.map((field) => [field, String(req.body[field] ?? "").trim()]));
  if (CONTACT.some((field) => !form[field]) || !EMAIL.test(form.email)) {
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

/** The product ids and quantities of a cart, or null when it makes no sense. */
function readCart(text) {
  let cart;
  try {
    cart = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(cart) || cart.length > 50) return null;
  const items = cart.map((item) => ({ id: Number(item?.id), quantity: Number(item?.quantity) }));
  const valid = items.every(
    ({ id, quantity }) =>
      Number.isInteger(id) && Number.isInteger(quantity) && quantity >= 1 && quantity <= 20,
  );
  // A repeated id would get around the limit per watch.
  const unique = new Set(items.map(({ id }) => id)).size === items.length;
  return valid && unique ? items : null;
}

router.post("/orders", orderLimit, async (req, res) => {
  const fail = (error) => res.status(400).render("checkout", { error });
  const customer = Object.fromEntries(
    FIELDS.map((field) => [field, String(req.body[field] ?? "").trim().slice(0, 200)]),
  );
  if (FIELDS.some((field) => !customer[field])) return fail("all fields are required");

  const cart = readCart(req.body.cart);
  if (!cart) return fail("invalid cart data");
  if (!cart.length) return fail("cart is empty");

  const { id, total, error } = await Orders.create(customer, cart);
  if (error) return fail(error);
  res.render("order-success", { orderId: id, total });
});

export default router;

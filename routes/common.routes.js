import express from "express";
import { orderLimit } from "../middleware/security.middleware.js";
import * as Orders from "../models/order.model.js";

const router = express.Router();
const FIELDS = ["first_name", "last_name", "email", "phone", "address"];

router.get("/", (req, res) => res.render("index"));
router.get("/favourite", (req, res) => res.render("favourite"));
router.get("/basket", (req, res) => res.render("basket"));
router.get("/checkout", (req, res) => res.render("checkout", { error: null }));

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
  return valid ? items : null;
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

  const { id, error } = await Orders.create(customer, cart);
  if (error) return fail(error);
  res.render("order-success", { orderId: id });
});

export default router;

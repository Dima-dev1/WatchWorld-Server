import { all, get, run } from "../db/database.js";
import * as Product from "./product.model.js";

export const STATUSES = ["pending", "completed"];

/**
 * Saves an order. The cart comes from the browser, so only the product ids and
 * quantities are used: titles and prices are read from the database.
 */
export const create = async (customer, cart) => {
  const items = [];
  for (const { id, quantity } of cart) {
    const product = await Product.getById(id);
    if (!product) return { error: "One of the watches is no longer available" };
    items.push({ product, quantity });
  }
  const total = items.reduce((sum, { product, quantity }) => sum + product.price * quantity, 0);

  const { id } = await run(
    "INSERT INTO orders (first_name, last_name, email, address, phone, total) VALUES (?, ?, ?, ?, ?, ?)",
    [customer.first_name, customer.last_name, customer.email, customer.address, customer.phone, total],
  );
  for (const { product, quantity } of items) {
    await run(
      "INSERT INTO order_items (order_id, product_id, title, price, quantity, image) VALUES (?, ?, ?, ?, ?, ?)",
      [id, product.id, product.title, product.price, quantity, product.image],
    );
  }
  return { id, total };
};

export const getById = async (id) => {
  const order = await get("SELECT * FROM orders WHERE id = ?", [id]);
  if (!order) return null;
  order.items = await all("SELECT * FROM order_items WHERE order_id = ?", [id]);
  return order;
};

export const getAll = async () => {
  const orders = await all("SELECT id FROM orders ORDER BY created_at DESC, id DESC LIMIT 100");
  return Promise.all(orders.map(({ id }) => getById(id)));
};

export const setStatus = (id, status) =>
  run("UPDATE orders SET status = ? WHERE id = ?", [status, id]);

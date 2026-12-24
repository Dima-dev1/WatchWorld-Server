import { all, get, run } from "../db/database.js";

export const create = async ({ title, description, price, image, characteristics }) => {
  const { id } = await run(
    "INSERT INTO products (title, description, price, image, characteristics) VALUES (?, ?, ?, ?, ?)",
    [title, description, price, image, characteristics],
  );
  return id;
};

export const getAll = () => all("SELECT * FROM products");

export const getById = (id) => get("SELECT * FROM products WHERE id = ?", [id]);

export const update = (id, { title, description, price, image, characteristics }) =>
  run(
    "UPDATE products SET title = ?, description = ?, price = ?, image = ?, characteristics = ? WHERE id = ?",
    [title, description, price, image, characteristics, id],
  );

export const remove = (id) => run("DELETE FROM products WHERE id = ?", [id]);

/** True while a product or a saved order still shows the image. */
export const isImageUsed = async (image) =>
  Boolean(
    await get(
      "SELECT 1 FROM products WHERE image = ? UNION ALL SELECT 1 FROM order_items WHERE image = ?",
      [image, image],
    ),
  );

export const getFiltered = async ({ search, minPrice, maxPrice, page, limit }) => {
  let where = "WHERE 1 = 1";
  const params = [];
  if (search) {
    where += " AND title LIKE ?";
    params.push(`%${search}%`);
  }
  if (minPrice) {
    where += " AND price >= ?";
    params.push(minPrice);
  }
  if (maxPrice) {
    where += " AND price <= ?";
    params.push(maxPrice);
  }

  const { total } = await get(`SELECT COUNT(*) AS total FROM products ${where}`, params);
  const products = await all(
    `SELECT * FROM products ${where} ORDER BY id DESC LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit],
  );
  return { products, total, page, search, minPrice, maxPrice, totalPages: Math.ceil(total / limit) };
};

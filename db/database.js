import bcrypt from "bcrypt";
import { mkdirSync, readFileSync } from "fs";
import path from "path";
import sqlite3 from "sqlite3";
import { DEMO, env } from "../config/env.js";

if (env.dbPath !== ":memory:") mkdirSync(path.dirname(env.dbPath), { recursive: true });

const db = new sqlite3.Database(env.dbPath);

/** Promise versions of the sqlite3 calls. */
export const run = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ id: this.lastID, changes: this.changes });
    });
  });

export const get = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
  });

export const all = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)));
  });

const TABLES = [
  `CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT,
    price REAL,
    image TEXT,
    characteristics TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE,
    password TEXT,
    role TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    address TEXT NOT NULL,
    phone TEXT NOT NULL,
    total REAL,
    status TEXT DEFAULT 'pending',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER REFERENCES orders(id),
    product_id INTEGER REFERENCES products(id),
    title TEXT,
    price REAL,
    quantity INTEGER,
    image TEXT
  )`,
];

async function addUser(email, password, role) {
  const hash = await bcrypt.hash(password, 10);
  // An existing account with this email keeps its id and gets this password and role.
  await run(
    `INSERT INTO users (email, password, role) VALUES (?, ?, ?)
     ON CONFLICT(email) DO UPDATE SET password = excluded.password, role = excluded.role`,
    [email.toLowerCase(), hash, role],
  );
}

/** Creates the tables, the catalogue and the first accounts. Safe to run on every start. */
export async function prepare() {
  for (const table of TABLES) await run(table);

  const { count } = await get("SELECT COUNT(*) AS count FROM products");
  if (count === 0) {
    const file = new URL("./seed/products.json", import.meta.url);
    for (const product of JSON.parse(readFileSync(file, "utf8"))) {
      await run(
        "INSERT INTO products (title, description, price, image, characteristics) VALUES (?, ?, ?, ?, ?)",
        [product.title, product.description, product.price, product.image, product.characteristics],
      );
    }
  }

  if (env.adminEmail && env.adminPassword) {
    // There is one configured super admin: an earlier ADMIN_EMAIL loses the role.
    await run("UPDATE users SET role = 'user' WHERE role = 'superadmin' AND email != ?", [
      env.adminEmail.toLowerCase(),
    ]);
    await addUser(env.adminEmail, env.adminPassword, "superadmin");
  }
  if (env.demoAdmin) await addUser(DEMO.email, DEMO.password, "demo");
  else await run("DELETE FROM users WHERE role = 'demo'");
}

export default db;

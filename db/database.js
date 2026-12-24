import sqlite3 from 'sqlite3'
import bcrypt from 'bcrypt'
import path from 'path'
import { mkdirSync, readFileSync } from 'fs'
import { DEMO, env } from '../config/env.js'

if (env.dbPath !== ':memory:') mkdirSync(path.dirname(env.dbPath), { recursive: true })

const db = new sqlite3.Database(env.dbPath)

export const run = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) return reject(err)
      resolve({ id: this.lastID, changes: this.changes })
    })
  })
}

export const get = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) return reject(err)
      resolve(row)
    })
  })
}

export const all = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) return reject(err)
      resolve(rows)
    })
  })
}

// adds the user, or updates the password and role if the email is already there
const addUser = async (email, password, role) => {
  const hashedPassword = await bcrypt.hash(password, 10)
  await run(
    `INSERT INTO users (email, password, role) VALUES (?, ?, ?)
     ON CONFLICT(email) DO UPDATE SET password = excluded.password, role = excluded.role`,
    [email.toLowerCase(), hashedPassword, role]
  )
}

// creates the tables, the products and the admins, runs on every start
export const prepare = async () => {
  await run(`
    CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        description TEXT,
        price REAL,
        image TEXT,
        characteristics TEXT
    )
  `)

  await run(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT UNIQUE,
        password TEXT,
        role TEXT
    )
  `)

  await run(`
    CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL,
        first_name TEXT NOT NULL,
        last_name TEXT NOT NULL,
        address TEXT NOT NULL,
        phone TEXT NOT NULL,
        total REAL,
        status TEXT DEFAULT 'pending',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `)

  await run(`
    CREATE TABLE IF NOT EXISTS order_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER,
        product_id INTEGER,
        title TEXT,
        price REAL,
        quantity INTEGER,
        image TEXT
    )
  `)

  const row = await get("SELECT COUNT(*) as count FROM products")
  if (row.count === 0) {
    const file = new URL('./seed/products.json', import.meta.url)
    const products = JSON.parse(readFileSync(file, 'utf8'))
    for (const { title, description, price, image, characteristics } of products) {
      await run(
        "INSERT INTO products (title, description, price, image, characteristics) VALUES (?, ?, ?, ?, ?)",
        [title, description, price, image, characteristics]
      )
    }
  }

  if (env.adminEmail && env.adminPassword) {
    // only one super admin: the one from the settings
    await run("UPDATE users SET role = 'user' WHERE role = 'superadmin' AND email != ?", [
      env.adminEmail.toLowerCase()
    ])
    await addUser(env.adminEmail, env.adminPassword, "superadmin")
  }

  if (env.demoAdmin) {
    await addUser(DEMO.email, DEMO.password, "demo")
  } else {
    await run("DELETE FROM users WHERE role = 'demo'")
  }
}

export default db

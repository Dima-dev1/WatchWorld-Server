import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, unlinkSync } from "node:fs";
import vm from "node:vm";
import { after, before, test } from "node:test";

// A fresh database in memory for every run.
process.env.DB_PATH = ":memory:";
process.env.SESSION_SECRET = "only-for-tests";
process.env.ADMIN_EMAIL = "owner@example.com";
process.env.ADMIN_PASSWORD = "a-long-test-password";

const { default: app } = await import("../app.js");
const { default: db, all, get, prepare, run } = await import("../db/database.js");
const { DEMO, env } = await import("../config/env.js");

let server;
let base;
let visitors = 0;

const UPLOADS = new URL("../public/uploads/products/", import.meta.url);
const uploadsBefore = new Set(readdirSync(UPLOADS));
const uploaded = (image) => existsSync(new URL(image.split("/").pop(), UPLOADS));

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  for (const name of readdirSync(UPLOADS)) {
    if (!uploadsBefore.has(name) && name.startsWith("new-")) unlinkSync(new URL(name, UPLOADS));
  }
  server.close();
  server.closeAllConnections();
  db.close();
});

/** A visitor who keeps their cookie, like a browser. */
function visitor() {
  let cookie = "";
  // Each visitor has an address of their own, so the rate limits do not mix tests.
  const address = `10.0.${Math.floor(visitors / 250)}.${(visitors++ % 250) + 1}`;
  const send = async (path, options = {}) => {
    const response = await fetch(base + path, {
      redirect: "manual",
      ...options,
      headers: { cookie, origin: base, "x-forwarded-for": address, ...options.headers },
    });
    const set = response.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    return { status: response.status, to: response.headers.get("location"), text: await response.text() };
  };
  return {
    get: (path) => send(path),
    post: (path, fields = {}, headers = {}) =>
      send(path, { method: "POST", body: new URLSearchParams(fields), headers }),
    upload: (path, form) => send(path, { method: "POST", body: form }),
  };
}

async function loggedIn(email, password) {
  const person = visitor();
  const { status } = await person.post("/login", { email, password });
  assert.equal(status, 302);
  return person;
}

const owner = () => loggedIn("owner@example.com", "a-long-test-password");
const customer = {
  first_name: "Annabel",
  last_name: "Leadbetter",
  email: "ann@example.com",
  phone: "07000 000000",
  address: "1 Test Road",
};

test("the shop pages open", async () => {
  const guest = visitor();
  for (const path of ["/", "/products", "/products/1", "/basket", "/favourite", "/checkout", "/login", "/registration"]) {
    assert.equal((await guest.get(path)).status, 200, path);
  }
});

test("unknown pages and products give 404, odd filters do not crash", async () => {
  const guest = visitor();
  assert.equal((await guest.get("/nothing-here")).status, 404);
  assert.equal((await guest.get("/products/9999")).status, 404);
  assert.equal((await guest.get("/products?page=abc&minPrice=x&search[]=1")).status, 200);
  for (const page of ["1e19", "999999999999999999999"]) {
    assert.equal((await guest.get(`/products?page=${page}`)).status, 200, page);
  }
});

test("an order uses the shop's prices, not the browser's, and keeps the quantity", async () => {
  const cart = JSON.stringify([{ id: 1, price: 0.01, title: "Hacked", quantity: 3 }]);
  const { status } = await visitor().post("/orders", { ...customer, cart, total: "0.01" });
  assert.equal(status, 200);

  const product = await get("SELECT * FROM products WHERE id = 1");
  const [order] = await all("SELECT * FROM orders ORDER BY id DESC LIMIT 1");
  const [item] = await all("SELECT * FROM order_items WHERE order_id = ?", [order.id]);
  assert.equal(order.total, product.price * 3);
  assert.equal(item.quantity, 3);
  assert.equal(item.title, product.title);
});

test("broken carts are refused", async () => {
  const line = (id, quantity) => ({ id, quantity });
  const carts = [
    "",
    "{}",
    "[]",
    "[null]",
    JSON.stringify([line(1, -2)]),
    JSON.stringify([line(1, 21)]),
    JSON.stringify([line(1, 1.5)]),
    JSON.stringify([line(9999, 1)]),
    JSON.stringify(Array.from({ length: 51 }, (_, index) => line(index + 1, 1))),
    JSON.stringify([line(1, 20), line(1, 20)]),
  ];
  const { count } = await get("SELECT COUNT(*) AS count FROM orders");
  for (const cart of carts) {
    assert.equal((await visitor().post("/orders", { ...customer, cart })).status, 400, cart);
  }
  assert.equal((await get("SELECT COUNT(*) AS count FROM orders")).count, count);
});

test("guests and customers cannot open the admin panel", async () => {
  const writes = ["/admin/products/create", "/admin/products/1/edit", "/admin/products/1/delete", "/admin/orders/1/status"];
  const guest = visitor();
  assert.equal((await guest.get("/admin")).to, "/login");
  for (const path of writes) assert.equal((await guest.post(path)).to, "/login", path);

  const person = visitor();
  await person.post("/registration", { email: "user@example.com", password: "password-1", role: "superadmin" });
  assert.equal((await person.get("/admin")).status, 403);
  for (const path of writes) assert.equal((await person.post(path)).status, 403, path);
  assert.ok(await get("SELECT id FROM products WHERE id = 1"));
});

test("the demo admin sees everything except customers' details, and changes nothing", async () => {
  const demo = await loggedIn(DEMO.email, DEMO.password);
  for (const path of ["/admin", "/admin/orders"]) {
    const page = await demo.get(path);
    assert.equal(page.status, 200, path);
    for (const secret of [...Object.values(customer), "owner@example.com"]) {
      assert.ok(!page.text.includes(secret), `${path} shows ${secret}`);
    }
  }
  const changes = [
    ["/admin/products/1/delete"],
    ["/admin/products/1/edit"],
    ["/admin/products/create"],
    ["/admin/orders/1/status", { status: "completed" }],
  ];
  for (const [path, fields] of changes) assert.equal((await demo.post(path, fields)).status, 403, path);
  assert.ok(await get("SELECT id FROM products WHERE id = 1"));
});

/** A product form as the browser sends it, with an image when one is given. */
function productForm(fields, type, size = 8) {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  if (type) form.set("image", new Blob([new Uint8Array(size)], { type }), "picture");
  return form;
}
const byTitle = (title) => get("SELECT * FROM products WHERE title = ?", [title]);

test("the super admin manages products and orders", async () => {
  const boss = await owner();
  const create = productForm({ title: "Created", price: "199.99" });
  assert.equal((await boss.upload("/admin/products/create", create)).status, 302);
  const created = await byTitle("Created");
  assert.equal(created.price, 199.99);
  const edit = productForm({ title: "Edited", price: "0.01" });
  assert.equal((await boss.upload(`/admin/products/${created.id}/edit`, edit)).status, 302);
  assert.equal((await byTitle("Edited")).price, 0.01);
  assert.equal((await boss.post(`/admin/products/${created.id}/delete`)).status, 302);
  assert.equal(await byTitle("Edited"), undefined);
  assert.match((await boss.get("/admin/products/create")).text, /step="0.01" min="0.01"/);
  assert.equal((await boss.get("/admin/products/1/edit")).status, 200);
  assert.equal((await boss.post("/admin/orders/1/status", { status: "completed" })).status, 302);
  assert.equal((await get("SELECT status FROM orders WHERE id = 1")).status, "completed");
  await boss.post("/admin/orders/1/status", { status: "<b>odd</b>" });
  assert.equal((await get("SELECT status FROM orders WHERE id = 1")).status, "completed");
  assert.ok((await boss.get("/admin/orders")).text.includes(customer.address));
});

test("only images up to 3 MB can be uploaded", async () => {
  const boss = await owner();
  const fields = { title: "Upload test", price: "10" };
  for (const [type, size] of [["text/html", 8], ["image/gif", 8], ["image/png", 3 * 1024 * 1024 + 1]]) {
    const { status, text } = await boss.upload("/admin/products/create", productForm(fields, type, size));
    assert.equal(status, 400, type);
    assert.match(text, /up to 3 MB/);
  }
  assert.equal(await byTitle("Upload test"), undefined);
  assert.equal((await boss.upload("/admin/products/create", productForm(fields, "image/png"))).status, 302);
  const saved = await byTitle("Upload test");
  assert.match(saved.image, /^\/uploads\/products\/new-.+\.png$/);
  assert.ok(uploaded(saved.image));
});

test("files of refused forms, replaced images and deleted products are deleted", async () => {
  const boss = await owner();
  const count = () => readdirSync(UPLOADS).length;
  const fields = { title: "Files", price: "10" };
  const start = count();

  const bad = productForm({ title: "Files", price: "0" }, "image/png");
  assert.equal((await boss.upload("/admin/products/create", bad)).status, 400);
  assert.equal((await boss.upload("/admin/products/9999/edit", productForm(fields, "image/png"))).status, 302);
  assert.equal(count(), start);

  await boss.upload("/admin/products/create", productForm(fields, "image/png"));
  const first = await byTitle("Files");
  const edit = `/admin/products/${first.id}/edit`;
  assert.equal((await boss.upload(edit, productForm(fields, "image/gif"))).status, 400);
  assert.equal((await boss.upload(edit, productForm({ ...fields, price: "x" }, "image/png"))).status, 400);
  assert.equal(count(), start + 1);

  await boss.upload(edit, productForm(fields, "image/webp"));
  const second = await byTitle("Files");
  assert.ok(!uploaded(first.image));
  assert.ok(uploaded(second.image));
  await boss.post(`/admin/products/${first.id}/delete`);
  assert.ok(!uploaded(second.image));
});

test("an image that a saved order shows, and the shop's own images, are kept", async () => {
  const boss = await owner();
  await boss.upload("/admin/products/create", productForm({ title: "Ordered", price: "10" }, "image/png"));
  const product = await byTitle("Ordered");
  const cart = JSON.stringify([{ id: product.id, quantity: 1 }]);
  assert.equal((await visitor().post("/orders", { ...customer, cart })).status, 200);
  await boss.post(`/admin/products/${product.id}/delete`);
  assert.ok(uploaded(product.image));

  const { id, image } = await get("SELECT id, image FROM products WHERE id = 4");
  await boss.post(`/admin/products/${id}/delete`);
  assert.ok(uploaded(image));
});

test("forms from other websites are refused", async () => {
  const boss = await owner();
  const { status } = await boss.post("/admin/products/2/delete", {}, { origin: "https://evil.example" });
  assert.equal(status, 403);
  assert.equal((await boss.post("/admin/products/2/delete", {}, { origin: "" })).status, 403);
  assert.ok(await get("SELECT id FROM products WHERE id = 2"));
});

test("product text cannot carry a script into the page", async () => {
  await run(
    `UPDATE products SET title = '"><script>t()</script>', description = '<script>d()</script>',
     characteristics = '<script>c()</script>: 1' WHERE id = 3`,
  );
  for (const path of ["/products/3", "/products?search=script"]) {
    const { status, text } = await visitor().get(path);
    assert.equal(status, 200, path);
    assert.ok(text.includes("&lt;script&gt;t()"), path);
    for (const script of ["<script>t()", "<script>d()", "<script>c()"]) {
      assert.ok(!text.includes(script), `${path} ${script}`);
    }
  }
});

test("wrong passwords are refused, and guessing is slowed down", async () => {
  const guest = visitor();
  let last;
  for (let attempt = 0; attempt < 25; attempt += 1) {
    last = await guest.post("/login", { email: "owner@example.com", password: "wrong" });
    assert.equal(last.status, attempt < 20 ? 401 : 429, `attempt ${attempt + 1}`);
  }
});

test("behind Render the login limit follows the visitor, not the proxy", async () => {
  const attempt = (address) =>
    visitor().post("/login", { email: "owner@example.com", password: "wrong" }, { "cf-connecting-ip": address });
  // Every attempt comes through another proxy: visitor() changes its address.
  for (let i = 0; i < 20; i += 1) assert.equal((await attempt("198.51.100.7")).status, 401);
  assert.equal((await attempt("198.51.100.7")).status, 429);
  assert.equal((await attempt("198.51.100.8")).status, 401);
});

test("the contact form says that nothing is sent, and checks the fields", async () => {
  const message = { name: "Ann", email: "ann@example.com", phone: "1", message: "Hello" };
  const sent = await visitor().post("/contact", message);
  assert.equal(sent.status, 200);
  assert.match(sent.text, /demo shop, so messages are not sent/);
  for (const wrong of [{ name: " " }, { email: "ann" }, { phone: "" }, { message: "" }]) {
    assert.equal((await visitor().post("/contact", { ...message, ...wrong })).status, 400);
  }
});

test("a POST without a body, or with one over 50 KB, is not a server error", async () => {
  const boss = await owner();
  const empty = { method: "POST", headers: { origin: base } };
  for (const [path, status] of [["/login", 401], ["/registration", 400], ["/orders", 400], ["/contact", 400]]) {
    assert.equal((await fetch(base + path, empty)).status, status, path);
  }
  assert.equal((await boss.upload("/admin/orders/1/status")).status, 302);
  const big = await visitor().post("/contact", { message: "x".repeat(60 * 1024) });
  assert.equal(big.status, 400);
  assert.match(big.text, /Too large/);
});

test("the success page shows the saved total and promises no email", async () => {
  const cart = JSON.stringify([{ id: 1, price: 0.01, quantity: 2 }]);
  const { text } = await visitor().post("/orders", { ...customer, cart });
  const { total } = await get("SELECT total FROM orders ORDER BY id DESC LIMIT 1");
  assert.ok(text.includes(`Order total: £${total.toFixed(2)}`));
  assert.ok(!/confirmation email/i.test(text));
});

test("the basket stops at 20 of one watch", () => {
  const items = new Map();
  const localStorage = {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, value),
  };
  const source = readFileSync(new URL("../public/js/storage.js", import.meta.url), "utf8");
  const Storage = vm.runInNewContext(`${source};Storage`, { localStorage });
  const quantity = () => Storage.getCart()[0].quantity;

  for (let click = 0; click < 25; click += 1) Storage.addToCart({ id: 1 });
  assert.equal(quantity(), 20);
  Storage.updateCartQuantity(1, 21);
  assert.equal(quantity(), 20);
  items.set("WatchCart", '[{"id":1,"quantity":33}]');
  assert.equal(quantity(), 20);
});

test("logout needs a POST, from every header", async () => {
  const boss = await owner();
  await boss.get("/logout");
  assert.equal((await boss.get("/admin")).status, 200);
  assert.equal((await boss.post("/logout")).to, "/login");
  assert.equal((await boss.get("/admin")).to, "/login");

  const person = await owner();
  for (const path of ["/", "/products", "/basket", "/favourite", "/checkout"]) {
    assert.match((await person.get(path)).text, /action="\/logout" method="POST"/, path);
  }
});

test("a new ADMIN_EMAIL takes the role from the old super admin", async () => {
  const role = async (email) => (await get("SELECT role FROM users WHERE email = ?", [email])).role;
  const { adminEmail, adminPassword } = env;
  try {
    env.adminEmail = undefined;
    await prepare();
    assert.equal(await role("owner@example.com"), "superadmin");
    env.adminEmail = "New@example.com";
    await prepare();
    assert.equal(await role("owner@example.com"), "user");
    assert.equal(await role("new@example.com"), "superadmin");
    assert.equal(await role(DEMO.email), "demo");
  } finally {
    Object.assign(env, { adminEmail, adminPassword });
    await prepare();
  }
});

test("the order list shows the newest 100 orders", async () => {
  for (let number = 0; number < 101; number += 1) {
    await run(
      `INSERT INTO orders (first_name, last_name, email, address, phone, total, created_at)
       VALUES ('A', 'B', ?, 'C', 'D', 1, datetime('2100-01-01', ?))`,
      [`bulk-${number}@example.com`, `+${number} minutes`],
    );
  }
  const boss = await owner();
  const { text } = await boss.get("/admin/orders");
  assert.ok(text.includes("bulk-100@example.com"));
  assert.ok(text.includes("bulk-1@example.com"));
  assert.ok(!text.includes("bulk-0@example.com"));
});

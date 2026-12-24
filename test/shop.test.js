import assert from "node:assert/strict";
import { after, before, test } from "node:test";

// A fresh database in memory for every run.
process.env.DB_PATH = ":memory:";
process.env.SESSION_SECRET = "only-for-tests";
process.env.ADMIN_EMAIL = "owner@example.com";
process.env.ADMIN_PASSWORD = "a-long-test-password";

const { default: app } = await import("../app.js");
const { default: db, all, get } = await import("../db/database.js");
const { DEMO } = await import("../config/env.js");

let server;
let base;

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
  server.closeAllConnections();
  db.close();
});

/** A visitor who keeps their cookie, like a browser. */
function visitor() {
  let cookie = "";
  const send = async (path, options = {}) => {
    const response = await fetch(base + path, {
      redirect: "manual",
      ...options,
      headers: { cookie, origin: base, ...options.headers },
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
  first_name: "Ann",
  last_name: "Lee",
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
  for (const cart of ["", "{}", "[]", "[null]", '[{"id":1,"quantity":-2}]', '[{"id":9999,"quantity":1}]']) {
    assert.equal((await visitor().post("/orders", { ...customer, cart })).status, 400, cart);
  }
});

test("guests and customers cannot open the admin panel", async () => {
  assert.equal((await visitor().get("/admin")).to, "/login");

  const person = visitor();
  await person.post("/registration", { email: "user@example.com", password: "password-1", role: "superadmin" });
  assert.equal((await person.get("/admin")).status, 403);
});

test("the demo admin sees everything except customers' details, and changes nothing", async () => {
  const demo = await loggedIn(DEMO.email, DEMO.password);
  for (const path of ["/admin", "/admin/orders"]) {
    const page = await demo.get(path);
    assert.equal(page.status, 200, path);
    for (const secret of [customer.email, customer.phone, customer.address, "owner@example.com"]) {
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

test("the super admin manages products and orders", async () => {
  const boss = await owner();
  assert.equal((await boss.get("/admin/products/1/edit")).status, 200);
  assert.equal((await boss.post("/admin/orders/1/status", { status: "completed" })).status, 302);
  assert.equal((await get("SELECT status FROM orders WHERE id = 1")).status, "completed");
  await boss.post("/admin/orders/1/status", { status: "<b>odd</b>" });
  assert.equal((await get("SELECT status FROM orders WHERE id = 1")).status, "completed");
  assert.ok((await boss.get("/admin/orders")).text.includes(customer.address));
});

test("only images can be uploaded", async () => {
  const boss = await owner();
  const form = new FormData();
  form.set("title", "Upload test");
  form.set("price", "10");
  form.set("image", new Blob(["<script>alert(1)</script>"], { type: "text/html" }), "page.html");
  assert.equal((await boss.upload("/admin/products/create", form)).status, 302);
  const saved = await get("SELECT image FROM products WHERE title = 'Upload test'");
  assert.equal(saved.image, null);
});

test("forms from other websites are refused", async () => {
  const boss = await owner();
  const { status } = await boss.post("/admin/products/2/delete", {}, { origin: "https://evil.example" });
  assert.equal(status, 403);
  assert.ok(await get("SELECT id FROM products WHERE id = 2"));
});

test("product text cannot carry a script into the page", async () => {
  await db.run("UPDATE products SET characteristics = '<script>bad()</script>: 1' WHERE id = 3");
  const { text } = await visitor().get("/products/3");
  assert.ok(!text.includes("<script>bad()"));
});

test("wrong passwords are refused, and guessing is slowed down", async () => {
  const guest = visitor();
  let last;
  for (let attempt = 0; attempt < 25; attempt += 1) {
    last = await guest.post("/login", { email: "owner@example.com", password: "wrong" });
    assert.ok([401, 429].includes(last.status));
  }
  assert.equal(last.status, 429);
});

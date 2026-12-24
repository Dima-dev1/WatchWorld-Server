import express from "express";
import { DEMO, env } from "../config/env.js";
import { authLimit } from "../middleware/security.middleware.js";
import * as User from "../models/user.model.js";

const router = express.Router();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const showLogin = (res, error = null) =>
  res.render("auth/login", { error, demo: env.demoAdmin ? DEMO : null });

/** A new session id on login, so an id planted earlier is useless. */
const logIn = (req, res, next, id) => {
  req.session.regenerate((err) => {
    if (err) return next(err);
    req.session.user = { id };
    req.session.save((saveError) => (saveError ? next(saveError) : res.redirect("/")));
  });
};

router.get("/registration", (req, res) => {
  if (req.user) return res.redirect("/");
  res.render("auth/registration", { error: null });
});

router.post("/registration", authLimit, async (req, res, next) => {
  const email = String(req.body.email ?? "").trim();
  const password = String(req.body.password ?? "");
  const fail = (error) => res.status(400).render("auth/registration", { error });

  if (!EMAIL.test(email)) return fail("Enter a valid email");
  // bcrypt only reads the first 72 bytes.
  if (password.length < 8 || Buffer.byteLength(password) > 72) {
    return fail("The password must be 8 to 72 characters long");
  }
  if (await User.findByEmail(email)) return fail("This user has an account");

  logIn(req, res, next, await User.create({ email, password }));
});

router.get("/login", (req, res) => {
  if (req.user) return res.redirect("/");
  showLogin(res);
});

router.post("/login", authLimit, async (req, res, next) => {
  const user = await User.findByEmail(String(req.body.email ?? "").trim());
  const valid = await User.verifyPassword(String(req.body.password ?? ""), user);
  if (!valid) {
    res.status(401);
    return showLogin(res, "Invalid email or password");
  }
  logIn(req, res, next, user.id);
});

router.post("/logout", (req, res, next) => {
  req.session.destroy((err) => (err ? next(err) : res.redirect("/login")));
});

export default router;

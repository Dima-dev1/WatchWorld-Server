import * as User from "../models/user.model.js";

/** Who may do what. "demo" sees the admin panel and changes nothing. */
const VIEW = ["superadmin", "demo"];
const MANAGE = ["superadmin"];

/** Reads the account again on every request, so a changed role counts at once. */
export const setLocals = async (req, res, next) => {
  const id = req.session.user?.id;
  const user = id ? await User.findByID(id) : null;
  req.user = user ? { id: user.id, email: user.email, role: user.role } : null;

  res.locals.user = req.user;
  res.locals.canSeeAdmin = VIEW.includes(req.user?.role);
  res.locals.canManage = MANAGE.includes(req.user?.role);
  next();
};

const allow = (roles, message) => (req, res, next) => {
  if (!req.user) return res.redirect("/login");
  if (roles.includes(req.user.role)) return next();
  res.status(403).render("errors/forbidden", { title: "403 Forbidden", message });
};

export const canViewAdmin = allow(VIEW, "This page is only for admins.");
export const canManage = allow(MANAGE, "The demo admin can look around but not change anything.");

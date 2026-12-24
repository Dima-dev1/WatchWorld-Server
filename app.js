import express from "express";
import session from "express-session";
import path from "path";
import { fileURLToPath } from "url";
import { env } from "./config/env.js";
import { prepare } from "./db/database.js";
import { setLocals } from "./middleware/auth.middleware.js";
import { headers, sameOrigin } from "./middleware/security.middleware.js";
import adminRoutes from "./routes/admin.routes.js";
import authRoutes from "./routes/auth.routes.js";
import commonRoutes from "./routes/common.routes.js";
import productRoutes from "./routes/product.routes.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// Render sits in front of the app and tells it the real address and protocol.
app.set("trust proxy", 1);
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

app.use(headers);
app.use(express.static(path.join(__dirname, "public")));
app.use(express.urlencoded({ extended: false, limit: "50kb" }));
// Express 5 leaves the body undefined when a request has none.
app.use((req, res, next) => {
  req.body ??= {};
  next();
});
app.use(
  session({
    name: "watchworld",
    secret: env.sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: "lax", secure: "auto", maxAge: 8 * 60 * 60 * 1000 },
  }),
);
app.use(setLocals);
app.use(sameOrigin);

app.use(productRoutes);
app.use(authRoutes);
app.use(commonRoutes);
app.use("/admin", adminRoutes);

app.use((req, res) => {
  res.status(404).render("errors/forbidden", {
    title: "404 Not found",
    message: "This page does not exist.",
  });
});

// Express 5 also sends errors from async routes here.
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const tooBig = err.code === "LIMIT_FILE_SIZE" || err.status === 413;
  if (!tooBig) console.error(err);
  res.status(tooBig ? 400 : 500).render("errors/forbidden", {
    title: tooBig ? "Too large" : "Something went wrong",
    message: tooBig ? "Images can be up to 3 MB, and forms up to 50 KB." : "Please try again in a moment.",
  });
});

await prepare();

// The tests import the app and choose their own port.
if (process.argv[1]?.replace(/\.js$/, "") === __filename.replace(/\.js$/, "")) {
  app.listen(env.port, () => console.log(`WatchWorld is running on http://localhost:${env.port}`));
}

export default app;

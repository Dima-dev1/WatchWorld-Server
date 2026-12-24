import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import helmet from "helmet";

export const headers = helmet({
  // "no-referrer" would also hide the origin of our own forms, which sameOrigin checks.
  referrerPolicy: { policy: "same-origin" },
  contentSecurityPolicy: {
    directives: {
      // The pages use inline scripts and handlers; everything else must come from this site.
      scriptSrc: ["'self'", "'unsafe-inline'"],
      scriptSrcAttr: ["'unsafe-inline'"],
      // Lets the site run on plain http during local work.
      upgradeInsecureRequests: null,
    },
  },
});

/** Refuses forms sent from other websites (cross-site request forgery). */
export const sameOrigin = (req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const source = req.get("origin") || req.get("referer");
  let host;
  try {
    host = new URL(source).host;
  } catch {
    host = null;
  }
  if (host === req.get("host")) return next();
  res.status(403).render("errors/forbidden", {
    title: "403 Forbidden",
    message: "This form was not sent from WatchWorld.",
  });
};

const limit = (max, minutes) =>
  rateLimit({
    windowMs: minutes * 60 * 1000,
    limit: max,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    // On Render req.ip is one of its own servers. Cloudflare, in front of it, sends the
    // visitor's address in this header and replaces any value a visitor sends.
    keyGenerator: (req) => ipKeyGenerator(req.get("cf-connecting-ip") || req.ip),
    handler: (req, res) =>
      res.status(429).render("errors/forbidden", {
        title: "Too many attempts",
        message: "Please wait a few minutes and try again.",
      }),
  });

/** Slows down password guessing. */
export const authLimit = limit(20, 15);
export const orderLimit = limit(20, 15);

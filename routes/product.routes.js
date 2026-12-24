import express from "express";
import * as Product from "../models/product.model.js";

const router = express.Router();

/** A positive number from the address bar, or `fallback`. */
const positive = (value, fallback) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
};

router.get("/products", async (req, res) => {
  const { search, minPrice, maxPrice, page } = req.query;
  const result = await Product.getFiltered({
    search: typeof search === "string" ? search.slice(0, 100) : "",
    minPrice: positive(minPrice, null),
    maxPrice: positive(maxPrice, null),
    page: Math.min(Math.floor(positive(page, 1)) || 1, 10000),
    limit: 8,
  });
  res.render("products/list", result);
});

router.get("/products/:id", async (req, res, next) => {
  const product = await Product.getById(req.params.id);
  if (!product) return next();
  res.render("products/detail", { product });
});

export default router;

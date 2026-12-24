import express from 'express'

import * as Product from '../models/product.model.js'

const router = express.Router()

// a positive number from the address bar, or the default value
const toPositive = (value, defaultValue) => {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : defaultValue
}

router.get('/products/:id', async (req, res, next) => {
  const product = await Product.getById(req.params.id)
  if (!product) return next()
  res.render('products/detail', { product })
})

router.get('/products', async (req, res) => {
  const {search,minPrice,maxPrice,page} = req.query
  const result = await Product.getFiltered({
    search: typeof search === "string" ? search.slice(0, 100) : "",
    minPrice: toPositive(minPrice, null),
    maxPrice: toPositive(maxPrice, null),
    page: Math.min(Math.floor(toPositive(page, 1)) || 1, 10000),
    limit: 8
  })
  res.render('products/list', {
    products: result.products,
    total: result.total,
    page: result.page,
    search: result.search,
    minPrice: result.minPrice,
    maxPrice: result.maxPrice,
    totalPages: result.totalPages
  })
})

export default router

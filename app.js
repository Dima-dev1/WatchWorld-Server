import express from 'express'
import session from 'express-session'
import path from 'path'
import { fileURLToPath } from 'url'
import { env } from './config/env.js'
import { prepare } from './db/database.js'
import productRoutes from './routes/product.routes.js'
import authRoutes from './routes/auth.routes.js'
import { setLocals } from './middleware/auth.middleware.js'
import { headers, sameOrigin } from './middleware/security.middleware.js'
import commonRoutes from './routes/common.routes.js'
import adminRoutes from './routes/admin.routes.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const app = express()

// Render sits in front of the app and passes on the visitor's address
app.set('trust proxy', 1)
app.set('view engine', 'ejs')
app.set('views', path.join(__dirname, 'views'))

app.use(headers)
app.use(express.static(path.join(__dirname, 'public')))
app.use(express.urlencoded({ extended: false, limit: '50kb' }))
app.use((req, res, next) => {
  // Express 5 has no body when the form is empty
  req.body ??= {}
  next()
})
app.use(session({
  name: 'watchworld',
  secret: env.sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: 'auto', maxAge: 8 * 60 * 60 * 1000 }
}))
app.use(setLocals)
app.use(sameOrigin)
app.use(productRoutes)
app.use(authRoutes)
app.use(commonRoutes)
app.use(adminRoutes)

app.use((req, res) => {
  res.status(404).render('errors/forbidden', { title: '404 Not found', message: 'This page does not exist.' })
})

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err)
  if (err.code === 'LIMIT_FILE_SIZE' || err.status === 413) {
    return res.status(400).render('errors/forbidden', { title: 'Too large', message: 'Images can be up to 3 MB, and forms up to 50 KB.' })
  }
  console.error(err)
  res.status(500).render('errors/forbidden', { title: 'Something went wrong', message: 'Please try again in a moment.' })
})

await prepare()

// the tests import the app and choose their own port
if (process.argv[1]?.replace(/\.js$/, '') === __filename.replace(/\.js$/, '')) {
  app.listen(env.port, () => {
    console.log(`Server is running on port ${env.port}`)
  })
}

export default app

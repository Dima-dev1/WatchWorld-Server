import express from 'express'

import { DEMO, env } from '../config/env.js'
import { authLimit } from '../middleware/security.middleware.js'
import * as User from '../models/user.model.js'

const router = express.Router()

const demo = env.demoAdmin ? DEMO : null

// a new session id on every login, so an old one cannot be reused
const logIn = (req, res, next, userId) => {
    req.session.regenerate((err) => {
        if (err) return next(err)
        req.session.user = { id: userId }
        req.session.save((err) => {
            if (err) return next(err)
            res.redirect("/")
        })
    })
}

router.get('/registration', async (req, res) => {
    if (req.user) {
        return res.redirect("/")
    } 
    res.render("auth/registration",{error:null})
})

router.post('/registration', authLimit, async (req, res, next) => {
    const email = String(req.body.email || "").trim()
    const password = String(req.body.password || "")
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).render("auth/registration",{error: "Enter a valid email"})
    }
    // bcrypt only reads the first 72 bytes
    if (password.length < 8 || Buffer.byteLength(password) > 72) {
        return res.status(400).render("auth/registration",{error: "The password must be 8 to 72 characters long"})
    }
    try { 
        const existingUser = await User.findByEmail(email)
        if (existingUser) {
            return res.status(400).render("auth/registration",{error: "This user has an account"}) 
        }
        const userId = await User.create({ email, password })
        logIn(req, res, next, userId)
    } catch (err) {
        console.error(err)
        res.status(500).render("auth/registration", { error: "something went wrong" })
    }
})

router.get('/login', async (req, res) => {
    if (req.user) {
        return res.redirect("/")
    } 
    res.render("auth/login",{error:null, demo})
})

router.post('/login', authLimit, async (req, res, next) => {
    const email = String(req.body.email || "").trim()
    const password = String(req.body.password || "")
    if (!email || !password) {
        return res.status(401).render("auth/login",{error: "enter all fields", demo})
    }
    try {
        const user = await User.findByEmail(email)
        const isValidPassword = await User.verifyPassword(password, user)
        if (!isValidPassword) {
            return res.status(401).render("auth/login",{error: "Invalid email or password", demo}) 
        }
        logIn(req, res, next, user.id)
    }
    catch (err) {
        console.error(err)
        res.status(500).render("auth/login", { error: "something went wrong", demo })
    }
})


router.post('/logout', async (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            console.error(err)
        }
        res.redirect("/login")
    })
})



export default router

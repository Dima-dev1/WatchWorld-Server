import * as User from '../models/user.model.js'

// reads the user from the database on every request, so a changed role works at once
export const setLocals = async (req, res, next) => {
    const user = req.session.user ? await User.findByID(req.session.user.id) : null
    req.user = user ? { id: user.id, email: user.email, role: user.role } : null

    res.locals.user = req.user
    res.locals.canManage = Boolean(user) && user.role === "superadmin"
    // the demo admin can see the admin panel but not change anything
    res.locals.canSeeAdmin = res.locals.canManage || (Boolean(user) && user.role === "demo")
    next()
}

export const canViewAdmin = (req, res, next) => {
    if (!req.user) return res.redirect("/login")
    if (res.locals.canSeeAdmin) {
        return next()
    }
    res.status(403).render("errors/forbidden",{title: "403 Forbidden", message: "This page is only for admins."})
}

export const canManage = (req, res, next) => {
    if (!req.user) return res.redirect("/login")
    if (res.locals.canManage) {
        return next()
    }
    res.status(403).render("errors/forbidden",{title: "403 Forbidden", message: "The demo admin can look around but not change anything."})
}

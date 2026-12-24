/** Makes text safe to put inside HTML. */
const escapeHtml = (text) =>
    String(text).replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`)

const Storage = {
    CART_KEY: "WatchCart",
    FAV_KEY: "WatchFav",
    MAX_QUANTITY: 20, // the server refuses more
    getCart() {
        const cart = localStorage.getItem(this.CART_KEY)
        return (cart ? JSON.parse(cart) : []).map((item) => ({
            ...item,
            quantity: Math.min(item.quantity, this.MAX_QUANTITY),
        }))
    },
    addToCart(product) {
        const cart = this.getCart()
        const exisitingIndex = cart.findIndex((item) => item.id === product.id)
        if (exisitingIndex > -1) {
            cart[exisitingIndex].quantity = Math.min(cart[exisitingIndex].quantity + 1, this.MAX_QUANTITY)
        } else {
            cart.push({...product,quantity:1})
        }
        localStorage.setItem(this.CART_KEY, JSON.stringify(cart))
        return cart
    },
    removeFromCart(productId) {
        let cart = this.getCart()
        cart = cart.filter((item) => item.id !== productId)
        localStorage.setItem(this.CART_KEY, JSON.stringify(cart))
        return cart
    },
    clearCart() {
        localStorage.removeItem(this.CART_KEY)
    },
    getCartTotal() {
        const cart = this.getCart()
        return cart.reduce((total,item) => {
            return total + (item.price * item.quantity)
        },0)
    },
    getCartCount() {
        const cart = this.getCart()
        return cart.reduce((count,item) => {
            return count + item.quantity
        },0)
    },
    updateCartQuantity(productId,quantity) {
        const cart = this.getCart()
        const item = cart.find((item) => item.id === productId)
        if (item) {
            if (quantity <= 0) {
                this.removeFromCart(productId)
            }
            item.quantity = Math.min(quantity, this.MAX_QUANTITY)
            localStorage.setItem(this.CART_KEY, JSON.stringify(cart))
        }
        return cart
    },
    getFav() {
        const fav = localStorage.getItem(this.FAV_KEY)
        return fav ? JSON.parse(fav) : []
    },
    addToFav(product) {
        const fav = this.getFav()
        const exists = fav.some((item) => item.id === product.id)
        if (!exists) {
            fav.push(product)
            localStorage.setItem(this.FAV_KEY, JSON.stringify(fav))
        }
        return fav
    },
    removeFromFav(productId) {
        let fav = this.getFav()
        fav = fav.filter((item) => item.id !== productId)
        localStorage.setItem(this.FAV_KEY, JSON.stringify(fav))
        return fav
    },
    clearFav() {
        localStorage.removeItem(this.FAV_KEY)
    },
    getFavCount() {
        const fav = this.getFav()
        return fav.length
    },
    isInFav(productId) {
        const fav = this.getFav()
        return fav.some((item) => item.id === productId)
    },
    toggleFav(product) {
        if (this.isInFav(product.id)) {
            this.removeFromFav(product.id)
            return false
        } else {
            this.addToFav(product)
            return true
        }
    }
}
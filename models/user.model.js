import db from '../db/database.js'
import bcrypt from 'bcrypt'

export const create = async(data) => {
    const { email, password, role = "user" } = data
    const hashedPassword = await bcrypt.hash(password, 10)
    return new Promise((resolve, reject) => {
    db.run(
      'INSERT INTO users (email, password, role) VALUES (?, ?, ?)',
      [email.toLowerCase(), hashedPassword, role],
      function (err) {
        if (err) return reject(err)
        resolve(this.lastID)
      }
    )
  })
}

// used when there is no such user, so the response time does not show which emails exist
const fakeHash = bcrypt.hashSync("no account has this password", 10)

export const verifyPassword = async (password, user) => {
    const isValid = await bcrypt.compare(password, user ? user.password : fakeHash)
    return Boolean(user) && isValid
}

export const findByID = (id) => {
    return new Promise((resolve, reject) => {
    db.get(
      'SELECT * FROM users WHERE id = ?',
      [id],
      (err, row) => {
        if (err) return reject(err)
        resolve(row)
      }
    )
  })
}

export const findByEmail = (email) => {
    return new Promise((resolve, reject) => {
    db.get(
      'SELECT * FROM users WHERE email = ?',
      [email.toLowerCase()],
      (err, row) => {
        if (err) return reject(err)
        resolve(row)
      }
    )
  })
}

import bcrypt from "bcrypt";
import { get, run } from "../db/database.js";

export const create = async ({ email, password, role = "user" }) => {
  const hash = await bcrypt.hash(password, 10);
  const { id } = await run("INSERT INTO users (email, password, role) VALUES (?, ?, ?)", [
    email.toLowerCase(),
    hash,
    role,
  ]);
  return id;
};

const NOBODY = bcrypt.hashSync("no account has this password", 10);

/** Takes as long for an unknown account, so the time does not show which emails exist. */
export const verifyPassword = async (password, user) => {
  const matches = await bcrypt.compare(password, user?.password ?? NOBODY);
  return Boolean(user) && matches;
};

export const findByID = (id) => get("SELECT * FROM users WHERE id = ?", [id]);

export const findByEmail = (email) =>
  get("SELECT * FROM users WHERE email = ?", [email.toLowerCase()]);

import bcrypt from "bcryptjs";

const COST = 12;
// A real hash of a random string, compared against when the email is unknown,
// so a login attempt takes the same time whether or not the account exists.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password-" + Math.random(), COST);

export const hashPassword = (password: string, cost = COST) => bcrypt.hash(password, cost);

export async function verifyPassword(password: string, hash: string | null) {
  const ok = await bcrypt.compare(password, hash ?? DUMMY_HASH);
  return Boolean(hash) && ok;
}

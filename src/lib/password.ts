import crypto from "node:crypto";

const N = 16384, r = 8, p = 1, KEYLEN = 64;

export function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  return new Promise((resolve, reject) =>
    crypto.scrypt(password, salt, KEYLEN, { N, r, p }, (err, key) =>
      err ? reject(err) : resolve(["scrypt", N, salt.toString("base64"), key.toString("base64")].join("$"))));
}

export function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, n, saltB64, hashB64] = stored.split("$");
  if (alg !== "scrypt" || !saltB64 || !hashB64) return Promise.resolve(false);
  const expected = Buffer.from(hashB64, "base64");
  return new Promise((resolve) =>
    crypto.scrypt(password, Buffer.from(saltB64, "base64"), expected.length, { N: Number(n), r, p }, (err, key) =>
      resolve(!err && crypto.timingSafeEqual(key, expected))));
}

export function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return "Password must be at least 8 characters.";
  if (pw.length > 128) return "Password is too long.";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Password must contain letters and numbers.";
  return null;
}

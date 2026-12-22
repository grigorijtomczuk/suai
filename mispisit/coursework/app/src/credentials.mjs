import {randomBytes, scryptSync, timingSafeEqual} from "node:crypto";

export function passwordRecord(password) {
  const salt = randomBytes(16).toString("hex");
  return {salt, hash:scryptSync(password, salt, 32).toString("hex")};
}

export function acceptsPassword(account, password) {
  if(typeof password !== "string" || password.length > 128) return false;
  const key=scryptSync(password, account?.salt ?? "kvartal-unknown-account", 32);
  const known=Buffer.from(account?.hash ?? "0".repeat(64),"hex");
  return timingSafeEqual(key,known) && Boolean(account);
}

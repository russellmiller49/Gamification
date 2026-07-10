import { hash, verify } from "@node-rs/argon2";

// argon2id (the library default) with OWASP-recommended parameters
// (19 MiB memory, 2 iterations).
const ARGON2_OPTIONS = {
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

export async function hashPassword(plain: string): Promise<string> {
  return hash(plain, ARGON2_OPTIONS);
}

export async function verifyPassword(
  passwordHash: string,
  plain: string,
): Promise<boolean> {
  try {
    return await verify(passwordHash, plain);
  } catch {
    // Malformed hash — treat as non-match rather than throwing.
    return false;
  }
}

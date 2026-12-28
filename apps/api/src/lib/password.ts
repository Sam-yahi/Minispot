import argon2 from "argon2";

// argon2id with OWASP's recommended minimum: 19 MiB of memory, 2 passes.
// Hashing is deliberately slow and memory-hungry, so a stolen database can't
// be brute-forced quickly. Never store or log the plain password.
const OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456, // KiB
  timeCost: 2,
  parallelism: 1,
} as const;

export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, OPTIONS);
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false; // malformed hash
  }
}

// Used when the email doesn't exist, so a login takes the same time either way.
// Without it, a fast "no such user" answer would reveal which emails have accounts.
let dummyHash: Promise<string> | undefined;
export function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword("not-a-real-password-just-for-timing");
  return dummyHash;
}

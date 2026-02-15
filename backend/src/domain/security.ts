import { createHash, randomBytes } from "node:crypto";

export function createMutationToken(): string {
  return randomBytes(24).toString("hex");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  return a.length === b.length && a === b;
}

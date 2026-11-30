import { randomInt, timingSafeEqual } from "node:crypto";

// Wrong codes a rider may type for one order. With 10,000 possible
// codes, 5 guesses give a 1-in-2,000 chance, and the customer can
// always make a new code if a real typo locks it.
export const MAX_DELIVERY_CODE_ATTEMPTS = 5;

// "0000"-"9999". randomInt comes from the operating system's secure
// random source; Math.random() is predictable and must never be used
// for anything that guards money.
export function newDeliveryCode(): string {
    return randomInt(0, 10_000).toString().padStart(4, "0");
}

// Compares in constant time, so how long the check takes doesn't
// hint at how many leading digits were right
export function deliveryCodesMatch(expected: string, given: string): boolean {
    const a = Buffer.from(expected);
    const b = Buffer.from(given);
    return a.length === b.length && timingSafeEqual(a, b);
}

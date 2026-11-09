import { it, expect } from "vitest";
import { normalisePhone } from "../src/modules/auth/phone";

// every way a Kenyan might type the same number
it.each([
    ["0712345678", "+254712345678"],
    ["712345678", "+254712345678"],
    ["254712345678", "+254712345678"],
    ["+254712345678", "+254712345678"],
    ["0712 345 678", "+254712345678"],
    ["+254-712-345-678", "+254712345678"],
    ["0112345678", "+254112345678"],
])("turns %s into %s", (input, expected) => {
    expect(normalisePhone(input)).toBe(expected);
});

// short, long, landline, foreign, and junk
it.each([
    "",
    "071234567",
    "07123456789",
    "0212345678",
    "+255712345678",
    "07123abc78",
])("rejects %j", (input) => {
    expect(normalisePhone(input)).toBeNull();
});
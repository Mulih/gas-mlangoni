import { it, expect, vi, afterEach } from "vitest";
import { splitPayout, commissionPercent } from "../src/modules/payouts/payoutSplit";

afterEach(() => vi.unstubAllEnvs());

it("takes 5% off the cylinder price for the vendor and 10% off the fee for the rider", () => {
    // K-Gas 13kg at 3,200 + 200 delivery
    expect(splitPayout({ totalAmount: 3400, orderType: "REFILL" }, 5, 10)).toEqual({ vendor: 3040, rider: 180 });
});

it("gives the vendor the whole new-cylinder surcharge, with no commission on it", () => {
    // 3,200 + 200 + 1,500
    expect(splitPayout({ totalAmount: 4900, orderType: "NEW_CYLINDER" }, 5, 10)).toEqual({ vendor: 4540, rider: 180 });
});

it("rounds down to whole shillings, so it never pays out more than came in", () => {
    // 5% of 1,250 is 62.5: the vendor gets 1,187, not 1,187.5 or 1,188
    expect(splitPayout({ totalAmount: 1450, orderType: "REFILL" }, 5, 10)).toEqual({ vendor: 1187, rider: 180 });
});

it("reads a Prisma Decimal amount the same as a number", () => {
    const decimal = { toString: () => "3400.00" };   // what Prisma returns for Decimal(10,2)
    expect(splitPayout({ totalAmount: decimal, orderType: "REFILL" }, 5, 10)).toEqual({ vendor: 3040, rider: 180 });
});

it("pays everything out at 0% commission", () => {
    expect(splitPayout({ totalAmount: 3400, orderType: "REFILL" }, 0, 0)).toEqual({ vendor: 3200, rider: 200 });
});

it.each([undefined, "", "abc", "-1", "101"])("refuses a commission rate of %j", (value) => {
    vi.stubEnv("VENDOR_COMMISSION_PERCENT", value);
    expect(() => commissionPercent("VENDOR_COMMISSION_PERCENT")).toThrow("VENDOR_COMMISSION_PERCENT must be a number from 0 to 100");
});

it("reads a valid rate", () => {
    vi.stubEnv("RIDER_COMMISSION_PERCENT", "12.5");
    expect(commissionPercent("RIDER_COMMISSION_PERCENT")).toBe(12.5);
});

import { DELIVERY_FEE, NEW_CYLINDER_SURCHARGE } from "../orders/orderPricing";

// The parts of an order the split needs. totalAmount is a Prisma
// Decimal in real orders, which Number() turns into a plain number.
interface SplitInput {
    totalAmount: { toString(): string } | number;
    orderType: "REFILL" | "NEW_CYLINDER";
}

export interface Split {
    vendor: number;   // whole shillings
    rider: number;    // whole shillings
}

// A commission rate from .env, as a percentage between 0 and 100.
// Thrown errors become a 500 and a Sentry report: a missing rate is a
// setup mistake, and guessing one would pay people the wrong amount.
export function commissionPercent(name: "VENDOR_COMMISSION_PERCENT" | "RIDER_COMMISSION_PERCENT"): number {
    const raw = process.env[name];
    const value = Number(raw);
    if (raw === undefined || raw.trim() === "" || !Number.isFinite(value) || value < 0 || value > 100) {
        throw new Error(`${name} must be a number from 0 to 100`);
    }
    return value;
}

// Splits what the customer paid between the vendor and the rider.
// The platform keeps the rest: its commissions, plus any cents left
// over from rounding down.
//
// Example, a REFILL of K-Gas 13kg at 3,200 (total 3,400), 5% and 10%:
//   vendor = floor(3,200 x 0.95) = 3,040
//   rider  = floor(  200 x 0.90) =   180
//   platform keeps 3,400 - 3,040 - 180 = 180
export function splitPayout(order: SplitInput, vendorPercent: number, riderPercent: number): Split {
    const total = Number(order.totalAmount.toString());

    // Pricing built the total as cylinder price + delivery fee (+ the
    // new-cylinder surcharge), so taking those off gives the cylinder
    // price back, exactly as it was when the customer ordered
    const surcharge = order.orderType === "NEW_CYLINDER" ? NEW_CYLINDER_SURCHARGE : 0;
    const cylinderPrice = total - DELIVERY_FEE - surcharge;

    // Rounded down to whole shillings because M-Pesa only sends whole
    // amounts, and down rather than to nearest so we never pay out
    // more than came in. The surcharge pays for the cylinder itself,
    // so it goes to the vendor with no commission taken.
    const vendor = Math.floor(cylinderPrice * (100 - vendorPercent) / 100) + surcharge;
    const rider = Math.floor(DELIVERY_FEE * (100 - riderPercent) / 100);

    return { vendor, rider };
}

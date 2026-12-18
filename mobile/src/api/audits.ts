import { api } from "./client";

// One weight audit, exactly as GET /customers/me/audits sends it.
export interface Audit {
    orderId: string;
    brand: string;               // cylinder brand
    size: string;                // "13kg"
    expectedKg: number | null;   // gas paid for, read from the size; null if the size isn't a kg amount
    measuredKg: number;          // the rider's scale with the cylinder on it, so it includes the empty cylinder
    toleranceKg: number;         // accepted shortfall for scale error
    // The server's Pass/Fail. null until it can compare like with like
    // (it needs each cylinder's empty weight, which isn't recorded yet).
    verdict: "PASS" | "FAIL" | null;
    recordedAt: string;          // ISO date of the weighing
}

// The signed-in customer's audits, newest first. The server knows who is
// asking from the token, so there is no customer id in the path.
export function getAudits(): Promise<Audit[]> {
    return api.get<Audit[]>("/customers/me/audits");
}

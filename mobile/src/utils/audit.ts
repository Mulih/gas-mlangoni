// The result of comparing the weighed cylinder with what was paid for.
export type AuditVerdict = "PASS" | "FAIL";

// Pure function: no React, no network, so it is easy to unit test later.
// expectedKg  = gas weight the customer paid for (e.g. 13)
// measuredKg  = what the rider's scale showed
// toleranceKg = how much shortfall we accept for scale error (e.g. 0.2)
export function auditVerdict(expectedKg: number, measuredKg: number, toleranceKg: number): AuditVerdict {
    // How far under the expected weight the cylinder is. Rounded to 2 decimals to avoid float noise like 0.1999999.
    const shortfall = Math.round((expectedKg - measuredKg) * 100) / 100;
    // Only a SHORTFALL matters: extra gas is never the customer's loss. A shortfall within tolerance still passes.
    return shortfall <= toleranceKg ? "PASS" : "FAIL";
}

// "12.9 kg": one decimal place, so every row lines up.
export function formatKg(kg: number): string {
    return `${kg.toFixed(1)} kg`;
}
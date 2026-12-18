// How much short of the paid-for gas we accept for scale error, in kg.
// AUDIT_TOLERANCE_KG in .env; 0.2 when it isn't set. 0 is allowed: an
// exact-weight rule is strict, but not nonsense.
export function auditToleranceKg(): number {
    const raw = process.env.AUDIT_TOLERANCE_KG;
    if (raw === undefined || raw.trim() === "") return 0.2;
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0) throw new Error("AUDIT_TOLERANCE_KG must be a number of 0 or more");
    return value;
}

// The gas the customer paid for, read from the order's size: "13kg" -> 13,
// "6 kg" -> 6, "12.5kg" -> 12.5. Sizes are free text set by an admin, so
// anything that isn't a plain kg amount gives null rather than a guess.
export function expectedGasKg(size: string): number | null {
    const match = /^\s*(\d+(?:\.\d+)?)\s*kg\s*$/i.exec(size);
    return match ? Number(match[1]) : null;
}

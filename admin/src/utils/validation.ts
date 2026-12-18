// Input checks that run before anything is sent. The backend checks again;
// these exist so the admin gets a clear message straight away.

// M-Pesa receipts are 10 letters and digits, e.g. QK12ABC3DE (same rule as the
// backend's updatePayoutSchema). Spaces are dropped and letters capitalised, so a
// receipt pasted from an SMS as "qk12 abc3de" still works.
export function normaliseReceipt(input: string): string {
    return input.replace(/\s+/g, "").toUpperCase();
}

export function isValidReceipt(receipt: string): boolean {
    return /^[A-Z0-9]{10}$/.test(receipt);
}

// Prices are whole shillings, at least 1, at most 7 digits (KSh 9,999,999 is far
// above any cylinder, and stays well inside the database's Decimal(10, 2)).
// Returns the number to send, or null when the text isn't a valid price.
export function parseWholeKsh(input: string): number | null {
    const cleaned = input.replace(/[\s,]/g, "");      // "12,500" and "12 500" are fine
    if (!/^[1-9]\d{0,6}$/.test(cleaned)) return null;  // digits only, no leading zero, no decimals
    return Number(cleaned);                            // safe: at most 7 digits
}

// "13KG " -> "13kg": sizes are matched exactly against stock, so one spelling only
export function normaliseSize(input: string): string {
    return input.replace(/\s+/g, "").toLowerCase();
}

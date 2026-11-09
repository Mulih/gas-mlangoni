// After the country code, Kenyan mobile numbers are 9 digits
// starting with 7 (older Safaricom/Airtel) or 1 (newer ranges)
const LOCAL_PART = /^[17]\d{8}$/;

// Turns any common way of typing a Kenyan mobile number into the
// one format we store: +254 followed by 9 digits.
// Returns null when it isn't a Kenyan mobile number.
export function normalisePhone(input: string): string | null {
    // spaces, dashes and brackets are just formatting
    const cleaned = input.replace(/[\s\-()]/g, "");

    // strip whichever prefix they used, leaving the 9-digit local part
    const local = cleaned.replace(/^(\+254|254|0)/, "");

    return LOCAL_PART.test(local) ? `+254${local}` : null;
}
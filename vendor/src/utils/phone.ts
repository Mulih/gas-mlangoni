// Accepts the ways people really type a Kenyan number ("0712 345 678", "712345678",
// "+254 712 345 678") and returns +254XXXXXXXXX, or null if it can't be one.
// The backend checks again; this just saves a round trip and gives one form to display.
export function toKenyanPhone(input: string): string | null {
    const digits = input.replace(/\D/g, "").replace(/^(254|0)/, "");
    return /^[17]\d{8}$/.test(digits) ? `+254${digits}` : null;
}

// "+254712345678" -> "+254 712 345 678", easier to check at a glance
export function formatPhone(phone: string): string {
    return phone.replace(/^(\+254)(\d{3})(\d{3})(\d{3})$/, "$1 $2 $3 $4");
}

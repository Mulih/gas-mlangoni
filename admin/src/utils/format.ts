// Turns a money string from the API ("12500.00", "12500.5", "0") into "KSh 12,500"
// (or "KSh 12,500.50" when there are cents). Works on the text itself, never
// through Number(): money must not pick up floating-point rounding on its way
// to the screen, even for display.
export function formatKsh(value: string): string {
    const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value.trim());
    if (!match) return `KSh ${value}`;                     // unexpected shape: show it as sent rather than guess
    const [, sign, whole, fraction = ""] = match;
    const wholeClean = whole.replace(/^0+(?=\d)/, "");     // "007" -> "7", "0" stays "0"
    // A comma before every group of three digits, counting from the right
    const grouped = wholeClean.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    // Cents only when there are any: "12500.00" -> no cents; "12500.5" -> ".50"
    const cents = /[1-9]/.test(fraction) ? `.${(fraction + "00").slice(0, 2)}` : "";
    return `${sign}KSh ${grouped}${cents}`;
}

// "2026-12-15T09:05:00Z" -> "15 Dec, 12:05" in the device's time zone (Nairobi for our admins)
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function formatDateTime(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const time = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${time}`;
}

// "5 min ago", "3 h ago", "2 d ago": for "last seen" times where the exact moment matters less
export function formatAgo(iso: string, now: number = Date.now()): string {
    const ms = now - new Date(iso).getTime();
    if (Number.isNaN(ms)) return iso;
    const minutes = Math.max(0, Math.floor(ms / 60_000));
    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} h ago`;
    return `${Math.floor(hours / 24)} d ago`;
}

// "+254712345678" -> "+254 712 345 678", easier to read out on a call. Anything else is shown as is.
export function formatPhone(phone: string): string {
    const match = /^\+254(\d{3})(\d{3})(\d{3})$/.exec(phone);
    return match ? `+254 ${match[1]} ${match[2]} ${match[3]}` : phone;
}

// A short, readable piece of a uuid for tables: "3f2a9c1e"
export function shortId(id: string): string {
    return id.slice(0, 8);
}

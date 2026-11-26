// Who may use the admin dashboard
export function isAdminEmail(email: string | undefined): boolean {
    if (!email) return false;

    // Read on every call, not at import, so tests can change it
    const allowed = (process.env.ADMIN_EMAILS ?? "")
        .split(",")
        .map((e) => e.trim().toLowerCase())
        // An empty or missing list allows nobody
        .filter(Boolean);

    // Google emails aren't case-sensitive
    return allowed.includes(email.toLowerCase());
}

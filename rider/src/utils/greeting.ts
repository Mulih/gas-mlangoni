export function getGreeting(hour: number): string {
    if (hour < 12) return "Good morning";   // midnight to 11:59
    if (hour < 17) return "Good afternoon"; // noon to 4:59
    return "Good evening";  // 5pm onwards
}

// First word of a full name: "Peter Otieno" -> Returns "" when there is no name
export function firstName(name?: string): string {
    // ?? "" covers undefined: split(/\s+/) cuts on any run of spaces; [0] is the first piece
    return (name ?? "").trim().split(/\s+/)[0] ?? "";
}
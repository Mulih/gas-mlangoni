// Pass or fail is decided on the server (GET /customers/me/audits), so the
// app only formats the numbers it is given.

// "12.9 kg": one decimal place, so every row lines up.
export function formatKg(kg: number): string {
    return `${kg.toFixed(1)} kg`;
}

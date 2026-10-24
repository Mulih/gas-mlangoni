// One weight audit as the backend will eventually send it.
export interface Audit {
    id: string;
    brand: string;        // cylinder brand
    size: string;         // "13 kg"
    expectedKg: number;   // gas weight paid for
    measuredKg: number;   // gas weight the rider's scale showed
    toleranceKg: number;  // accepted shortfall
    createdAt: string;    // ISO date
}

// Sample data so the screen can be designed now. Swap the body of getAudits for
// api.get<Audit[]>(`/customers/${id}/audits`) when the endpoint exists.
export async function getAudits(): Promise<Audit[]> {
    const day = 24 * 60 * 60 * 1000;                                  // one day in milliseconds
    return [
        // A pass: 0.1 kg short is inside the 0.2 kg tolerance.
        { id: "a1", brand: "K-Gas", size: "13 kg", expectedKg: 13, measuredKg: 12.9, toleranceKg: 0.2, createdAt: new Date(Date.now() - 2 * day).toISOString() },
        // A fail: 1.1 kg short, which would trigger a review.
        { id: "a2", brand: "Total", size: "6 kg", expectedKg: 6, measuredKg: 4.9, toleranceKg: 0.2, createdAt: new Date(Date.now() - 9 * day).toISOString() },
    ];
}
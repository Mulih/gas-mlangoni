import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiError } from "../api/client";   // adds the rider's token for us
import { useAuth } from "../auth/AuthContext";

// What GET /riders/me/current-order returns (status is ASSIGNED, EN_ROUTE or
// AUDIT_IN_PROGRESS, which means the customer has the code ready)
export interface CurrentOrder {
    id: string;
    brand: string;
    size: string;
    status: string;
    deliveryCodeAttempts: number;                                     // wrong codes typed so far (5 locks it)
    totalAmount: string;                                              // Prisma Decimal arrives as a string
    customer: { name?: string; phone: string };
    address: { estateName: string; gpsLat: number; gpsLng: number };
}

const POLL_MS = 5000;   // ask every 5 seconds

export function useCurrentOrder() {
    const { refresh } = useAuth();                                  // used if the rider loses approval mid-shift
    const [order, setOrder] = useState<CurrentOrder | null>(null);
    const [offline, setOffline] = useState(false);
    const [reloadCount, setReloadCount] = useState(0);

    // Ask again now instead of waiting for the next tick, e.g. right after
    // the rider completes a delivery. Changing reloadCount re-runs the effect.
    const reload = useCallback(() => setReloadCount((n) => n + 1), []);

    useEffect(() => {
        let active = true;                                          // false after unmount, so no late state updates

        async function fetchCurrentOrder() {
            try {
                const data = await apiFetch<CurrentOrder | null>("/riders/me/current-order"); // the id comes from the token
                if (!active) return;
                setOrder(data ?? null);
                setOffline(false);
            } catch (err) {
                if (!active) return;
                if (err instanceof ApiError && err.status === 403) {
                    refresh();                                      // suspended: re-check, which shows the Waiting screen
                    return;
                }
                if (!(err instanceof ApiError)) setOffline(true);   // no answer at all: show "Can't reach the server"
                // a 401 already signed the rider out through apiFetch
            }
        }

        fetchCurrentOrder();                                        // once now
        const interval = setInterval(fetchCurrentOrder, POLL_MS);   // then on a timer
        return () => {
            active = false;
            clearInterval(interval);
        };
    }, [reloadCount]);

    return { order, offline, reload };
}
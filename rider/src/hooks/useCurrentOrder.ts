import { useEffect, useState } from "react";
import { apiFetch, ApiError } from "../api/client";   // adds the rider's token for us
import { useAuth } from "../auth/AuthContext";

// What GET /riders/me/current-order returns (status is ASSIGNED or EN_ROUTE)
export interface CurrentOrder {
    id: string;
    brand: string;
    size: string;
    status: string;
    totalAmount: string;                                              // Prisma Decimal arrives as a string
    customer: { name?: string; phone: string };
    address: { estateName: string; gpsLat: number; gpsLng: number };
}

const POLL_MS = 5000;   // ask every 5 seconds

export function useCurrentOrder() {
    const { refresh } = useAuth();                                  // used if the rider loses approval mid-shift
    const [order, setOrder] = useState<CurrentOrder | null>(null);
    const [offline, setOffline] = useState(false);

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
    }, []);

    return { order, offline };
}
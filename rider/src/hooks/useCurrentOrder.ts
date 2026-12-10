import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch, ApiError } from "../api/client";   // adds the rider's token for us
import { useAuth } from "../auth/AuthContext";
import { useLiveEvents } from "../live/liveSocket";

// What GET /riders/me/current-order returns. ASSIGNED: collect from the
// shop. EN_ROUTE: the shop handed it over, go to the customer.
// AUDIT_IN_PROGRESS: the customer has the code ready.
export interface CurrentOrder {
    id: string;
    brand: string;
    size: string;
    status: string;
    deliveryCodeAttempts: number;                                     // wrong codes typed so far (5 locks it)
    totalAmount: string;                                              // Prisma Decimal arrives as a string
    customer: { name?: string; phone: string };
    address: { estateName: string; gpsLat: number; gpsLng: number };
    // The shop the cylinder is collected from; lat/lng null for a shop with no position yet
    vendor: { businessName: string; lat: number | null; lng: number | null };
}

// The rider's current job. Fetched once on opening, then again only when
// the server says an order changed (live updates), or when asked (reload).
export function useCurrentOrder() {
    const { refresh } = useAuth();                                  // used if the rider loses approval mid-shift
    const [order, setOrder] = useState<CurrentOrder | null>(null);
    const [offline, setOffline] = useState(false);
    // Numbers each fetch, so an older answer arriving late can't
    // overwrite a newer one
    const latestFetch = useRef(0);

    const fetchCurrentOrder = useCallback(async () => {
        const fetchId = ++latestFetch.current;
        try {
            const data = await apiFetch<CurrentOrder | null>("/riders/me/current-order"); // the id comes from the token
            if (fetchId !== latestFetch.current) return;
            setOrder(data ?? null);
            setOffline(false);
        } catch (err) {
            if (fetchId !== latestFetch.current) return;
            if (err instanceof ApiError && err.status === 403) {
                refresh();                                          // suspended: re-check, which shows the Waiting screen
                return;
            }
            if (!(err instanceof ApiError)) setOffline(true);       // no answer at all: show "Can't reach the server"
            // a 401 already signed the rider out through apiFetch
        }
    }, [refresh]);

    // Once when the screen opens
    useEffect(() => {
        void fetchCurrentOrder();
        // Bumping the counter on unmount drops answers still on the way
        return () => {
            latestFetch.current++;
        };
    }, []);

    useLiveEvents((event) => {
        // A job was assigned, the customer confirmed the weight, an admin
        // stepped in... or we just (re)connected and may have missed one
        if (event.type === "order_updated" || event.type === "connected") void fetchCurrentOrder();
        if (event.type === "disconnected") setOffline(true);
    });

    // Ask again now, e.g. right after the rider completes a delivery
    const reload = useCallback(() => void fetchCurrentOrder(), [fetchCurrentOrder]);

    return { order, offline, reload };
}

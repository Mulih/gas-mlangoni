import { useEffect, useState } from "react";    // useState keeps values, useEffect runs side effects
import { API_BASE_URL } from "../api/config";   // where the backend lives
import { RIDER_ID } from "../config/rider";     // which rider we are asking about

// The shape the backend returns for GET /riders/:id/current-order (status is ASSIGNED or EN_ROUTE).
export interface CurrentOrder {
    id: string;                 // order id
    brand: string;              // cylinder brand
    size: string;               // cylinder size, e.g."13 kg"
    status: string;             // order status from the state machine
    totalAmount: string;        // Prisma decimal arrives as a string
    customer: { name?: string; phone: string }; // who to deliver to
    address: { estateName: string; gpsLat: number; gpsLng: number }; // where to deliver
}

const POLL_MS = 5000;       // ask the backend every 5 seconds

// Return the rider's current delivery, or null if none, plus whether the backend is unreachable.
export function useCurrentOrder() {
    const [order, setOrder] = useState<CurrentOrder | null>(null);  // the current delivery
    const [offline, setOffline] = useState(false);  // true when the last request failed

    useEffect(() => {
        let active = true;      // flips to false on unmount, so we never set state on a dead screen

        async function fetchCurrentOrder() {
            try {
                const res = await fetch(`${API_BASE_URL}/riders/${RIDER_ID}/current-order`);    // ask the backend
                if (!res.ok) throw new Error(`HTTP ${res.status}`);     // 4xx/5xx count as a failure
                const data: CurrentOrder | null = await res.json();     // the body is an order or null
                if (!active) return;        // screen is gone, stop here
                setOrder(data ?? null);     // store the order (or clear it)
                setOffline(false);          // the backend answered, so we are onine
            } catch {
                if (active) setOffline(true);   // network down or backend error; keep the last known order
            }
        }

        fetchCurrentOrder();        // ask once immediately
        const interval = setInterval(fetchCurrentOrder, POLL_MS); // then keep asking on a timer
        return () => {      // clean up when the screen unmounts
            active = false; // block late state updates
            clearInterval(interval);    // stop the timer
        };
    }, []);     // [] =  run once when the screen first appears

    return { order, offline };  // what the screen needs
}

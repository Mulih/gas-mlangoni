import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";   // runs when a tab comes on screen
import { apiFetch } from "../api/client";
import { useLiveEvents } from "../live/liveSocket";

// One entry of GET /vendors/me/orders
export interface VendorOrder {
    id: string;
    status: string;           // DISPATCHING, DISPATCH_TIMEOUT, ASSIGNED, EN_ROUTE, ... COMPLETED
    brand: string;
    size: string;
    orderType: "REFILL" | "NEW_CYLINDER";
    createdAt: string;        // ISO date
    earnings: number;         // what the shop is paid, whole shillings
    rider: { name: string; phone: string; photoUrl: string | null } | null;   // null until a rider accepts
}

// Orders the shop accepted: still to hand over, and ones handed over
// in the last day. Fetched on opening the tab, on any change to one of
// them (live updates), and on pull-to-refresh.
export function useOrders() {
    const [orders, setOrders] = useState<VendorOrder[] | null>(null);   // null = not loaded yet
    const [offline, setOffline] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const latestFetch = useRef(0);

    const fetchOrders = useCallback(async () => {
        const fetchId = ++latestFetch.current;
        try {
            const data = await apiFetch<VendorOrder[]>("/vendors/me/orders");
            if (fetchId !== latestFetch.current) return;
            setOrders(data);
            setOffline(false);
        } catch {
            if (fetchId === latestFetch.current) setOffline(true);
        }
    }, []);

    // Every time the tab comes on screen (and the first time)
    useFocusEffect(
        useCallback(() => {
            void fetchOrders();
        }, [fetchOrders]),
    );

    useEffect(() => () => {
        latestFetch.current++;   // drop answers still on the way when the screen closes
    }, []);

    useLiveEvents((event) => {
        if (event.type === "order_updated" || event.type === "connected") void fetchOrders();
        if (event.type === "disconnected") setOffline(true);
    });

    // Pull-to-refresh: shows the spinner until the answer is in
    async function pullToRefresh() {
        setRefreshing(true);
        await fetchOrders();
        setRefreshing(false);
    }

    return { orders, offline, refreshing, reload: fetchOrders, pullToRefresh };
}

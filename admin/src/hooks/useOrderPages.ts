import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { apiFetch, withQuery } from "../api/client";
import type { AdminOrder, OrderPage, OrderStatus } from "../api/types";

const PAGE_SIZE = 30;

export interface OrderPagesState {
    orders: AdminOrder[];
    loading: boolean;          // first page, nothing on screen yet
    refreshing: boolean;       // reloading page one with rows already on screen
    loadingMore: boolean;      // fetching the next page at the bottom of the list
    hasMore: boolean;
    error: unknown;            // last failure (first page or refresh)
    moreError: unknown;        // last failure loading the next page; the rows above stay
    refresh: () => Promise<void>;
    loadMore: () => Promise<void>;
}

// GET /orders one page at a time, newest first. The backend hands back a
// nextCursor (the last order's id); sending it as ?cursor= gets the page after.
// A filter change or a refresh starts again from page one. Every request gets a
// "generation" number, and answers from an older generation are ignored, so
// switching filters quickly can't mix two filters' rows.
export function useOrderPages(statuses: OrderStatus[] | null): OrderPagesState {
    const statusParam = statuses ? statuses.join(",") : undefined;

    const [orders, setOrders] = useState<AdminOrder[]>([]);
    const [cursor, setCursor] = useState<string | null>(null);
    const [hasMore, setHasMore] = useState(false);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [error, setError] = useState<unknown>(null);
    const [moreError, setMoreError] = useState<unknown>(null);

    const generation = useRef(0);
    const hasRows = useRef(false);
    const busyMore = useRef(false);    // a ref, not state: onEndReached can fire twice before a re-render

    const refresh = useCallback(async () => {
        const mine = ++generation.current;
        busyMore.current = false;
        if (hasRows.current) setRefreshing(true);
        else setLoading(true);
        try {
            const page = await apiFetch<OrderPage>(withQuery("/orders", { status: statusParam, limit: PAGE_SIZE }));
            if (mine !== generation.current) return;
            hasRows.current = true;
            setOrders(page.items);
            setCursor(page.nextCursor);
            setHasMore(page.nextCursor !== null);
            setError(null);
            setMoreError(null);
        } catch (err) {
            if (mine === generation.current) setError(err);
        } finally {
            if (mine === generation.current) {
                setLoading(false);
                setRefreshing(false);
            }
        }
    }, [statusParam]);

    const loadMore = useCallback(async () => {
        if (!hasMore || !cursor || busyMore.current) return;
        const mine = generation.current;
        busyMore.current = true;
        setLoadingMore(true);
        try {
            const page = await apiFetch<OrderPage>(withQuery("/orders", { status: statusParam, limit: PAGE_SIZE, cursor }));
            if (mine !== generation.current) return;   // a refresh or filter change started meanwhile
            // Skip ids already shown: an order created between pages can shift the list by one
            setOrders((prev) => {
                const seen = new Set(prev.map((o) => o.id));
                return [...prev, ...page.items.filter((o) => !seen.has(o.id))];
            });
            setCursor(page.nextCursor);
            setHasMore(page.nextCursor !== null);
            setMoreError(null);
        } catch (err) {
            if (mine === generation.current) setMoreError(err);
        } finally {
            if (mine === generation.current) {
                busyMore.current = false;
                setLoadingMore(false);
            }
        }
    }, [hasMore, cursor, statusParam]);

    // New filter: clear the old rows straight away, so they never sit under the new chip
    useEffect(() => {
        hasRows.current = false;
        setOrders([]);
        setCursor(null);
        setHasMore(false);
    }, [statusParam]);

    // Load page one on first view, on every return to the tab, and on a filter change
    useFocusEffect(
        useCallback(() => {
            void refresh();
        }, [refresh]),
    );

    return { orders, loading, refreshing, loadingMore, hasMore, error, moreError, refresh, loadMore };
}

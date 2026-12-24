import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { apiFetch } from "../api/client";

export interface ApiState<T> {
    data: T | null;          // the last good answer; kept while reloading so the screen doesn't blank
    error: unknown;          // the last failure, or null; pass it to errorMessage()
    loading: boolean;        // first load, nothing to show yet
    refreshing: boolean;     // reloading with data already on screen (pull to refresh, refresh button)
    reload: () => Promise<void>;
}

// Loads one GET endpoint, and loads it again every time the tab comes back into
// view: admins switch tabs to check something, and stale counts mislead.
// Changing `path` loads the new path. Answers that arrive after a newer request
// started are dropped, so a slow old answer can't overwrite a fresh one.
export function useApi<T>(path: string): ApiState<T> {
    const [data, setData] = useState<T | null>(null);
    const [error, setError] = useState<unknown>(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const latest = useRef(0);          // number of the newest request
    const hasData = useRef(false);     // read inside load without making it a dependency

    const load = useCallback(async () => {
        const mine = ++latest.current;
        if (hasData.current) setRefreshing(true);
        else setLoading(true);
        try {
            const result = await apiFetch<T>(path);
            if (mine !== latest.current) return;   // a newer request owns the screen now
            hasData.current = true;
            setData(result);
            setError(null);
        } catch (err) {
            if (mine !== latest.current) return;
            setError(err);
        } finally {
            if (mine === latest.current) {
                setLoading(false);
                setRefreshing(false);
            }
        }
    }, [path]);

    // A new path is a different list: forget the old rows so they aren't shown under the new filter
    useEffect(() => {
        hasData.current = false;
        setData(null);
    }, [path]);

    // Runs on first focus, on every return to the tab, and when `load` changes (new path)
    useFocusEffect(
        useCallback(() => {
            void load();
        }, [load]),
    );

    return { data, error, loading, refreshing, reload: load };
}

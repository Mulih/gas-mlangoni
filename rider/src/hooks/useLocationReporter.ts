import { useEffect, useState } from "react";
import * as Location from "expo-location";
import { apiFetch } from "../api/client";

const REPORT_MS = 30 * 1000;

// While the rider is online, sends the phone's position every 30
// seconds so dispatch can offer them nearby orders. Stops when they go
// offline (the server refuses positions from offline riders anyway).
// Only while the app is open: background tracking is a later step.
// Returns true when the rider refused location access.
export function useLocationReporter(online: boolean) {
    const [denied, setDenied] = useState(false);

    useEffect(() => {
        if (!online) return;
        let active = true;

        async function report() {
            try {
                // Shows the popup the first time; after that it answers at once
                const { status } = await Location.requestForegroundPermissionsAsync();
                if (!active) return;
                setDenied(status !== "granted");
                if (status !== "granted") return;

                const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
                if (!active) return;
                await apiFetch("/riders/me/location", {
                    method: "POST",
                    body: { lat: pos.coords.latitude, lng: pos.coords.longitude },
                });
            } catch {
                // No GPS fix or no connection: the next report tries again.
                // Dispatch still works; this rider is just asked last.
            }
        }

        report();
        const interval = setInterval(report, REPORT_MS);
        return () => {
            active = false;
            clearInterval(interval);
        };
    }, [online]);

    return denied;
}

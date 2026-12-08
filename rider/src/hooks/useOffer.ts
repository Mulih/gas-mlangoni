import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import { apiFetch, ApiError } from "../api/client";
import { useLiveEvents } from "../live/liveSocket";

// What GET /riders/me/offer returns. No customer details:
// the rider only gets those after accepting.
export interface Offer {
    id: string;
    secondsLeft: number;
    earnings: number;
    order: {
        id: string;
        brand: string;
        size: string;
        orderType: string;
        vendor: { businessName: string; lat: number | null; lng: number | null };
        address: { estateName: string; gpsLat: number; gpsLng: number };
    };
}

// While the rider is online, shows the offer waiting for them, counts it
// down, and answers it. The server says when an offer opens or closes
// (live updates); onAccepted runs after a yes, so the screen can load
// the new job straight away.
export function useOffer(online: boolean, onAccepted: () => void) {
    const [offer, setOffer] = useState<Offer | null>(null);
    // When the offer runs out, on this phone's clock. Built from the
    // server's secondsLeft, so a phone clock set wrong doesn't matter.
    const [deadline, setDeadline] = useState(0);
    const [secondsLeft, setSecondsLeft] = useState(0);
    const [busy, setBusy] = useState(false);
    // Numbers each fetch, so an older answer arriving late can't
    // bring back an offer that has since closed
    const latestFetch = useRef(0);

    const fetchOffer = useCallback(async () => {
        const fetchId = ++latestFetch.current;
        try {
            const data = await apiFetch<Offer | null>("/riders/me/offer");
            if (fetchId !== latestFetch.current) return;
            setOffer(data);
            if (data) {
                setSecondsLeft(data.secondsLeft);
                setDeadline(Date.now() + data.secondsLeft * 1000);
            }
        } catch {
            // No connection or a server error: the next live event (or
            // reconnect) fetches again
        }
    }, []);

    // On going online (and on opening the screen while online); going
    // offline drops any offer and ignores answers still on the way
    useEffect(() => {
        if (online) void fetchOffer();
        else {
            latestFetch.current++;
            setOffer(null);
        }
    }, [online, fetchOffer]);

    useLiveEvents((event) => {
        if (!online) return;
        if (event.type === "offer_changed" || event.type === "connected") void fetchOffer();
    });

    // Count down once a second while an offer is showing
    useEffect(() => {
        if (!offer) return;
        const interval = setInterval(() => {
            setSecondsLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
        }, 1000);
        return () => clearInterval(interval);
    }, [offer, deadline]);

    async function answer(action: "accept" | "decline") {
        // busy stops a double tap from sending twice
        if (!offer || busy) return;
        setBusy(true);
        try {
            await apiFetch(`/riders/me/offers/${offer.id}/${action}`, { method: "POST" });
            setOffer(null);
            if (action === "accept") onAccepted();
        } catch (err) {
            if (err instanceof ApiError && err.status === 409) {
                // Expired or already closed on the server: drop the card
                setOffer(null);
                Alert.alert("Offer gone", "This offer ran out. You'll get the next one.");
            } else {
                // Keep the card so the rider can try again
                Alert.alert("No connection", "Couldn't reach the server. Try again.");
            }
        } finally {
            setBusy(false);
        }
    }

    return {
        // At 0 the card disappears; the server's sweep expires the
        // offer within 5 seconds and its offer_changed message confirms it
        offer: secondsLeft > 0 ? offer : null,
        secondsLeft,
        busy,
        accept: () => answer("accept"),
        decline: () => answer("decline"),
    };
}

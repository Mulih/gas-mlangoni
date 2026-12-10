import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import { apiFetch, ApiError } from "../api/client";
import { errorCode } from "../auth/errors";
import { useLiveEvents } from "../live/liveSocket";

// One entry of GET /vendors/me/offers. Only the area, never the
// customer's name or phone: the shop doesn't need them.
export interface Offer {
    id: string;
    secondsLeft: number;      // from the server's clock when fetched
    earnings: number;         // what the shop is paid, whole shillings
    order: {
        id: string;
        brand: string;
        size: string;
        orderType: "REFILL" | "NEW_CYLINDER";
        address: { estateName: string };
    };
}

// An offer plus when it runs out on this phone's clock. Built from the
// server's secondsLeft, so a phone clock set wrong doesn't matter.
type TimedOffer = Offer & { deadline: number };

// Orders this shop is being asked to supply, counted down, and answered.
// The server says when an offer opens or closes (live updates).
// onAccepted runs after a yes, so the screen can show the Orders tab.
export function useOffers(onAccepted: () => void) {
    const [offers, setOffers] = useState<TimedOffer[]>([]);
    const [now, setNow] = useState(Date.now());
    const [busyId, setBusyId] = useState<string | null>(null);   // the offer being answered, so it can't be tapped twice
    // Numbers each fetch, so an older answer arriving late can't bring back a closed offer
    const latestFetch = useRef(0);

    const fetchOffers = useCallback(async () => {
        const fetchId = ++latestFetch.current;
        try {
            const data = await apiFetch<Offer[]>("/vendors/me/offers");
            if (fetchId !== latestFetch.current) return;
            const fetchedAt = Date.now();
            setOffers(data.map((o) => ({ ...o, deadline: fetchedAt + o.secondsLeft * 1000 })));
            setNow(fetchedAt);
        } catch {
            // No connection or a server error: the next live event (or reconnect) fetches again
        }
    }, []);

    useEffect(() => {
        void fetchOffers();
        return () => {
            latestFetch.current++;   // drop answers still on the way when the screen closes
        };
    }, [fetchOffers]);

    useLiveEvents((event) => {
        if (event.type === "offer_changed" || event.type === "connected") void fetchOffers();
    });

    // Tick once a second while there's something to count down
    useEffect(() => {
        if (offers.length === 0) return;
        const interval = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(interval);
    }, [offers.length]);

    async function answer(offer: Offer, action: "accept" | "decline") {
        if (busyId) return;
        setBusyId(offer.id);
        try {
            await apiFetch(`/vendors/me/offers/${offer.id}/${action}`, { method: "POST" });
            setOffers((list) => list.filter((o) => o.id !== offer.id));
            if (action === "accept") onAccepted();
        } catch (err) {
            if (err instanceof ApiError && err.status === 409) {
                // Closed on the server: drop the card and say why
                setOffers((list) => list.filter((o) => o.id !== offer.id));
                if (errorCode(err) === "out_of_stock") {
                    Alert.alert(
                        "Out of stock",
                        `You have no ${offer.order.size} ${offer.order.brand} left, so the order went to the next shop. Update your stock if that's wrong.`,
                    );
                } else {
                    Alert.alert("Offer gone", "This offer ran out or was taken. You'll get the next one.");
                }
            } else {
                // Keep the card so the vendor can try again
                Alert.alert("No connection", "Couldn't reach the server. Try again.");
            }
        } finally {
            setBusyId(null);
        }
    }

    // Only offers with time left. At 0 a card disappears; the server's
    // sweep expires it within 5 seconds and its offer_changed confirms it.
    const open = offers
        .map((o) => ({ ...o, secondsLeft: Math.max(0, Math.ceil((o.deadline - now) / 1000)) }))
        .filter((o) => o.secondsLeft > 0);

    return {
        offers: open,
        busyId,
        accept: (offer: Offer) => answer(offer, "accept"),
        decline: (offer: Offer) => answer(offer, "decline"),
    };
}

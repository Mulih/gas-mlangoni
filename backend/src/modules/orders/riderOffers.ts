import * as Sentry from "@sentry/node";
import { prisma } from "../../lib/prisma";
import { assertValidTransition } from "./orderStateMachine";
import { offerNextRider } from "./dispatch";
import { notifyOrder, notifyOffer } from "../realtime/realtime";

// How often the sweep looks for offers nobody answered
const SWEEP_MS = 5 * 1000;

// Thrown inside a transaction to undo everything it already wrote
class OfferGone extends Error {}

// The rider says yes. Returns the order id, or null when the offer is
// no longer theirs to take (expired, already answered, or the order
// was handled by an admin in the meantime).
export async function acceptOffer(riderId: string, offerId: string): Promise<string | null> {
    assertValidTransition("DISPATCHING", "ASSIGNED");
    assertValidTransition("ASSIGNED", "EN_ROUTE");
    let orderId: string | null;
    try {
        orderId = await prisma.$transaction(async (tx) => {
            // Only a PENDING, unexpired offer of THIS rider can be accepted,
            // checked and changed in one statement so a tap that races the
            // sweep can't both accept and expire the same offer
            const offer = await tx.riderOffer.findFirst({ where: { id: offerId, riderId } });
            if (!offer) return null;
            const accepted = await tx.riderOffer.updateMany({
                where: { id: offerId, riderId, status: "PENDING", expiresAt: { gt: new Date() } },
                data: { status: "ACCEPTED", respondedAt: new Date() },
            });
            if (accepted.count === 0) return null;

            const rider = await tx.rider.updateMany({
                where: { id: riderId, status: "OFFERED" },
                data: { status: "ON_DELIVERY" },
            });
            const order = await tx.order.updateMany({
                where: { id: offer.orderId, status: "DISPATCHING" },
                data: { status: "ASSIGNED", riderId },
            });
            // Either one changed under us: undo the acceptance as well
            if (rider.count === 0 || order.count === 0) throw new OfferGone();

            // Until vendors confirm the handover (vendor app), the rider
            // heads out straight away, as before
            await tx.order.update({ where: { id: offer.orderId }, data: { status: "EN_ROUTE" } });
            return offer.orderId;
        });
    } catch (err) {
        if (err instanceof OfferGone) return null;
        throw err;
    }
    // Saved: the customer sees their rider, and the rider's other
    // phones (if any) drop the offer card
    if (orderId) {
        notifyOrder(orderId);
        notifyOffer(riderId);
    }
    return orderId;
}

// Closes a PENDING offer as DECLINED or EXPIRED and frees the rider.
// False when it was already closed, so only one caller moves the order
// on to the next rider.
async function closeOffer(offer: { id: string; riderId: string }, status: "DECLINED" | "EXPIRED"): Promise<boolean> {
    const closed = await prisma.$transaction(async (tx) => {
        const { count } = await tx.riderOffer.updateMany({
            where: { id: offer.id, status: "PENDING" },
            data: { status, respondedAt: status === "DECLINED" ? new Date() : null },
        });
        if (count === 0) return false;
        // Only from OFFERED: a rider who went offline stays offline
        await tx.rider.updateMany({ where: { id: offer.riderId, status: "OFFERED" }, data: { status: "AVAILABLE" } });
        return true;
    });
    // An expired offer disappears from the rider's screen
    if (closed) notifyOffer(offer.riderId);
    return closed;
}

// The rider says no: free them and ask the next nearest rider.
// False when the offer isn't theirs or was already closed.
export async function declineOffer(riderId: string, offerId: string): Promise<boolean> {
    const offer = await prisma.riderOffer.findFirst({ where: { id: offerId, riderId } });
    if (!offer || !(await closeOffer(offer, "DECLINED"))) return false;
    await offerNextRider(offer.orderId);
    return true;
}

// Expires every offer past its time and moves each order on. Returns
// how many it expired (for tests and logs).
export async function expireOffers(): Promise<number> {
    const due = await prisma.riderOffer.findMany({
        where: { status: "PENDING", expiresAt: { lte: new Date() } },
        take: 50,   // the next sweep picks up the rest
    });
    let expired = 0;
    for (const offer of due) {
        if (!(await closeOffer(offer, "EXPIRED"))) continue;   // answered just in time
        expired++;
        await offerNextRider(offer.orderId);
    }
    return expired;
}

// Runs expireOffers every few seconds for as long as the server is up.
// The database is the clock, not in-memory timers, so a restart loses
// nothing: the first sweep after it catches up.
export function startOfferSweep() {
    let running = false;   // a slow sweep isn't overlapped by the next one
    return setInterval(async () => {
        if (running) return;
        running = true;
        try {
            await expireOffers();
        } catch (err) {
            Sentry.captureException(err);
        } finally {
            running = false;
        }
    }, SWEEP_MS);
}

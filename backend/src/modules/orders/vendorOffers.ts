import * as Sentry from "@sentry/node";
import { prisma } from "../../lib/prisma";
import { assertValidTransition } from "./orderStateMachine";
import { offerNextRider } from "./dispatch";
import { vendorsWithStockNear, reserveCylinder } from "../matching/matching";
import { sendPushNotification } from "../notifications/expoPush";
import { notifyOrder, notifyVendorOffer } from "../realtime/realtime";

// How long a vendor has to answer an offer
export const VENDOR_OFFER_MS = 60 * 1000;

// Thrown inside a transaction to undo everything it already wrote
class OfferGone extends Error {}
class OutOfStock extends Error {}

// What accepting can end in. "out_of_stock": the vendor said yes but has
// none left, so it counts as a decline and the next vendor is asked.
export type AcceptResult = { orderId: string } | "offer_gone" | "out_of_stock";

// The payment came in: start asking vendors. Called by the payment
// callback right after the order becomes ESCROW_HELD.
export async function startVendorMatching(orderId: string) {
    assertValidTransition("ESCROW_HELD", "AWAITING_VENDOR");
    const { count } = await prisma.order.updateMany({
        where: { id: orderId, status: "ESCROW_HELD" },
        data: { status: "AWAITING_VENDOR" },
    });
    if (count === 0) return;
    notifyOrder(orderId);   // the customer sees "Confirming with the shop"
    await offerNextVendor(orderId);
}

// Offers the order to the nearest open vendor with stock who hasn't been
// asked yet. Runs when matching starts and whenever a vendor declines or
// lets an offer expire. Nobody left: NO_VENDOR, an admin refunds.
export async function offerNextVendor(orderId: string) {
    const order = await prisma.order.findUnique({
        where: { id: orderId },
        select: {
            status: true, brand: true, size: true,
            address: { select: { gpsLat: true, gpsLng: true } },
            vendorOffers: { select: { vendorId: true } },
        },
    });
    // Already taken by a vendor, or an admin stepped in
    if (order?.status !== "AWAITING_VENDOR") return;

    const asked = new Set(order.vendorOffers.map((o) => o.vendorId));
    const candidates = (
        await vendorsWithStockNear({ lat: order.address.gpsLat, lng: order.address.gpsLng }, order.brand, order.size)
    ).filter((v) => !asked.has(v.id));

    const next = candidates[0];
    if (next) {
        // The order points at the vendor being asked, so the vendor's
        // live updates and the order screens agree on who it is.
        // Conditional on the status, so an order an admin moved meanwhile
        // isn't offered.
        const offered = await prisma.$transaction(async (tx) => {
            const { count } = await tx.order.updateMany({
                where: { id: orderId, status: "AWAITING_VENDOR" },
                data: { vendorId: next.id },
            });
            if (count === 0) return null;
            await tx.vendorOffer.create({
                data: { orderId, vendorId: next.id, expiresAt: new Date(Date.now() + VENDOR_OFFER_MS) },
            });
            return tx.vendor.findUnique({ where: { id: next.id }, select: { pushToken: true } });
        });
        if (!offered) return;

        // An open app shows it straight away; the push wakes a closed
        // one. A failed push must never stop matching.
        notifyVendorOffer(next.id);
        if (offered.pushToken) {
            sendPushNotification(offered.pushToken, "New order", `${order.size} ${order.brand}. Open the app to accept.`)
                .catch((err) => Sentry.captureException(err));
        }
        return;
    }

    // Nobody can supply it. Conditional, so an admin who already moved
    // the order isn't overwritten.
    assertValidTransition("AWAITING_VENDOR", "NO_VENDOR");
    const { count } = await prisma.order.updateMany({
        where: { id: orderId, status: "AWAITING_VENDOR" },
        data: { status: "NO_VENDOR" },
    });
    if (count > 0) {
        notifyOrder(orderId);
        Sentry.captureMessage(`Order ${orderId}: no vendor accepted`, "warning");
    }
}

// The vendor says yes. The cylinder comes out of their stock in the same
// transaction, then riders are asked.
export async function acceptVendorOffer(vendorId: string, offerId: string): Promise<AcceptResult> {
    assertValidTransition("AWAITING_VENDOR", "DISPATCHING");
    const offer = await prisma.vendorOffer.findFirst({
        where: { id: offerId, vendorId },
        include: { order: { select: { brand: true, size: true } } },
    });
    if (!offer) return "offer_gone";

    try {
        await prisma.$transaction(async (tx) => {
            // Only a PENDING, unexpired offer, checked and changed in one
            // statement so a tap racing the sweep can't win twice
            const accepted = await tx.vendorOffer.updateMany({
                where: { id: offerId, vendorId, status: "PENDING", expiresAt: { gt: new Date() } },
                data: { status: "ACCEPTED", respondedAt: new Date() },
            });
            if (accepted.count === 0) throw new OfferGone();

            // Two orders can't both take the last cylinder
            if (!(await reserveCylinder({ vendorId, ...offer.order }, tx))) throw new OutOfStock();

            const order = await tx.order.updateMany({
                where: { id: offer.orderId, status: "AWAITING_VENDOR", vendorId },
                data: { status: "DISPATCHING" },
            });
            if (order.count === 0) throw new OfferGone();
        });
    } catch (err) {
        if (err instanceof OfferGone) return "offer_gone";
        if (err instanceof OutOfStock) {
            // Nothing above was saved. Counts as a decline: the next
            // vendor is asked.
            if (await closeVendorOffer(offer, "DECLINED")) await offerNextVendor(offer.orderId);
            return "out_of_stock";
        }
        throw err;
    }

    notifyOrder(offer.orderId);       // the customer sees "Finding a rider"
    notifyVendorOffer(vendorId);      // the card leaves the vendor's other phones
    await offerNextRider(offer.orderId);
    return { orderId: offer.orderId };
}

// Closes a PENDING offer as DECLINED or EXPIRED. False when it was
// already closed, so only one caller moves the order on.
async function closeVendorOffer(offer: { id: string; vendorId: string }, status: "DECLINED" | "EXPIRED"): Promise<boolean> {
    const { count } = await prisma.vendorOffer.updateMany({
        where: { id: offer.id, status: "PENDING" },
        data: { status, respondedAt: status === "DECLINED" ? new Date() : null },
    });
    if (count === 0) return false;
    notifyVendorOffer(offer.vendorId);
    return true;
}

// The vendor says no: the next nearest vendor is asked straight away.
// False when the offer isn't theirs or was already closed.
export async function declineVendorOffer(vendorId: string, offerId: string): Promise<boolean> {
    const offer = await prisma.vendorOffer.findFirst({ where: { id: offerId, vendorId } });
    if (!offer || !(await closeVendorOffer(offer, "DECLINED"))) return false;
    await offerNextVendor(offer.orderId);
    return true;
}

// Expires every vendor offer past its time and moves each order on.
// Run by the offer sweep (riderOffers.ts).
export async function expireVendorOffers(): Promise<number> {
    const due = await prisma.vendorOffer.findMany({
        where: { status: "PENDING", expiresAt: { lte: new Date() } },
        take: 50,   // the next sweep picks up the rest
    });
    let expired = 0;
    for (const offer of due) {
        if (!(await closeVendorOffer(offer, "EXPIRED"))) continue;   // answered just in time
        expired++;
        await offerNextVendor(offer.orderId);
    }
    return expired;
}

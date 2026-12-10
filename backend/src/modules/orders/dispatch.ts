import * as Sentry from "@sentry/node";
import { prisma } from "../../lib/prisma";
import { assertValidTransition } from "./orderStateMachine";
import { distanceKm } from "../matching/geo";
import { sendPushNotification } from "../notifications/expoPush";
import { notifyOrder, notifyOffer } from "../realtime/realtime";

// A rider position older than this is treated as unknown
const LOCATION_FRESH_MS = 2 * 60 * 1000;

// How long a rider has to answer an offer
export const RIDER_OFFER_MS = 30 * 1000;

// Admin only: looks for a rider again for an order nobody took. Riders
// who were already offered it are skipped. False when the order isn't
// waiting in DISPATCH_TIMEOUT. (Normal dispatch starts when a vendor
// accepts: see vendorOffers.ts.)
export async function dispatchOrder(orderId: string): Promise<boolean> {
    assertValidTransition("DISPATCH_TIMEOUT", "DISPATCHING");
    const { count } = await prisma.order.updateMany({
        where: { id: orderId, status: "DISPATCH_TIMEOUT" },
        data: { status: "DISPATCHING" },
    });
    if (count === 0) return false;
    notifyOrder(orderId);   // the customer sees "Finding Rider"
    await offerNextRider(orderId);
    return true;
}

// Offers the order to the nearest free rider who hasn't been offered it
// yet. Runs when dispatch starts, and again whenever a rider declines or
// lets an offer expire. Nobody left: the order waits for an admin.
export async function offerNextRider(orderId: string) {
    const order = await prisma.order.findUnique({
        where: { id: orderId },
        select: { status: true, brand: true, size: true, vendor: { select: { lat: true, lng: true } } },
    });
    // Already taken by a rider, or an admin stepped in
    if (order?.status !== "DISPATCHING") return;

    // Every free rider who hasn't already had this order offered to them
    const riders = await prisma.rider.findMany({
        where: { status: "AVAILABLE", approvalStatus: "APPROVED", offers: { none: { orderId } } },
        include: { location: true },
    });

    // Nearest to the vendor first (that's where the rider collects).
    // Riders without a recent position go last, so dispatch still works
    // before the rider app sends locations.
    const vendor = order.vendor;
    const freshSince = Date.now() - LOCATION_FRESH_MS;
    const distanceOf = (rider: (typeof riders)[number]) => {
        const loc = rider.location;
        if (!loc || loc.updatedAt.getTime() < freshSince || vendor.lat === null || vendor.lng === null) return Infinity;
        return distanceKm({ lat: vendor.lat, lng: vendor.lng }, loc);
    };
    riders.sort((a, b) => distanceOf(a) - distanceOf(b));

    for (const rider of riders) {
        // Mark the rider OFFERED in one conditional update: if another
        // order offered them a job a moment ago, count is 0 and we try
        // the next one. The offer row is written in the same transaction,
        // so an OFFERED rider always has an offer to answer.
        const offered = await prisma.$transaction(async (tx) => {
            const { count } = await tx.rider.updateMany({
                where: { id: rider.id, status: "AVAILABLE" },
                data: { status: "OFFERED" },
            });
            if (count === 0) return false;
            await tx.riderOffer.create({
                data: { orderId, riderId: rider.id, expiresAt: new Date(Date.now() + RIDER_OFFER_MS) },
            });
            return true;
        });
        if (!offered) continue;

        // An open app shows the offer straight away; the push wakes a
        // closed one. A failed push must never stop dispatch.
        notifyOffer(rider.id);
        if (rider.pushToken) {
            sendPushNotification(rider.pushToken, "New delivery", `${order.size} ${order.brand}. Open the app to accept.`)
                .catch((err) => Sentry.captureException(err));
        }
        return;
    }

    // Nobody left: an admin assigns by hand or refunds. Conditional, so
    // an admin who already moved the order isn't overwritten.
    assertValidTransition("DISPATCHING", "DISPATCH_TIMEOUT");
    const { count } = await prisma.order.updateMany({ where: { id: orderId, status: "DISPATCHING" }, data: { status: "DISPATCH_TIMEOUT" } });
    if (count > 0) notifyOrder(orderId);
}

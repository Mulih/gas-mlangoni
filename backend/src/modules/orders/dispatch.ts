import { prisma } from "../../lib/prisma";
import { assertValidTransition } from "./orderStateMachine";
import { distanceKm } from "../matching/geo";

// A rider position older than this is treated as unknown
const LOCATION_FRESH_MS = 2 * 60 * 1000;

// called directly by the payment callback the instant escrow is confirmed
export async function dispatchOrder(orderId: string) {
    assertValidTransition("ESCROW_HELD", "DISPATCHING");
    const order = await prisma.order.update({
        where: { id: orderId },
        data: { status: "DISPATCHING" },
        include: { vendor: { select: { lat: true, lng: true } } },
    });

    // Every free rider, with their position if they've sent one lately
    const riders = await prisma.rider.findMany({
        where: { status: "AVAILABLE", approvalStatus: "APPROVED" },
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
        // Claim the rider in one conditional update: if another order
        // took them a moment ago, count is 0 and we try the next one.
        // This stops two orders paid at the same instant getting the same rider.
        const assigned = await prisma.$transaction(async (tx) => {
            const { count } = await tx.rider.updateMany({
                where: { id: rider.id, status: "AVAILABLE" },
                data: { status: "ON_DELIVERY" },
            });
            if (count === 0) return false;
            await tx.order.update({ where: { id: orderId }, data: { status: "ASSIGNED", riderId: rider.id } });
            return true;
        });
        if (!assigned) continue;

        assertValidTransition("ASSIGNED", "EN_ROUTE");
        await prisma.order.update({ where: { id: orderId }, data: { status: "EN_ROUTE" } });
        return;
    }

    // Nobody free: an admin assigns by hand or refunds
    await prisma.order.update({ where: { id: orderId }, data: { status: "DISPATCH_TIMEOUT" } });
}

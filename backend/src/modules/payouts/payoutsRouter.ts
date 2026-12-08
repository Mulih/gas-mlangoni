import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma";
import { validate } from "../../middleware/validate";
import { requireAdmin } from "../../middleware/roleAuth";
import { assertValidTransition } from "../orders/orderStateMachine";
import { notifyOrder } from "../realtime/realtime";
import { listPayoutsQuery, updatePayoutSchema } from "./payoutsSchemas";

// Until Safaricom approves B2C, payouts are paid by hand from the M-Pesa
// portal and recorded here. With B2C, the API call replaces the admin
// step; the rows and the order states stay the same.
export const payoutsRouter = Router();

// GET /payouts?status=PENDING - admin: who is owed what.
// Oldest first, so whoever has waited longest is paid first.
payoutsRouter.get("/", requireAdmin, async (req, res) => {
    // validate() checks bodies; a query string is checked the same way here
    const query = listPayoutsQuery.safeParse(req.query);
    if (!query.success) {
        return res.status(400).json({ error: "validation failed", details: z.flattenError(query.error) });
    }

    const payouts = await prisma.payout.findMany({
        where: { status: query.data.status },   // undefined = every status
        orderBy: { createdAt: "asc" },
        include: { order: { select: { id: true, brand: true, size: true, orderType: true, totalAmount: true, status: true } } },
    });
    res.json(payouts);
});

// PATCH /payouts/:payoutId - admin records a payout as PAID (with the
// M-Pesa receipt) or FAILED (sent, but M-Pesa refused it; pay again later)
payoutsRouter.patch<{ payoutId: string }>(
    "/:payoutId",
    requireAdmin,
    validate(updatePayoutSchema),
    async (req, res) => {
        const { payoutId } = req.params;
        const payout = await prisma.payout.findUnique({ where: { id: payoutId } });
        if (!payout) return res.status(404).json({ error: "payout not found" });

        // PAID is final: money that has left can't be un-sent by editing a
        // row. Checked inside the update itself, so two admins can't both
        // record the same payout.
        const { count } = await prisma.payout.updateMany({
            where: { id: payoutId, status: { not: "PAID" } },
            data: req.body.status === "PAID"
                ? { status: "PAID", mpesaReceipt: req.body.mpesaReceipt, paidAt: new Date() }
                : { status: "FAILED" },
        });
        if (count === 0) return res.status(409).json({ error: "already_paid" });

        await completeOrderIfPaid(payout.orderId);

        res.json(await prisma.payout.findUnique({ where: { id: payoutId } }));
    },
);

// When every payout of an order is PAID, the order is finished:
// DELIVERED -> PAYOUT_RELEASED -> COMPLETED.
// Runs after the payout update is saved, so when both payouts are marked
// at the same moment, whichever request comes second sees both PAID.
async function completeOrderIfPaid(orderId: string) {
    assertValidTransition("DELIVERED", "PAYOUT_RELEASED");
    // One conditional update: the "every payout PAID" check and the
    // status change happen together in the database
    const { count } = await prisma.order.updateMany({
        where: { id: orderId, status: "DELIVERED", payouts: { every: { status: "PAID" } } },
        data: { status: "PAYOUT_RELEASED" },
    });
    if (count === 0) return;   // something still unpaid, or already done

    assertValidTransition("PAYOUT_RELEASED", "COMPLETED");
    await prisma.order.update({ where: { id: orderId }, data: { status: "COMPLETED" } });
    notifyOrder(orderId);
}

import { Router } from "express";
import { prisma } from "../../lib/prisma";
import { requireAdmin } from "../../middleware/roleAuth";
import { ACTIVE_ORDER_STATUSES, STUCK_ORDER_STATUSES, UNPAID_FINAL_STATUSES } from "../orders/orderStatusGroups";
import { startOfBusinessDay } from "./businessDay";
import { getSentrySummary, SentryNotConfiguredError, SentryUnavailableError } from "./sentryIssues";

// Dashboard-only reads that don't belong to one resource. Mounted at /admin.
export const adminRouter = Router();

// Every route here is for admins, and none of it may be kept by a browser
// or proxy cache: it holds customer phone numbers and live business figures.
adminRouter.use(requireAdmin, (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});

// GET /admin/summary - the dashboard's front page: today's sales, what's
// moving, and the queue of things only an admin can unblock.
adminRouter.get("/summary", async (_req, res) => {
    const since = startOfBusinessDay();

    // Paid orders placed today (Nairobi time), refunds and cancellations left out
    const paidToday = {
        createdAt: { gte: since },
        status: { notIn: UNPAID_FINAL_STATUSES },
        payment: { is: { status: "COMPLETED" as const } },
    };

    // Independent counts, so they run at the same time
    const [sales, activeOrders, ordersStuck, permitsToVerify, ridersToApprove, payoutsToPay] = await Promise.all([
        prisma.order.aggregate({ where: paidToday, _count: { _all: true }, _sum: { totalAmount: true } }),
        prisma.order.count({ where: { status: { in: ACTIVE_ORDER_STATUSES } } }),
        prisma.order.count({ where: { status: { in: STUCK_ORDER_STATUSES } } }),
        prisma.vendor.count({ where: { permitStatus: "PENDING" } }),
        prisma.rider.count({ where: { approvalStatus: "PENDING" } }),
        // FAILED counts too: M-Pesa refused it and it has to be sent again
        prisma.payout.count({ where: { status: { in: ["PENDING", "FAILED"] } } }),
    ]);

    res.json({
        today: {
            since: since.toISOString(),
            paidOrders: sales._count._all,
            // Money as text ("12500"), like every other amount the API returns:
            // a JavaScript number can't hold every decimal exactly
            grossValue: (sales._sum.totalAmount ?? 0).toString(),
        },
        activeOrders,
        needsYou: { ordersStuck, permitsToVerify, ridersToApprove, payoutsToPay },
    });
});

// GET /admin/sentry/issues - unresolved errors across every app, from Sentry
adminRouter.get("/sentry/issues", async (req, res) => {
    try {
        res.json(await getSentrySummary());
    } catch (err) {
        // Expected failures get a clear code; the dashboard shows "unavailable"
        // and the rest of the page carries on. Anything else is a bug: rethrow
        // so app.ts's error handler logs it and reports it.
        if (err instanceof SentryNotConfiguredError) return res.status(503).json({ error: "sentry_not_configured" });
        if (err instanceof SentryUnavailableError) {
            console.warn(`[${req.requestId}] ${err.message}`);
            return res.status(502).json({ error: "sentry_unavailable" });
        }
        throw err;
    }
});

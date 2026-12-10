import { Router } from "express";
import { prisma } from "../../lib/prisma";
import { validate } from "../../middleware/validate";
import { requireRole, requireVerifiedVendor } from "../../middleware/roleAuth";
import { normalisePhone } from "../auth/phone";
import { verifyOtp, consumeOtp, OtpError } from "../auth/otp";
import { sendOtpError } from "../auth/otpResponse";
import { createSession } from "../auth/sessions";
import { RegisterPushTokenSchema } from "../riders/ridersSchemas";
import { signUpVendorSchema, updateOwnVendorSchema, setInventorySchema } from "./vendorsSchemas";
import { vendorProfileSelect } from "./vendorProfile";
import { acceptVendorOffer, declineVendorOffer } from "../orders/vendorOffers";
import { assertValidTransition } from "../orders/orderStateMachine";
import { splitPayout, commissionPercent } from "../payouts/payoutSplit";
import { notifyOrder } from "../realtime/realtime";
import type { OrderStatus } from "../../generated/prisma/client";

// The vendor app's own routes, mounted at /vendors/me (before the admin
// /vendors/:vendorId routes, so "me" is never read as a vendor id).
// The vendor id always comes from the token, never the URL.
export const vendorMeRouter = Router();

const requireVendor = requireRole("vendor");

// What the vendor is paid for an order: the same sum as their payout
const vendorEarnings = (order: { totalAmount: { toString(): string }; orderType: "REFILL" | "NEW_CYLINDER" }) =>
    splitPayout(order, commissionPercent("VENDOR_COMMISSION_PERCENT"), commissionPercent("RIDER_COMMISSION_PERCENT")).vendor;

// POST /vendors/me: sign-up. Needs a "google" sign-up token from
// POST /auth/google (role "vendor") and the SMS code that proves the
// payout number is theirs. The vendor starts PENDING: no orders until an
// admin has checked the EPRA permit.
vendorMeRouter.post("/", requireRole("google"), validate(signUpVendorSchema), async (req, res) => {
    const { businessName, epraPermitNumber, code, lat, lng } = req.body;
    const googleId = req.auth!.sub;
    const email = req.auth!.email;

    const payoutPhone = normalisePhone(req.body.payoutPhone);
    if (!payoutPhone) return res.status(400).json({ error: "invalid_phone" });

    // One vendor per Google account
    if (await prisma.vendor.findUnique({ where: { googleId } })) {
        return res.status(409).json({ error: "already_signed_up" });
    }

    try {
        const { challengeId } = await verifyOtp(payoutPhone, "VENDOR_PHONE", code);

        // Using the code, creating the vendor and opening the session commit together
        const result = await prisma.$transaction(async (tx) => {
            await consumeOtp(tx, challengeId);
            // permitStatus PENDING and isOpen false come from the schema defaults
            const vendor = await tx.vendor.create({
                data: { businessName, epraPermitNumber, payoutPhone, googleId, email, lat, lng },
                select: vendorProfileSelect,
            });
            const tokens = await createSession(tx, { userType: "VENDOR", userId: vendor.id });
            return { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, vendor };
        });
        res.status(201).json(result);
    } catch (err) {
        if (err instanceof OtpError) return sendOtpError(res, err);
        throw err;
    }
});

// GET /vendors/me: the signed-in vendor's profile, whatever their permit status
vendorMeRouter.get("/", requireVendor, async (req, res) => {
    const vendor = await prisma.vendor.findUnique({ where: { id: req.auth!.sub }, select: vendorProfileSelect });
    if (!vendor) return res.status(401).json({ error: "Vendor not found" });
    res.json(vendor);
});

// PATCH /vendors/me: open or close the shop, or move its position.
// Opening needs a verified permit and a position, or no order could come.
vendorMeRouter.patch("/", requireVendor, validate(updateOwnVendorSchema), async (req, res) => {
    const { isOpen, lat, lng } = req.body;
    const vendor = await prisma.vendor.findUnique({ where: { id: req.auth!.sub }, select: { permitStatus: true, lat: true } });
    if (!vendor) return res.status(401).json({ error: "Vendor not found" });

    if (isOpen === true) {
        if (vendor.permitStatus !== "VERIFIED") return res.status(409).json({ error: "not_verified" });
        if (vendor.lat === null && lat === undefined) return res.status(409).json({ error: "no_location" });
    }

    const updated = await prisma.vendor.update({
        where: { id: req.auth!.sub },
        data: { isOpen, lat, lng },   // undefined fields keep their value
        select: vendorProfileSelect,
    });
    res.json(updated);
});

// GET /vendors/me/inventory: every brand + size customers can buy (it has
// a price), with how many this shop has (0 when never set), plus any
// stock the shop listed that has no price (price null: it can't be
// ordered). So the app can offer every product without typing names.
vendorMeRouter.get("/inventory", requireVendor, async (req, res) => {
    const [prices, stock] = await Promise.all([
        prisma.cylinderPrice.findMany({ select: { brand: true, size: true, price: true } }),
        prisma.inventoryStock.findMany({ where: { vendorId: req.auth!.sub }, select: { brand: true, size: true, quantity: true } }),
    ]);
    const key = (row: { brand: string; size: string }) => `${row.brand}|${row.size}`;
    const quantities = new Map(stock.map((row) => [key(row), row.quantity]));
    const priced = new Set(prices.map(key));

    const rows = [
        ...prices.map((p) => ({ brand: p.brand, size: p.size, quantity: quantities.get(key(p)) ?? 0, price: Number(p.price) })),
        ...stock.filter((row) => !priced.has(key(row))).map((row) => ({ ...row, price: null })),
    ];
    rows.sort((a, b) => a.brand.localeCompare(b.brand) || a.size.localeCompare(b.size, undefined, { numeric: true }));
    res.json(rows);
});

// POST /vendors/me/inventory: set how many of one brand + size the shop
// has now. Allowed before verification, so a new shop can get ready.
vendorMeRouter.post("/inventory", requireVendor, validate(setInventorySchema), async (req, res) => {
    const vendorId = req.auth!.sub;
    const { brand, size, quantity } = req.body;
    const stock = await prisma.inventoryStock.upsert({
        where: { vendorId_brand_size: { vendorId, brand, size } },
        update: { quantity },
        create: { vendorId, brand, size, quantity },
        select: { brand: true, size: true, quantity: true },
    });
    res.json(stock);
});

// GET /vendors/me/offers: orders this vendor is being asked to supply,
// oldest first. Shows only the area, not the customer's name or phone.
vendorMeRouter.get("/offers", requireVendor, requireVerifiedVendor, async (req, res) => {
    const offers = await prisma.vendorOffer.findMany({
        where: { vendorId: req.auth!.sub, status: "PENDING", expiresAt: { gt: new Date() } },
        orderBy: { createdAt: "asc" },
        select: {
            id: true,
            expiresAt: true,
            order: {
                select: {
                    id: true, brand: true, size: true, orderType: true, totalAmount: true,
                    address: { select: { estateName: true } },
                },
            },
        },
    });
    res.json(
        offers.map(({ order: { totalAmount, ...order }, ...offer }) => ({
            ...offer,
            order,
            // From the server's clock, not the phone's, which may be off
            secondsLeft: Math.max(0, Math.ceil((offer.expiresAt.getTime() - Date.now()) / 1000)),
            earnings: vendorEarnings({ totalAmount, orderType: order.orderType }),
        })),
    );
});

// POST /vendors/me/offers/:offerId/accept: the vendor will supply it.
// One cylinder comes out of their stock and riders are asked.
vendorMeRouter.post<{ offerId: string }>("/offers/:offerId/accept", requireVendor, requireVerifiedVendor, async (req, res) => {
    const result = await acceptVendorOffer(req.auth!.sub, req.params.offerId);
    if (result === "offer_gone" || result === "out_of_stock") return res.status(409).json({ error: result });
    res.json(result);
});

// POST /vendors/me/offers/:offerId/decline: the next nearest vendor is asked
vendorMeRouter.post<{ offerId: string }>("/offers/:offerId/decline", requireVendor, requireVerifiedVendor, async (req, res) => {
    if (!(await declineVendorOffer(req.auth!.sub, req.params.offerId))) return res.status(409).json({ error: "offer_gone" });
    res.sendStatus(204);
});

// Orders the vendor still has to act on, and ones handed over in the
// last day (so the vendor can see they left)
const ACTIVE: OrderStatus[] = ["DISPATCHING", "DISPATCH_TIMEOUT", "ASSIGNED"];
const HANDED_OVER: OrderStatus[] = ["EN_ROUTE", "AUDIT_IN_PROGRESS", "DELIVERED", "PAYOUT_RELEASED", "COMPLETED"];
const RECENT_MS = 24 * 60 * 60 * 1000;

// GET /vendors/me/orders: newest first, with the rider who collects.
// AWAITING_VENDOR orders aren't here: those are offers.
vendorMeRouter.get("/orders", requireVendor, requireVerifiedVendor, async (req, res) => {
    const orders = await prisma.order.findMany({
        where: {
            vendorId: req.auth!.sub,
            OR: [
                { status: { in: ACTIVE } },
                { status: { in: HANDED_OVER }, updatedAt: { gt: new Date(Date.now() - RECENT_MS) } },
            ],
        },
        orderBy: { createdAt: "desc" },
        select: {
            id: true, status: true, brand: true, size: true, orderType: true, totalAmount: true, createdAt: true,
            rider: { select: { name: true, phone: true, photoUrl: true } },
        },
    });
    res.json(orders.map(({ totalAmount, ...order }) => ({ ...order, earnings: vendorEarnings({ totalAmount, orderType: order.orderType }) })));
});

// POST /vendors/me/orders/:orderId/handover: the rider has the cylinder.
// The order goes EN_ROUTE and the rider's app switches to the customer.
vendorMeRouter.post<{ orderId: string }>("/orders/:orderId/handover", requireVendor, requireVerifiedVendor, async (req, res) => {
    const where = { id: req.params.orderId, vendorId: req.auth!.sub };
    assertValidTransition("ASSIGNED", "EN_ROUTE");
    // Only from ASSIGNED, in one statement, so a double tap changes nothing twice
    const { count } = await prisma.order.updateMany({ where: { ...where, status: "ASSIGNED" }, data: { status: "EN_ROUTE" } });
    if (count === 0) {
        const order = await prisma.order.findFirst({ where, select: { status: true } });
        if (!order) return res.status(404).json({ error: "order not found" });
        // No rider yet, or already handed over
        return res.status(409).json({ error: order.status === "DISPATCHING" || order.status === "DISPATCH_TIMEOUT" ? "no_rider_yet" : "already_handed_over" });
    }
    notifyOrder(req.params.orderId);   // rider and customer see "On the way"
    res.json({ orderId: req.params.orderId, status: "EN_ROUTE" });
});

// PATCH /vendors/me/push-token: save this phone's Expo push token
vendorMeRouter.patch("/push-token", requireVendor, validate(RegisterPushTokenSchema), async (req, res) => {
    await prisma.vendor.update({ where: { id: req.auth!.sub }, data: { pushToken: req.body.pushToken } });
    res.sendStatus(204);
});

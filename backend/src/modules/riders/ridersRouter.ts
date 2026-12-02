import { Router } from "express";
import { prisma } from "../../lib/prisma";
import { validate } from "../../middleware/validate";
import { requireRole, requireApproved, requireAdmin } from "../../middleware/roleAuth";
import { normalisePhone } from "../auth/phone";
import { verifyOtp, consumeOtp, OtpError } from "../auth/otp";
import { sendOtpError } from "../auth/otpResponse";
import { createSession } from "../auth/sessions";
import { riderProfileSelect } from "./riderProfile";
import { signUpRiderSchema, RegisterPushTokenSchema, approvalSchema, availabilitySchema, completeDeliverySchema, riderLocationSchema } from "./ridersSchemas";
import { assertValidTransition } from "../orders/orderStateMachine";
import { MAX_DELIVERY_CODE_ATTEMPTS, deliveryCodesMatch } from "../orders/deliveryCode";
import { splitPayout, commissionPercent } from "../payouts/payoutSplit";

export const ridersRouter = Router();

// POST /riders/me: sign-up. Needs a "google" sign-up token (signed in, not yet a rider)
// and the SMS code that proves the M-Pesa number is theirs.
// requireRole runs before validate, so a caller with no token gets 401, not a body error.
ridersRouter.post("/me", requireRole("google"), validate(signUpRiderSchema), async (req, res) => {
    const { name, code } = req.body;                  // checked by validate()
    const googleId = req.auth!.sub;                   // who Google said this is, from our token
    const email = req.auth!.email;                    // Google's verified email, from our token

    const phone = normalisePhone(req.body.phone);     // same normaliser the code was requested with
    if (!phone) return res.status(400).json({ error: "invalid_phone" });

    // One rider per Google account
    if (await prisma.rider.findUnique({ where: { googleId } })) {
        return res.status(409).json({ error: "already_signed_up" });
    }

    try {
        const { challengeId } = await verifyOtp(phone, "RIDER_PHONE", code);

        // Only checked AFTER the code proves they hold this number, so nobody can
        // use sign-up to find out which numbers belong to riders.
        if (await prisma.rider.findUnique({ where: { phone } })) {
            return res.status(409).json({ error: "phone_taken" });
        }

        // Using the code, creating the rider and opening the session commit together
        const result = await prisma.$transaction(async (tx) => {
            await consumeOtp(tx, challengeId);
            // approvalStatus isn't set: the schema's @default(PENDING) applies
            const rider = await tx.rider.create({
                data: { name, phone, googleId, email, phoneVerifiedAt: new Date() },
                select: riderProfileSelect,           // only the safe fields go back
            });
            const tokens = await createSession(tx, { userType: "RIDER", userId: rider.id });
            return { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, rider };
        });

        // The sign-up token is replaced by a real session, so the app can call /riders/me straight away
        res.status(201).json(result);
    } catch (err) {
        if (err instanceof OtpError) return sendOtpError(res, err);
        throw err;
    }
});

// GET /riders/me: the signed-in rider's profile, whatever their approval status
ridersRouter.get("/me", requireRole("rider"), async (req, res) => {
    const rider = await prisma.rider.findUnique({ where: { id: req.auth!.sub }, select: riderProfileSelect });
    if (!rider) return res.status(401).json({ error: "Rider not found" });   // token outlived its rider
    res.json(rider);
});

// GET /riders/me/current-order: the job in progress. Approved riders only.
ridersRouter.get("/me/current-order", requireRole("rider"), requireApproved, async (req, res) => {
    const order = await prisma.order.findFirst({
        // AUDIT_IN_PROGRESS: the customer has confirmed the weight and the app asks for the code
        where: { riderId: req.auth!.sub, status: { in: ["ASSIGNED", "EN_ROUTE", "AUDIT_IN_PROGRESS"] } },   // the id comes from the token, never the URL
        include: { customer: true, address: true },                                     // the app shows both
        omit: { deliveryCode: true },                                                   // the rider must hear it from the customer
    });
    res.json(order);                                                                     // null when there's no job
});

// POST /riders/me/current-order/complete: the rider types the code the
// customer read out. Proves the rider is standing with the customer,
// completes the delivery and records what the vendor and rider are owed.
ridersRouter.post(
    "/me/current-order/complete",
    requireRole("rider"),
    requireApproved,
    validate(completeDeliverySchema),
    async (req, res) => {
        const riderId = req.auth!.sub;
        const order = await prisma.order.findFirst({
            where: { riderId, status: "AUDIT_IN_PROGRESS" },
            include: { vendor: { select: { payoutPhone: true } }, rider: { select: { phone: true } } },
        });
        // Nothing to complete until the customer has confirmed the weight
        if (!order?.deliveryCode) return res.status(409).json({ error: "no_code_yet" });

        // Worked out before anything is written: a missing commission
        // rate fails here (500) without using up one of the rider's tries
        const split = splitPayout(
            order,
            commissionPercent("VENDOR_COMMISSION_PERCENT"),
            commissionPercent("RIDER_COMMISSION_PERCENT"),
        );

        // Count the try first, in one conditional update. Two requests at
        // the same moment can't both slip under the limit, the same idea
        // as the availability switch below.
        const { count: allowed } = await prisma.order.updateMany({
            where: { id: order.id, deliveryCodeAttempts: { lt: MAX_DELIVERY_CODE_ATTEMPTS } },
            data: { deliveryCodeAttempts: { increment: 1 } },
        });
        // The customer can make a new code by confirming the weight again
        if (allowed === 0) return res.status(429).json({ error: "code_locked" });

        if (!deliveryCodesMatch(order.deliveryCode, req.body.code)) {
            const attemptsLeft = Math.max(0, MAX_DELIVERY_CODE_ATTEMPTS - order.deliveryCodeAttempts - 1);
            return res.status(400).json({ error: "invalid_code", attemptsLeft });
        }

        assertValidTransition("AUDIT_IN_PROGRESS", "DELIVERED");

        // All or nothing: a delivered order always has its payouts, and
        // the rider is never freed for an order that didn't complete
        const delivered = await prisma.$transaction(async (tx) => {
            // Only from AUDIT_IN_PROGRESS, so a double tap finds nothing
            // to change the second time and can't create payouts twice
            const { count } = await tx.order.updateMany({
                where: { id: order.id, status: "AUDIT_IN_PROGRESS" },
                data: { status: "DELIVERED", deliveryCode: null },   // used up
            });
            if (count === 0) return false;

            // Free for the next job; only from ON_DELIVERY, so a status an
            // admin changed in the meantime isn't overwritten
            await tx.rider.updateMany({
                where: { id: riderId, status: "ON_DELIVERY" },
                data: { status: "AVAILABLE" },
            });

            // Phones are copied now, so a later change of number doesn't
            // redirect money that was already owed
            await tx.payout.createMany({
                data: [
                    { orderId: order.id, recipient: "VENDOR", recipientId: order.vendorId, phone: order.vendor.payoutPhone, amount: split.vendor },
                    { orderId: order.id, recipient: "RIDER", recipientId: riderId, phone: order.rider?.phone ?? null, amount: split.rider },
                ],
            });
            return true;
        });
        if (!delivered) return res.status(409).json({ error: "no_code_yet" });

        // The rider app shows what they earned on this job
        res.json({ orderId: order.id, status: "DELIVERED", earnings: split.rider });
    },
);

// POST /riders/me/location: the rider app reports where the rider is.
// Only while online (AVAILABLE or ON_DELIVERY): an offline rider's
// position is never stored, as agreed for privacy.
ridersRouter.post("/me/location", requireRole("rider"), requireApproved, validate(riderLocationSchema), async (req, res) => {
    const riderId = req.auth!.sub;
    const rider = await prisma.rider.findUnique({ where: { id: riderId }, select: { status: true } });
    if (rider?.status === "OFFLINE") return res.status(409).json({ error: "offline" });

    const { lat, lng } = req.body;
    // One row per rider: the first report creates it, later ones overwrite it
    await prisma.riderLocation.upsert({
        where: { riderId },
        create: { riderId, lat, lng },
        update: { lat, lng },
    });
    res.sendStatus(204);
});

// PATCH /riders/me/push-token: save this phone's Expo push token
ridersRouter.patch("/me/push-token", requireRole("rider"), validate(RegisterPushTokenSchema), async (req, res) => {
    await prisma.rider.update({ where: { id: req.auth!.sub }, data: { pushToken: req.body.pushToken } });
    res.sendStatus(204);                                                                 // success, nothing to send back
});

// PATCH /riders/:riderId/approval: admin approves or suspends a rider
ridersRouter.patch<{ riderId: string }>(
    "/:riderId/approval",
    requireAdmin,
    validate(approvalSchema),
    async (req, res) => {
        const { riderId } = req.params;
        if (!(await prisma.rider.findUnique({ where: { id: riderId } }))) {
            return res.status(404).json({ error: "rider not found" });
        }
        const rider = await prisma.rider.update({
            where: { id: riderId },
            data: { approvalStatus: req.body.status },   // APPROVED or SUSPENDED
            select: riderProfileSelect,
        });
        res.json(rider);
    },
);

// PATCH /riders/me/availability: the rider goes online or offline.
// Only switches between OFFLINE and AVAILABLE; ON_DELIVERY is set
// by dispatch and cleared when the delivery is confirmed.
ridersRouter.patch(
    "/me/availability",
    requireRole("rider"),
    requireApproved,
    validate(availabilitySchema),
    async (req, res) => {
        const status = req.body.available ? "AVAILABLE" : "OFFLINE";

        // One conditional update instead of read-then-write, so dispatch
        // can't assign this rider an order between our check and our change
        const { count } = await prisma.rider.updateMany({
            where: { id: req.auth!.sub, status: { not: "ON_DELIVERY" } },
            data: { status },
        });
        if (count === 0) {
            return res.status(409).json({ error: "on_delivery" });
        }

        const rider = await prisma.rider.findUnique({
            where: { id: req.auth!.sub },
            select: riderProfileSelect,
        });
        res.json(rider);
    },
);
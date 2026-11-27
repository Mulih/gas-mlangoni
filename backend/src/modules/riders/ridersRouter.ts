import { Router } from "express";
import { prisma } from "../../lib/prisma";
import { validate } from "../../middleware/validate";
import { requireRole, requireApproved, requireAdmin } from "../../middleware/roleAuth";
import { normalisePhone } from "../auth/phone";
import { verifyOtp, consumeOtp, OtpError } from "../auth/otp";
import { sendOtpError } from "../auth/otpResponse";
import { createSession } from "../auth/sessions";
import { riderProfileSelect } from "./riderProfile";
import { signUpRiderSchema, RegisterPushTokenSchema, approvalSchema, availabilitySchema } from "./ridersSchemas";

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
        where: { riderId: req.auth!.sub, status: { in: ["EN_ROUTE", "ASSIGNED"] } },   // the id comes from the token, never the URL
        include: { customer: true, address: true },                                     // the app shows both
    });
    res.json(order);                                                                     // null when there's no job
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
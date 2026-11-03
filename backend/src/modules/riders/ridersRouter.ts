import { Router } from "express";
import { prisma } from "../../lib/prisma";
import { validate } from "../../middleware/validate";
import { requireRole, requireApproved, requireAdmin } from "../../middleware/roleAuth";
import { signRoleToken } from "../auth/tokens";
import { riderProfileSelect } from "./riderProfile";
import { signUpRiderSchema, RegisterPushTokenSchema, approvalSchema } from "./ridersSchemas";

export const ridersRouter = Router();

// POST /riders/me: sign-up. Needs a "google" token (signed in, not yet a rider).
// requireRole runs before validate, so a caller with no token gets 401, not a body error.
ridersRouter.post("/me", requireRole("google"), validate(signUpRiderSchema), async (req, res) => {
    const { name, phone } = req.body;                 // checked by validate()
    const googleId = req.auth!.sub;                   // who Google said this is, from our token
    const email = req.auth!.email;                    // Google's verified email, from our token

    // One rider per Google account
    if (await prisma.rider.findUnique({ where: { googleId } })) {
        return res.status(409).json({ error: "already signed up" });
    }
    // Phone is unique; check it ourselves so the app gets a clear 409, not the error handler's 400
    if (await prisma.rider.findUnique({ where: { phone } })) {
        return res.status(409).json({ error: "phone already registered" });
    }

    // approvalStatus isn't set: the schema's @default(PENDING) applies
    const rider = await prisma.rider.create({
        data: { name, phone, googleId, email },
        select: riderProfileSelect,                   // only the safe fields go back
    });

    // Swap the google token for a rider token, so the app can call /riders/me straight away
    res.status(201).json({ token: signRoleToken({ sub: rider.id, role: "rider" }), rider });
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
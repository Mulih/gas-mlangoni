import { Router, type Response } from "express";
import { rateLimit, HOUR, type AugmentedRequest } from "express-rate-limit";
import { prisma } from "../../lib/prisma";
import { validate } from "../../middleware/validate";
import { googleSignInSchema, otpRequestSchema, otpVerifySchema, refreshSchema } from "./authSchemas";
import { verifyGoogleIdToken, InvalidGoogleTokenError } from "./googleVerifier";
import { signRoleToken } from "./tokens";
import { riderProfileSelect } from "../riders/riderProfile";
import { normalisePhone } from "./phone";
import { requestOtp, verifyOtp, consumeOtp, OtpError } from "./otp";
import { createSession, rotateSession, revokeSession, SessionError } from "./sessions";
import { smsSenderFromEnv, type SmsSender } from "./sms";

export const authRouter = Router();

// Created on first use (not at import), so a missing AT key fails the first SMS request, not app start-up
let smsSender: SmsSender | undefined;
const sms = () => (smsSender ??= smsSenderFromEnv());

// Per-IP cap on code requests, on top of otp.ts's per-phone limits: stops one machine
// spraying SMS to many numbers. In-memory, so it resets on restart and isn't shared
// between server instances; fine for one server, swap the store if we scale out.
const otpIpLimiter = rateLimit({
    windowMs: HOUR,
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (req, res) => {
        // the limiter attaches its counters as req.rateLimit; its types don't add that to Express's Request
        const info = (req as AugmentedRequest).rateLimit;
        const resetMs = info?.resetTime?.getTime() ?? Date.now() + HOUR;
        res.status(429).json({ error: "rate_limited", retryAfterSec: Math.ceil((resetMs - Date.now()) / 1000) });
    },
});

// HTTP status for each OTP error code; the code itself goes in the body for the app
const OTP_STATUS: Record<OtpError["code"], number> = {
    invalid_code: 400,
    code_expired: 400,
    too_many_attempts: 429,
    rate_limited: 429,
    sms_failed: 502,
};

function sendOtpError(res: Response, err: OtpError) {
    return res.status(OTP_STATUS[err.code]).json({ error: err.code, ...err.extra });
}

// Fields of a customer that are safe to send to the app
const customerSelect = { id: true, phone: true, name: true, email: true } as const;

authRouter.post("/google", validate(googleSignInSchema), async (req, res) => {
    const { idToken } = req.body;  // checked by validate

    let identity;
    try {
        identity = await verifyGoogleIdToken(idToken);  //who google says this is
    } catch (err) {
        if (err instanceof InvalidGoogleTokenError) {
            return res.status(401).json({ error: "Couldn't verify Google sign-in" });
        }
        throw err;  // anything else is a server error, not the user's fault
    }

    // Has this Google account already signed up as a rider?
    const rider = await prisma.rider.findUnique({
        where: { googleId: identity.googleId },
        select: riderProfileSelect,  // only the safe fields
    });

    if (rider) {
        // signed up already: a rider token. Approval is checked per request by requireApproved, not here.
        return res.json({ token: signRoleToken({ sub: rider.id, role: "rider" }), rider });
    }

    // Not signed up yet: a google token that only allows the sign-up route
    res.json({
        token: signRoleToken({ sub: identity.googleId, role: "google", email: identity.email }),
        rider: null,
    });
});

// POST /auth/otp/request: text a sign-in code. Always the same answer whether or not
// an account exists, so this can't be used to find out who our customers are.
authRouter.post("/otp/request", otpIpLimiter, validate(otpRequestSchema), async (req, res) => {
    const phone = normalisePhone(req.body.phone);
    if (!phone) return res.status(400).json({ error: "invalid_phone" });

    try {
        const result = await requestOtp(phone, req.body.purpose, sms());
        res.status(202).json(result);
    } catch (err) {
        if (err instanceof OtpError) return sendOtpError(res, err);
        throw err;
    }
});

// POST /auth/otp/verify: a correct code signs the customer in, creating their account
// on first sign-in. customer.name === null tells the app to ask "What should we call you?".
authRouter.post("/otp/verify", validate(otpVerifySchema), async (req, res) => {
    const phone = normalisePhone(req.body.phone);
    if (!phone) return res.status(400).json({ error: "invalid_phone" });

    try {
        const { challengeId } = await verifyOtp(phone, "SIGN_IN", req.body.code);

        // Using the code, finding/creating the customer and opening the session commit together
        const result = await prisma.$transaction(async (tx) => {
            await consumeOtp(tx, challengeId);
            const now = new Date();
            // upsert: two first sign-ins racing can't create two customers for one phone
            let customer = await tx.customer.upsert({
                where: { phone },
                create: { phone, phoneVerifiedAt: now },
                update: {},
                select: { ...customerSelect, phoneVerifiedAt: true },
            });
            if (!customer.phoneVerifiedAt) {
                // an account made before OTP existed: this sign-in proves the number
                customer = await tx.customer.update({
                    where: { id: customer.id },
                    data: { phoneVerifiedAt: now },
                    select: { ...customerSelect, phoneVerifiedAt: true },
                });
            }
            const tokens = await createSession(tx, { userType: "CUSTOMER", userId: customer.id });
            const { phoneVerifiedAt: _verified, ...safe } = customer;
            return { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, customer: safe };
        });
        res.json(result);
    } catch (err) {
        if (err instanceof OtpError) return sendOtpError(res, err);
        throw err;
    }
});

// POST /auth/refresh: swap a refresh token for a new access + refresh pair
authRouter.post("/refresh", validate(refreshSchema), async (req, res) => {
    try {
        res.json(await rotateSession(req.body.refreshToken));
    } catch (err) {
        if (err instanceof SessionError) return res.status(401).json({ error: err.code });
        throw err;
    }
});

// POST /auth/logout: end this device's session. Always 204, even for an unknown token.
authRouter.post("/logout", validate(refreshSchema), async (req, res) => {
    await revokeSession(req.body.refreshToken);
    res.status(204).end();
});
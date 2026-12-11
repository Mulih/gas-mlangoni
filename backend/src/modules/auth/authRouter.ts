import { Router } from "express";
import { rateLimit, HOUR, type AugmentedRequest } from "express-rate-limit";
import { prisma } from "../../lib/prisma";
import { validate } from "../../middleware/validate";
import { googleSignInSchema, otpRequestSchema, otpVerifySchema, refreshSchema } from "./authSchemas";
import { verifyGoogleIdToken, InvalidGoogleTokenError } from "./googleVerifier";
import { signSignupToken, signAdminToken, verifyRoleToken, ADMIN_TOKEN_SECONDS } from "./tokens";
import { isAdminEmail } from "./adminEmails";
import { riderProfileSelect } from "../riders/riderProfile";
import { vendorProfileSelect } from "../vendors/vendorProfile";
import { normalisePhone } from "./phone";
import { requestOtp, verifyOtp, consumeOtp, OtpError } from "./otp";
import { createSession, rotateSession, revokeSession, SessionError } from "./sessions";
import { smsSenderFromEnv, type SmsSender } from "./sms";
import { sendOtpError } from "./otpResponse";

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

// Fields of a customer that are safe to send to the app
const customerSelect = { id: true, phone: true, name: true, email: true } as const;

authRouter.post("/google", validate(googleSignInSchema), async (req, res) => {
    const { idToken, role } = req.body;  // checked by validate

    let identity;
    try {
        identity = await verifyGoogleIdToken(idToken);  //who google says this is
    } catch (err) {
        if (err instanceof InvalidGoogleTokenError) {
            return res.status(401).json({ error: "Couldn't verify Google sign-in" });
        }
        throw err;  // anything else is a server error, not the user's fault
    }

    // The dashboard: nothing to look up, the account is either on the allow-list or it isn't.
    // 403, not 401: Google confirmed who they are; they just aren't an admin
    if (role === "admin") {
        if (!isAdminEmail(identity.email)) {
            return res.status(403).json({ error: "not_admin" });
        }
        return res.json({
            accessToken: signAdminToken({ sub: identity.googleId, email: identity.email }),
            // So the dashboard knows when to ask for a new sign-in
            expiresInSec: ADMIN_TOKEN_SECONDS,
            admin: { email: identity.email },
        });
    }

    if (role === "customer") {
        // A customer who has used Google before is signed straight in. A new
        // one gets a sign-up token, which POST /auth/otp/verify takes along
        // with the SMS code: every customer needs a verified phone, because
        // orders and M-Pesa payments run on it.
        const customer = await prisma.customer.findUnique({
            where: { googleId: identity.googleId },
            select: customerSelect,
        });
        if (customer) {
            const tokens = await createSession(prisma, { userType: "CUSTOMER", userId: customer.id });
            return res.json({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, customer });
        }
        return res.json({
            signupToken: signSignupToken({ sub: identity.googleId, email: identity.email }),
            customer: null,
        });
    }

    if (role === "vendor") {
        // Same as riders below: a known vendor gets a session, a new one
        // a sign-up token for POST /vendors/me
        const vendor = await prisma.vendor.findUnique({
            where: { googleId: identity.googleId },
            select: vendorProfileSelect,
        });
        if (vendor) {
            const tokens = await createSession(prisma, { userType: "VENDOR", userId: vendor.id });
            return res.json({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, vendor });
        }
        return res.json({
            signupToken: signSignupToken({ sub: identity.googleId, email: identity.email }),
            vendor: null,
        });
    }

    // Has this Google account already signed up as a rider?
    const rider = await prisma.rider.findUnique({
        where: { googleId: identity.googleId },
        select: riderProfileSelect,  // only the safe fields
    });

    if (rider) {
        // Signed up already: open a session, the same kind customers get.
        // Approval is checked per request by requireApproved, not here.
        const tokens = await createSession(prisma, { userType: "RIDER", userId: rider.id });
        return res.json({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, rider });
    }

    // Not signed up yet: a short sign-up token that only opens POST /riders/me
    res.json({
        signupToken: signSignupToken({ sub: identity.googleId, email: identity.email }),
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

// Thrown inside the verify transaction when the Google account and the
// phone belong to different customers; undoes the transaction, so the
// SMS code isn't used up and the customer can try another number
class GoogleConflict extends Error {}

// The optional Google sign-up token on POST /auth/otp/verify:
// null = none sent, "invalid" = sent but forged, expired or the wrong kind
function googleSignup(header: string | undefined): { googleId: string; email?: string } | null | "invalid" {
    if (!header) return null;
    if (!header.startsWith("Bearer ")) return "invalid";
    try {
        const token = verifyRoleToken(header.slice(7));
        if (token.role !== "google" || !token.sub) return "invalid";
        return { googleId: token.sub, email: token.email };
    } catch {
        return "invalid";
    }
}

// POST /auth/otp/verify: a correct code signs the customer in, creating their account
// on first sign-in. customer.name === null tells the app to ask "What should we call you?".
// With a Google sign-up token (Authorization: Bearer, from POST /auth/google) the
// Google account is attached to the customer, so next time Google alone signs them in.
authRouter.post("/otp/verify", validate(otpVerifySchema), async (req, res) => {
    const phone = normalisePhone(req.body.phone);
    if (!phone) return res.status(400).json({ error: "invalid_phone" });

    const google = googleSignup(req.headers.authorization);
    if (google === "invalid") return res.status(401).json({ error: "invalid_signup_token" });

    try {
        const { challengeId } = await verifyOtp(phone, "SIGN_IN", req.body.code);

        // Using the code, finding/creating the customer and opening the session commit together
        const result = await prisma.$transaction(async (tx) => {
            if (google) {
                // One Google account per customer, and one customer per Google account
                const byPhone = await tx.customer.findUnique({ where: { phone }, select: { id: true, googleId: true } });
                if (byPhone?.googleId && byPhone.googleId !== google.googleId) throw new GoogleConflict();
                const byGoogle = await tx.customer.findUnique({ where: { googleId: google.googleId }, select: { id: true } });
                if (byGoogle && byGoogle.id !== byPhone?.id) throw new GoogleConflict();
            }
            await consumeOtp(tx, challengeId);
            const now = new Date();
            const googleFields = google ? { googleId: google.googleId, email: google.email } : {};
            // upsert: two first sign-ins racing can't create two customers for one phone
            let customer = await tx.customer.upsert({
                where: { phone },
                create: { phone, phoneVerifiedAt: now, ...googleFields },
                update: googleFields,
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
        if (err instanceof GoogleConflict) return res.status(409).json({ error: "google_conflict" });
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
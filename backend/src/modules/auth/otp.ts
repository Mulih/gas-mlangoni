import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { prisma } from "../../lib/prisma";
import type { OtpPurpose, Prisma } from "../../generated/prisma/client";
import type { SmsSender } from "./sms";
import { SmsFailedError } from "./sms";

export const OTP_TTL_MS = 5 * 60_000;       // a code works for 5 minutes
export const MAX_ATTEMPTS = 5;              // wrong guesses allowed per code
const RESEND_GAP_MS = 60_000;               // at most one SMS per phone per minute
const HOURLY_LIMIT = 5;                     // ...and five per hour
const HOUR_MS = 60 * 60_000;

// Stable codes the apps map to their own copy; never compare message text
export type OtpErrorCode =
    | "invalid_code"
    | "code_expired"
    | "too_many_attempts"
    | "rate_limited"
    | "sms_failed";

export class OtpError extends Error {
    constructor(
        public readonly code: OtpErrorCode,
        public readonly extra: { attemptsLeft?: number; retryAfterSec?: number } = {},
    ) {
        super(code);
    }
}

// Read at call time so tests can set it first; an empty secret would make codes guessable from the DB
function otpSecret(): string {
    const s = process.env.OTP_SECRET;
    if (!s) throw new Error("OTP_SECRET is not set");
    return s;
}

// We store only this hash. Phone and purpose are mixed in, so a hash copied
// from one row can't be replayed for another number or another purpose.
function hashCode(phone: string, purpose: OtpPurpose, code: string): string {
    return createHmac("sha256", otpSecret()).update(`${phone}:${purpose}:${code}`).digest("hex");
}

const secondsUntil = (ms: number) => Math.max(1, Math.ceil(ms / 1000));

// Sends a fresh 6-digit code to an already-normalised phone.
// Any older unused code for the same phone+purpose stops working.
export async function requestOtp(phone: string, purpose: OtpPurpose, sms: SmsSender) {
    const now = Date.now();

    // One query answers both limits: newest first, everything from the last hour.
    // Counted across purposes, because every SMS costs money whatever it's for.
    const recent = await prisma.otpChallenge.findMany({
        where: { phone, createdAt: { gt: new Date(now - HOUR_MS) } },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
    });
    const newest = recent[0];
    if (newest && now - newest.createdAt.getTime() < RESEND_GAP_MS) {
        const retryAfterSec = secondsUntil(newest.createdAt.getTime() + RESEND_GAP_MS - now);
        throw new OtpError("rate_limited", { retryAfterSec });
    }
    if (recent.length >= HOURLY_LIMIT) {
        // a slot frees up when the oldest code in the window turns an hour old
        const oldest = recent[recent.length - 1]!;
        const retryAfterSec = secondsUntil(oldest.createdAt.getTime() + HOUR_MS - now);
        throw new OtpError("rate_limited", { retryAfterSec });
    }

    // randomInt is cryptographically secure (Math.random is not); padStart keeps "004213" six digits
    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");

    // Retire older codes and store the new one together, so there's never a moment with two live codes
    const challenge = await prisma.$transaction(async (tx) => {
        await tx.otpChallenge.updateMany({
            where: { phone, purpose, consumedAt: null },
            data: { consumedAt: new Date(now) },
        });
        return tx.otpChallenge.create({
            data: {
                phone,
                purpose,
                codeHash: hashCode(phone, purpose, code),
                expiresAt: new Date(now + OTP_TTL_MS),
            },
            select: { id: true },
        });
    });

    try {
        await sms.send(phone, `Your Gas Mlangoni code is ${code}. It expires in 5 minutes. Don't share it with anyone.`);
    } catch (err) {
        // The user never got it: delete the row so it doesn't use up their rate limit
        await prisma.otpChallenge.delete({ where: { id: challenge.id } });
        if (err instanceof SmsFailedError) throw new OtpError("sms_failed");
        throw err;
    }

    return { retryAfterSec: RESEND_GAP_MS / 1000 };
}

// Checks a code against the newest live challenge. Does NOT consume it: the caller
// calls consumeOtp inside the same transaction that signs the user in, so a crash
// in between can't burn the code without creating a session.
export async function verifyOtp(phone: string, purpose: OtpPurpose, code: string) {
    const challenge = await prisma.otpChallenge.findFirst({
        where: { phone, purpose, consumedAt: null },
        orderBy: { createdAt: "desc" },
    });
    if (!challenge || challenge.expiresAt.getTime() <= Date.now()) {
        throw new OtpError("code_expired");
    }

    // Count the attempt BEFORE comparing, with a condition in the WHERE.
    // Two guesses arriving at once can't both slip under the limit: the database
    // only lets the increment through while attempts < MAX_ATTEMPTS.
    const bumped = await prisma.otpChallenge.updateMany({
        where: { id: challenge.id, attempts: { lt: MAX_ATTEMPTS } },
        data: { attempts: { increment: 1 } },
    });
    if (bumped.count === 0) throw new OtpError("too_many_attempts");

    // timingSafeEqual takes the same time however many characters match,
    // so response timing can't leak how close a guess was
    const expected = Buffer.from(challenge.codeHash, "hex");
    const given = Buffer.from(hashCode(phone, purpose, code), "hex");
    if (!timingSafeEqual(expected, given)) {
        const attemptsLeft = MAX_ATTEMPTS - (challenge.attempts + 1);
        if (attemptsLeft <= 0) throw new OtpError("too_many_attempts");
        throw new OtpError("invalid_code", { attemptsLeft });
    }

    return { challengeId: challenge.id };
}

// Marks a verified code as used. Call it inside the sign-in transaction.
// The consumedAt: null condition means only one of two racing requests can win.
export async function consumeOtp(tx: Prisma.TransactionClient, challengeId: string) {
    const used = await tx.otpChallenge.updateMany({
        where: { id: challengeId, consumedAt: null },
        data: { consumedAt: new Date() },
    });
    if (used.count === 0) throw new OtpError("code_expired");
}

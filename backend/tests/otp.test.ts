import { it, expect, vi, beforeEach, afterEach } from "vitest";

// A tiny in-memory otp_challenges table. It understands only the where-shapes otp.ts uses,
// which keeps the fake honest: a new query shape in otp.ts fails here until it's modelled.
const { db, rows } = vi.hoisted(() => {
    type Row = {
        id: string; phone: string; purpose: string; codeHash: string;
        expiresAt: Date; attempts: number; consumedAt: Date | null; createdAt: Date;
    };
    const rows: Row[] = [];
    let nextId = 1;

    // where: { id?, phone?, purpose?, consumedAt?: null, createdAt?: { gt }, attempts?: { lt } }
    const matches = (r: Row, w: Record<string, any>) =>
        (w.id === undefined || r.id === w.id) &&
        (w.phone === undefined || r.phone === w.phone) &&
        (w.purpose === undefined || r.purpose === w.purpose) &&
        (w.consumedAt === undefined || r.consumedAt === w.consumedAt) &&
        (w.createdAt === undefined || r.createdAt > w.createdAt.gt) &&
        (w.attempts === undefined || r.attempts < w.attempts.lt);

    const newestFirst = (a: Row, b: Row) => b.createdAt.getTime() - a.createdAt.getTime();

    // Like real Prisma, reads return copies: later updates must not change what the caller already read
    const found = (where: object) => rows.filter((r) => matches(r, where)).sort(newestFirst).map((r) => ({ ...r }));

    const otpChallenge = {
        findMany: async ({ where }: any) => found(where),
        findFirst: async ({ where }: any) => found(where)[0] ?? null,
        create: async ({ data }: any) => {
            const row = { id: `c${nextId++}`, attempts: 0, consumedAt: null, createdAt: new Date(), ...data };
            rows.push(row);
            return row;
        },
        updateMany: async ({ where, data }: any) => {
            const hit = rows.filter((r) => matches(r, where));
            for (const r of hit) {
                if (data.consumedAt) r.consumedAt = data.consumedAt;
                if (data.attempts?.increment) r.attempts += data.attempts.increment;
            }
            return { count: hit.length };
        },
        delete: async ({ where }: any) => {
            rows.splice(rows.findIndex((r) => r.id === where.id), 1);
        },
    };
    const db = { otpChallenge, $transaction: async (fn: any) => fn({ otpChallenge }) };
    return { db, rows };
});

vi.mock("../src/lib/prisma", () => ({ prisma: db }));

import { requestOtp, verifyOtp, consumeOtp, OtpError, MAX_ATTEMPTS } from "../src/modules/auth/otp";
import { SmsFailedError, type SmsSender } from "../src/modules/auth/sms";

const PHONE = "+254712345678";

// Remembers every SMS so tests can read the code out of it, like a user would
let inbox: string[];
const sms: SmsSender = { send: async (_to, message) => { inbox.push(message); } };
const lastCode = () => inbox.at(-1)!.match(/\d{6}/)![0];

beforeEach(() => {
    rows.length = 0;
    inbox = [];
    vi.useFakeTimers({ toFake: ["Date"] });          // only fake the clock; promises still run normally
    vi.setSystemTime(new Date("2026-11-08T10:00:00Z"));
});
afterEach(() => vi.useRealTimers());

// Expects the promise to fail with an OtpError carrying this code (and optional extras)
async function expectOtpError(p: Promise<unknown>, code: string, extra?: object) {
    const err = await p.then(() => null, (e) => e);
    expect(err).toBeInstanceOf(OtpError);
    expect(err.code).toBe(code);
    if (extra) expect(err.extra).toMatchObject(extra);
}

const advance = (ms: number) => vi.setSystemTime(Date.now() + ms);

it("texts a 6-digit code and stores only its hash", async () => {
    await expect(requestOtp(PHONE, "SIGN_IN", sms)).resolves.toEqual({ retryAfterSec: 60 });
    expect(lastCode()).toMatch(/^\d{6}$/);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0]!.codeHash).not.toContain(lastCode());
});

it("accepts the right code and returns the challenge to consume", async () => {
    await requestOtp(PHONE, "SIGN_IN", sms);
    await expect(verifyOtp(PHONE, "SIGN_IN", lastCode())).resolves.toEqual({ challengeId: rows[0]!.id });
});

it("counts down tries on wrong codes, then locks the code", async () => {
    await requestOtp(PHONE, "SIGN_IN", sms);
    const wrong = lastCode() === "000000" ? "111111" : "000000";

    for (let left = MAX_ATTEMPTS - 1; left >= 1; left--) {
        await expectOtpError(verifyOtp(PHONE, "SIGN_IN", wrong), "invalid_code", { attemptsLeft: left });
    }
    await expectOtpError(verifyOtp(PHONE, "SIGN_IN", wrong), "too_many_attempts");
    // even the right code is refused now: the guesses are used up
    await expectOtpError(verifyOtp(PHONE, "SIGN_IN", lastCode()), "too_many_attempts");
});

it("refuses a code after 5 minutes", async () => {
    await requestOtp(PHONE, "SIGN_IN", sms);
    advance(5 * 60_000);
    await expectOtpError(verifyOtp(PHONE, "SIGN_IN", lastCode()), "code_expired");
});

it("refuses a code sent for a different purpose", async () => {
    await requestOtp(PHONE, "RIDER_PHONE", sms);
    await expectOtpError(verifyOtp(PHONE, "SIGN_IN", lastCode()), "code_expired");
});

it("a newer code replaces the older one", async () => {
    await requestOtp(PHONE, "SIGN_IN", sms);
    const first = lastCode();
    advance(61_000);
    await requestOtp(PHONE, "SIGN_IN", sms);
    if (first !== lastCode()) {
        await expectOtpError(verifyOtp(PHONE, "SIGN_IN", first), "invalid_code");
    }
    await expect(verifyOtp(PHONE, "SIGN_IN", lastCode())).resolves.toBeTruthy();
});

it("allows one SMS a minute per phone", async () => {
    await requestOtp(PHONE, "SIGN_IN", sms);
    advance(20_000);
    await expectOtpError(requestOtp(PHONE, "SIGN_IN", sms), "rate_limited", { retryAfterSec: 40 });
    expect(inbox).toHaveLength(1);
});

it("allows five SMS an hour per phone", async () => {
    for (let i = 0; i < 5; i++) {
        await requestOtp(PHONE, "SIGN_IN", sms);
        advance(61_000);
    }
    // the first one was sent 5 x 61s ago; it leaves the window at the 1-hour mark
    await expectOtpError(requestOtp(PHONE, "SIGN_IN", sms), "rate_limited", { retryAfterSec: 3600 - 305 });
});

it("deletes the code and reports sms_failed when the SMS can't be sent", async () => {
    const broken: SmsSender = { send: async () => { throw new SmsFailedError("no balance"); } };
    await expectOtpError(requestOtp(PHONE, "SIGN_IN", broken), "sms_failed");
    expect(rows).toHaveLength(0);
    // and the failed attempt doesn't block a retry
    await expect(requestOtp(PHONE, "SIGN_IN", sms)).resolves.toBeTruthy();
});

it("a code can be consumed only once", async () => {
    await requestOtp(PHONE, "SIGN_IN", sms);
    const { challengeId } = await verifyOtp(PHONE, "SIGN_IN", lastCode());
    await consumeOtp(db as never, challengeId);
    await expectOtpError(consumeOtp(db as never, challengeId), "code_expired");
    await expectOtpError(verifyOtp(PHONE, "SIGN_IN", lastCode()), "code_expired");
});

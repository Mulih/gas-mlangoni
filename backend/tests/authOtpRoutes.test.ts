import { it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

// Fake database: the verify route upserts/updates customers inside a transaction
vi.mock("../src/lib/prisma", () => {
    const customer = { upsert: vi.fn(), update: vi.fn(), findUnique: vi.fn() };
    return { prisma: { customer, $transaction: async (fn: any) => fn({ customer }) } };
});

// Fake the OTP and session services (they have their own tests), keeping the real error classes
vi.mock("../src/modules/auth/otp", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../src/modules/auth/otp")>()),
    requestOtp: vi.fn(),
    verifyOtp: vi.fn(),
    consumeOtp: vi.fn(),
}));
vi.mock("../src/modules/auth/sessions", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../src/modules/auth/sessions")>()),
    createSession: vi.fn(),
    rotateSession: vi.fn(),
    revokeSession: vi.fn(),
}));

import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { requestOtp, verifyOtp, consumeOtp, OtpError } from "../src/modules/auth/otp";
import { createSession, rotateSession, revokeSession, SessionError } from "../src/modules/auth/sessions";
import { signSignupToken, signAccessToken } from "../src/modules/auth/tokens";

const mocks = {
    requestOtp: vi.mocked(requestOtp),
    verifyOtp: vi.mocked(verifyOtp),
    consumeOtp: vi.mocked(consumeOtp),
    createSession: vi.mocked(createSession),
    rotateSession: vi.mocked(rotateSession),
    revokeSession: vi.mocked(revokeSession),
    upsert: vi.mocked(prisma.customer.upsert),
    update: vi.mocked(prisma.customer.update),
    findUnique: vi.mocked(prisma.customer.findUnique),
};

const tokens = { accessToken: "acc", refreshToken: "ref", sessionId: "s-1" };

beforeEach(() => {
    Object.values(mocks).forEach((m) => m.mockReset());
    mocks.requestOtp.mockResolvedValue({ retryAfterSec: 60 });
    mocks.verifyOtp.mockResolvedValue({ challengeId: "c-1" });
    mocks.createSession.mockResolvedValue(tokens);
});

const post = (path: string, body: object) => request(app).post(path).send(body);

// ---- POST /auth/otp/request ----

it("normalises the phone and answers 202 with the resend delay", async () => {
    const res = await post("/api/v1/auth/otp/request", { phone: "0712 345 678" });
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ retryAfterSec: 60 });
    expect(mocks.requestOtp).toHaveBeenCalledWith("+254712345678", "SIGN_IN", expect.anything());
});

it("passes the rider purpose through", async () => {
    await post("/api/v1/auth/otp/request", { phone: "+254712345678", purpose: "RIDER_PHONE" });
    expect(mocks.requestOtp).toHaveBeenCalledWith("+254712345678", "RIDER_PHONE", expect.anything());
});

it("rejects a non-Kenyan number with invalid_phone", async () => {
    const res = await post("/api/v1/auth/otp/request", { phone: "+255712345678" });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "invalid_phone" });
    expect(mocks.requestOtp).not.toHaveBeenCalled();
});

it("maps rate limiting to 429 with retryAfterSec", async () => {
    mocks.requestOtp.mockRejectedValue(new OtpError("rate_limited", { retryAfterSec: 42 }));
    const res = await post("/api/v1/auth/otp/request", { phone: "0712345678" });
    expect(res.status).toBe(429);
    expect(res.body).toEqual({ error: "rate_limited", retryAfterSec: 42 });
});

it("maps an SMS failure to 502 sms_failed", async () => {
    mocks.requestOtp.mockRejectedValue(new OtpError("sms_failed"));
    const res = await post("/api/v1/auth/otp/request", { phone: "0712345678" });
    expect(res.status).toBe(502);
    expect(res.body).toEqual({ error: "sms_failed" });
});

// ---- POST /auth/otp/verify ----

const verify = (code = "123456") => post("/api/v1/auth/otp/verify", { phone: "0712345678", code });

it("signs in a new customer: creates them verified and returns tokens, name null", async () => {
    mocks.upsert.mockResolvedValue({
        id: "cust-1", phone: "+254712345678", name: null, email: null, phoneVerifiedAt: new Date(),
    } as never);
    const res = await verify();

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
        accessToken: "acc",
        refreshToken: "ref",
        customer: { id: "cust-1", phone: "+254712345678", name: null, email: null },
    });
    expect(mocks.verifyOtp).toHaveBeenCalledWith("+254712345678", "SIGN_IN", "123456");
    expect(mocks.consumeOtp).toHaveBeenCalledWith(expect.anything(), "c-1");
    expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({
        where: { phone: "+254712345678" },
        create: { phone: "+254712345678", phoneVerifiedAt: expect.any(Date) },
    }));
    expect(mocks.createSession).toHaveBeenCalledWith(expect.anything(), { userType: "CUSTOMER", userId: "cust-1" });
    expect(mocks.update).not.toHaveBeenCalled();
});

it("marks a pre-OTP customer's phone as verified on their first code sign-in", async () => {
    mocks.upsert.mockResolvedValue({
        id: "cust-2", phone: "+254712345678", name: "Amina", email: null, phoneVerifiedAt: null,
    } as never);
    mocks.update.mockResolvedValue({
        id: "cust-2", phone: "+254712345678", name: "Amina", email: null, phoneVerifiedAt: new Date(),
    } as never);
    const res = await verify();

    expect(res.status).toBe(200);
    expect(res.body.customer.name).toBe("Amina");
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: "cust-2" },
        data: { phoneVerifiedAt: expect.any(Date) },
    }));
});

it("reports a wrong code with attemptsLeft and opens no session", async () => {
    mocks.verifyOtp.mockRejectedValue(new OtpError("invalid_code", { attemptsLeft: 3 }));
    const res = await verify();
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "invalid_code", attemptsLeft: 3 });
    expect(mocks.createSession).not.toHaveBeenCalled();
});

it("maps too many attempts to 429", async () => {
    mocks.verifyOtp.mockRejectedValue(new OtpError("too_many_attempts"));
    expect((await verify()).status).toBe(429);
});

it("rejects a code that isn't 6 digits before checking anything", async () => {
    expect((await verify("12345")).status).toBe(400);
    expect(mocks.verifyOtp).not.toHaveBeenCalled();
});

// ---- POST /auth/otp/verify with a Google sign-up token ----

const googleToken = signSignupToken({ sub: "g-1", email: "w@gmail.com" });
const verifyWithGoogle = (token = googleToken) =>
    request(app).post("/api/v1/auth/otp/verify").set("Authorization", `Bearer ${token}`).send({ phone: "0712345678", code: "123456" });
const newCustomer = { id: "cust-9", phone: "+254712345678", name: null, email: "w@gmail.com", phoneVerifiedAt: new Date() };

it("creates a new customer with the Google account attached", async () => {
    mocks.findUnique.mockResolvedValue(null);              // nobody has this phone or this Google account
    mocks.upsert.mockResolvedValue(newCustomer as never);
    const res = await verifyWithGoogle();
    expect(res.status).toBe(200);
    expect(res.body.customer).toEqual({ id: "cust-9", phone: "+254712345678", name: null, email: "w@gmail.com" });
    expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({
        where: { phone: "+254712345678" },
        create: { phone: "+254712345678", phoneVerifiedAt: expect.any(Date), googleId: "g-1", email: "w@gmail.com" },
        update: { googleId: "g-1", email: "w@gmail.com" },
    }));
    expect(mocks.consumeOtp).toHaveBeenCalled();
});

it("attaches the Google account to the existing customer with this phone", async () => {
    mocks.findUnique
        .mockResolvedValueOnce({ id: "cust-2", googleId: null } as never)   // by phone: an existing customer, no Google yet
        .mockResolvedValueOnce(null);                                         // by Google id: nobody
    mocks.upsert.mockResolvedValue({ ...newCustomer, id: "cust-2", name: "Amina" } as never);
    const res = await verifyWithGoogle();
    expect(res.status).toBe(200);
    expect(res.body.customer.name).toBe("Amina");
    expect(mocks.createSession).toHaveBeenCalledWith(expect.anything(), { userType: "CUSTOMER", userId: "cust-2" });
});

it("refuses with google_conflict when the phone's customer has a different Google account, without using the code", async () => {
    mocks.findUnique.mockResolvedValueOnce({ id: "cust-2", googleId: "g-other" } as never);
    const res = await verifyWithGoogle();
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "google_conflict" });
    expect(mocks.consumeOtp).not.toHaveBeenCalled();
    expect(mocks.upsert).not.toHaveBeenCalled();
});

it("refuses with google_conflict when this Google account belongs to another customer", async () => {
    mocks.findUnique
        .mockResolvedValueOnce(null)                                          // by phone: nobody
        .mockResolvedValueOnce({ id: "cust-7" } as never);                    // by Google id: someone else
    const res = await verifyWithGoogle();
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "google_conflict" });
    expect(mocks.createSession).not.toHaveBeenCalled();
});

it("refuses a forged or wrong-kind token with 401 before checking the code", async () => {
    const riderAccess = signAccessToken({ sub: "r-1", role: "rider", sid: "s-1" });
    for (const token of ["not-a-jwt", riderAccess]) {
        const res = await verifyWithGoogle(token);
        expect(res.status).toBe(401);
        expect(res.body).toEqual({ error: "invalid_signup_token" });
    }
    expect(mocks.verifyOtp).not.toHaveBeenCalled();
});

it("plain code sign-in never touches Google fields", async () => {
    mocks.upsert.mockResolvedValue({ ...newCustomer, email: null } as never);
    await verify();
    expect(mocks.findUnique).not.toHaveBeenCalled();
    expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: {} }));
});

// ---- POST /auth/refresh and /auth/logout ----

it("refresh returns the new pair", async () => {
    mocks.rotateSession.mockResolvedValue({ accessToken: "acc2", refreshToken: "ref2" });
    const res = await post("/api/v1/auth/refresh", { refreshToken: "ref" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ accessToken: "acc2", refreshToken: "ref2" });
});

it("refresh with a reused token is 401 refresh_reused", async () => {
    mocks.rotateSession.mockRejectedValue(new SessionError("refresh_reused"));
    const res = await post("/api/v1/auth/refresh", { refreshToken: "old" });
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "refresh_reused" });
});

it("logout is 204 and revokes the session", async () => {
    const res = await post("/api/v1/auth/logout", { refreshToken: "ref" });
    expect(res.status).toBe(204);
    expect(mocks.revokeSession).toHaveBeenCalledWith("ref");
});

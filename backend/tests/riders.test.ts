import { it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

// Fake database: only the calls these routes make. Sign-up creates the rider inside a transaction.
vi.mock("../src/lib/prisma", () => {
    const rider = { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() };
    return {
        prisma: { rider, order: { findFirst: vi.fn() }, $transaction: async (fn: any) => fn({ rider }) },
    };
});

// Fake the OTP and session services (they have their own tests), keeping the real error classes
vi.mock("../src/modules/auth/otp", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../src/modules/auth/otp")>()),
    verifyOtp: vi.fn(),
    consumeOtp: vi.fn(),
}));
vi.mock("../src/modules/auth/sessions", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../src/modules/auth/sessions")>()),
    createSession: vi.fn(),
}));

import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { signAccessToken, signSignupToken } from "../src/modules/auth/tokens";
import { verifyOtp, consumeOtp, OtpError } from "../src/modules/auth/otp";
import { createSession } from "../src/modules/auth/sessions";

const findRider = vi.mocked(prisma.rider.findUnique);   // typed handles on the fakes
const createRider = vi.mocked(prisma.rider.create);
const updateRider = vi.mocked(prisma.rider.update);
const setRiderStatus = vi.mocked(prisma.rider.updateMany);
const findOrder = vi.mocked(prisma.order.findFirst);
const checkCode = vi.mocked(verifyOtp);
const useCode = vi.mocked(consumeOtp);
const openSession = vi.mocked(createSession);

beforeEach(() => {
    vi.resetAllMocks();                                  // every test starts with fakes that return nothing
    checkCode.mockResolvedValue({ challengeId: "ch-1" });   // default: the code is right
    openSession.mockResolvedValue({ accessToken: "acc", refreshToken: "ref", sessionId: "s-1" });
});

// Ready-made tokens and a helper that turns one into a header
const googleToken = signSignupToken({ sub: "g-1", email: "a@b.co" });               // signed in, not signed up
const riderToken = signAccessToken({ sub: "r-1", role: "rider", sid: "s-9" });      // signed-up rider r-1
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const adminKey = { "x-admin-key": "test-admin-key" };                               // matches setup.ts
const signUpBody = { name: "Peter", phone: "0712 345 678", code: "123456" };
const signUp = (body: object = signUpBody, token = googleToken) =>
    request(app).post("/api/v1/riders/me").set(auth(token)).send(body);

// ---- Sign-up: POST /riders/me ----

it("signs up a PENDING rider with a verified phone and opens a session", async () => {
    findRider.mockResolvedValue(null);                   // no rider with this Google id, none with this phone
    createRider.mockResolvedValue({ id: "r-1", approvalStatus: "PENDING" } as never);
    const res = await signUp();

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ accessToken: "acc", refreshToken: "ref", rider: { id: "r-1", approvalStatus: "PENDING" } });
    expect(checkCode).toHaveBeenCalledWith("+254712345678", "RIDER_PHONE", "123456");   // phone normalised first
    expect(useCode).toHaveBeenCalledWith(expect.anything(), "ch-1");
    expect(createRider).toHaveBeenCalledWith(expect.objectContaining({
        // identity comes from the token, not the body
        data: { name: "Peter", phone: "+254712345678", googleId: "g-1", email: "a@b.co", phoneVerifiedAt: expect.any(Date) },
    }));
    expect(openSession).toHaveBeenCalledWith(expect.anything(), { userType: "RIDER", userId: "r-1" });
});

it("returns 409 already_signed_up without checking the code", async () => {
    findRider.mockResolvedValueOnce({ id: "r-1" } as never);             // Google id already taken
    const res = await signUp();
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "already_signed_up" });
    expect(checkCode).not.toHaveBeenCalled();
    expect(createRider).not.toHaveBeenCalled();
});

it("reports a wrong code with attemptsLeft and creates no rider", async () => {
    findRider.mockResolvedValue(null);
    checkCode.mockRejectedValue(new OtpError("invalid_code", { attemptsLeft: 2 }));
    const res = await signUp();
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "invalid_code", attemptsLeft: 2 });
    expect(createRider).not.toHaveBeenCalled();
    expect(openSession).not.toHaveBeenCalled();
});

it("returns 409 phone_taken only after the code is verified, leaving the code unused", async () => {
    findRider.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "r-2" } as never); // Google id free, phone taken
    const res = await signUp();
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "phone_taken" });                  // the app shows its own message for this
    expect(checkCode).toHaveBeenCalled();
    expect(useCode).not.toHaveBeenCalled();
    expect(createRider).not.toHaveBeenCalled();
});

it("returns 400 invalid_phone for a non-Kenyan number", async () => {
    const res = await signUp({ ...signUpBody, phone: "+255712345678" });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "invalid_phone" });
    expect(checkCode).not.toHaveBeenCalled();
});

it("returns 400 when the code is missing", async () => {
    const res = await signUp({ name: "Peter", phone: "0712345678" });
    expect(res.status).toBe(400);
    expect(checkCode).not.toHaveBeenCalled();
});

it("refuses sign-up with a rider token", async () => {
    expect((await signUp(signUpBody, riderToken)).status).toBe(403);     // already a rider; sign-up needs a sign-up token
});

// ---- Profile and jobs ----

it("returns the profile for a PENDING rider", async () => {
    findRider.mockResolvedValue({ id: "r-1", name: "Peter", approvalStatus: "PENDING" } as never);
    const res = await request(app).get("/api/v1/riders/me").set(auth(riderToken));
    expect(res.status).toBe(200);
    expect(res.body.approvalStatus).toBe("PENDING");                    // the app uses this to show the Waiting screen
});

it("hides current-order from a PENDING rider", async () => {
    findRider.mockResolvedValue({ id: "r-1", approvalStatus: "PENDING" } as never);
    expect((await request(app).get("/api/v1/riders/me/current-order").set(auth(riderToken))).status).toBe(403);
});

it("returns 401 on current-order without a token", async () => {
    expect((await request(app).get("/api/v1/riders/me/current-order")).status).toBe(401);
});

it("returns 403 on current-order with a customer token", async () => {
    const res = await request(app).get("/api/v1/riders/me/current-order").set(auth(signAccessToken({ sub: "c-1", role: "customer", sid: "s-1" })));
    expect(res.status).toBe(403);
});

it("returns the current order of an approved rider, looked up by the token's rider id", async () => {
    findRider.mockResolvedValue({ id: "r-1", approvalStatus: "APPROVED" } as never);
    findOrder.mockResolvedValue(null);                                   // no job right now
    const res = await request(app).get("/api/v1/riders/me/current-order").set(auth(riderToken));
    expect(res.status).toBe(200);
    expect(findOrder).toHaveBeenCalledWith(expect.objectContaining({
        where: { riderId: "r-1", status: { in: ["EN_ROUTE", "ASSIGNED"] } },
    }));
});

it("saves a push token for the signed-in rider", async () => {
    const res = await request(app).patch("/api/v1/riders/me/push-token").set(auth(riderToken)).send({ pushToken: "ExponentPushToken[x]" });
    expect(res.status).toBe(204);
    expect(updateRider).toHaveBeenCalledWith({ where: { id: "r-1" }, data: { pushToken: "ExponentPushToken[x]" } });
});

// ---- Going online and offline ----

const approvedRider = { id: "r-1", approvalStatus: "APPROVED", status: "OFFLINE" };

it("puts an approved rider online", async () => {
    findRider.mockResolvedValue(approvedRider as never);
    setRiderStatus.mockResolvedValue({ count: 1 });
    const res = await request(app).patch("/api/v1/riders/me/availability").set(auth(riderToken)).send({ available: true });
    expect(res.status).toBe(200);
    // Only this rider, and never while on a delivery
    expect(setRiderStatus).toHaveBeenCalledWith({
        where: { id: "r-1", status: { not: "ON_DELIVERY" } },
        data: { status: "AVAILABLE" },
    });
});

it("takes a rider offline", async () => {
    findRider.mockResolvedValue(approvedRider as never);
    setRiderStatus.mockResolvedValue({ count: 1 });
    const res = await request(app).patch("/api/v1/riders/me/availability").set(auth(riderToken)).send({ available: false });
    expect(res.status).toBe(200);
    expect(setRiderStatus).toHaveBeenCalledWith(expect.objectContaining({ data: { status: "OFFLINE" } }));
});

it("returns 409 on_delivery for a rider in the middle of a delivery", async () => {
    findRider.mockResolvedValue(approvedRider as never);
    // The conditional update matched nothing: the rider is ON_DELIVERY
    setRiderStatus.mockResolvedValue({ count: 0 });
    const res = await request(app).patch("/api/v1/riders/me/availability").set(auth(riderToken)).send({ available: false });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "on_delivery" });
});

it("refuses a PENDING rider with 403", async () => {
    findRider.mockResolvedValue({ id: "r-1", approvalStatus: "PENDING" } as never);
    const res = await request(app).patch("/api/v1/riders/me/availability").set(auth(riderToken)).send({ available: true });
    expect(res.status).toBe(403);
    expect(setRiderStatus).not.toHaveBeenCalled();
});

it("returns 400 when available isn't true or false", async () => {
    findRider.mockResolvedValue(approvedRider as never);
    const res = await request(app).patch("/api/v1/riders/me/availability").set(auth(riderToken)).send({ available: "yes" });
    expect(res.status).toBe(400);
    expect(setRiderStatus).not.toHaveBeenCalled();
});

// ---- Admin approval ----

it("approves a rider with the admin key", async () => {
    findRider.mockResolvedValue({ id: "r-1" } as never);
    updateRider.mockResolvedValue({ id: "r-1", approvalStatus: "APPROVED" } as never);
    const res = await request(app).patch("/api/v1/riders/r-1/approval").set(adminKey).send({ status: "APPROVED" });
    expect(res.status).toBe(200);
    expect(updateRider).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "r-1" }, data: { approvalStatus: "APPROVED" } }));
});

it("refuses approval without the admin key", async () => {
    expect((await request(app).patch("/api/v1/riders/r-1/approval").send({ status: "APPROVED" })).status).toBe(401);
});

it("returns 404 when approving a rider that doesn't exist", async () => {
    findRider.mockResolvedValue(null);
    expect((await request(app).patch("/api/v1/riders/nope/approval").set(adminKey).send({ status: "APPROVED" })).status).toBe(404);
});

it("no longer accepts the open POST /riders", async () => {
    expect((await request(app).post("/api/v1/riders").send({ name: "X", phone: "+254700000000" })).status).toBe(404);
});
import { it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

// Fake database: only the calls these routes make. Sign-up creates the rider inside a transaction.
vi.mock("../src/lib/prisma", () => {
    const rider = { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() };
    const order = { findFirst: vi.fn(), updateMany: vi.fn() };
    const payout = { createMany: vi.fn() };
    const riderLocation = { upsert: vi.fn() };
    const riderOffer = { findFirst: vi.fn() };
    return {
        prisma: { rider, order, payout, riderLocation, riderOffer, $transaction: async (fn: any) => fn({ rider, order, payout }) },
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

// Accepting and declining have their own tests (riderOffers.test.ts)
vi.mock("../src/modules/orders/riderOffers", () => ({ acceptOffer: vi.fn(), declineOffer: vi.fn() }));

import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { signAccessToken, signSignupToken } from "../src/modules/auth/tokens";
import { verifyOtp, consumeOtp, OtpError } from "../src/modules/auth/otp";
import { createSession } from "../src/modules/auth/sessions";
import { acceptOffer, declineOffer } from "../src/modules/orders/riderOffers";

const findRider = vi.mocked(prisma.rider.findUnique);   // typed handles on the fakes
const createRider = vi.mocked(prisma.rider.create);
const updateRider = vi.mocked(prisma.rider.update);
const setRiderStatus = vi.mocked(prisma.rider.updateMany);
const findOrder = vi.mocked(prisma.order.findFirst);
const updateOrders = vi.mocked(prisma.order.updateMany);
const createPayouts = vi.mocked(prisma.payout.createMany);
const saveLocation = vi.mocked(prisma.riderLocation.upsert);
const findOffer = vi.mocked(prisma.riderOffer.findFirst);
const accept = vi.mocked(acceptOffer);
const decline = vi.mocked(declineOffer);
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
        where: { riderId: "r-1", status: { in: ["ASSIGNED", "EN_ROUTE", "AUDIT_IN_PROGRESS"] } },
        omit: { deliveryCode: true },                                    // the rider must hear the code, not read it
    }));
});

// ---- Completing a delivery with the customer's code ----

// K-Gas 13kg refill at 3,200 + 200 delivery = 3,400; the customer has confirmed the weight
const waitingOrder = {
    id: "o-1", status: "AUDIT_IN_PROGRESS", deliveryCode: "4821", deliveryCodeAttempts: 0,
    vendorId: "v-1", totalAmount: "3400", orderType: "REFILL",
    vendor: { payoutPhone: "+254700000001" }, rider: { phone: "+254712345678" },
};
const complete = (code: string) => request(app).post("/api/v1/riders/me/current-order/complete").set(auth(riderToken)).send({ code });

it("completes the delivery with the right code, frees the rider and records both payouts", async () => {
    findRider.mockResolvedValue({ id: "r-1", approvalStatus: "APPROVED" } as never);
    findOrder.mockResolvedValue(waitingOrder as never);
    updateOrders.mockResolvedValue({ count: 1 });   // the try is counted, then the order moves

    const res = await complete("4821");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ orderId: "o-1", status: "DELIVERED", earnings: 180 });
    // Only the rider's own order that is waiting for a code
    expect(findOrder).toHaveBeenCalledWith(expect.objectContaining({ where: { riderId: "r-1", status: "AUDIT_IN_PROGRESS" } }));
    // Only from AUDIT_IN_PROGRESS, and the code is used up
    expect(updateOrders).toHaveBeenCalledWith({
        where: { id: "o-1", status: "AUDIT_IN_PROGRESS" },
        data: { status: "DELIVERED", deliveryCode: null },
    });
    expect(setRiderStatus).toHaveBeenCalledWith({ where: { id: "r-1", status: "ON_DELIVERY" }, data: { status: "AVAILABLE" } });
    // 5% off 3,200 for the vendor, 10% off 200 for the rider
    expect(createPayouts).toHaveBeenCalledWith({
        data: [
            { orderId: "o-1", recipient: "VENDOR", recipientId: "v-1", phone: "+254700000001", amount: 3040 },
            { orderId: "o-1", recipient: "RIDER", recipientId: "r-1", phone: "+254712345678", amount: 180 },
        ],
    });
});

it("refuses a wrong code with the tries left, and completes nothing", async () => {
    findRider.mockResolvedValue({ id: "r-1", approvalStatus: "APPROVED" } as never);
    findOrder.mockResolvedValue({ ...waitingOrder, deliveryCodeAttempts: 2 } as never);
    updateOrders.mockResolvedValue({ count: 1 });

    const res = await complete("1111");

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "invalid_code", attemptsLeft: 2 });   // this was try 3 of 5
    // The try was counted, atomically and only under the limit
    expect(updateOrders).toHaveBeenCalledWith({
        where: { id: "o-1", deliveryCodeAttempts: { lt: 5 } },
        data: { deliveryCodeAttempts: { increment: 1 } },
    });
    expect(updateOrders).toHaveBeenCalledTimes(1);
    expect(createPayouts).not.toHaveBeenCalled();
    expect(setRiderStatus).not.toHaveBeenCalled();
});

it("locks the code after 5 wrong tries, even for the right code", async () => {
    findRider.mockResolvedValue({ id: "r-1", approvalStatus: "APPROVED" } as never);
    findOrder.mockResolvedValue({ ...waitingOrder, deliveryCodeAttempts: 5 } as never);
    updateOrders.mockResolvedValue({ count: 0 });   // the limit was already reached

    const res = await complete("4821");

    expect(res.status).toBe(429);
    expect(res.body).toEqual({ error: "code_locked" });
    expect(createPayouts).not.toHaveBeenCalled();
});

it("returns 409 no_code_yet before the customer has confirmed the weight", async () => {
    findRider.mockResolvedValue({ id: "r-1", approvalStatus: "APPROVED" } as never);
    findOrder.mockResolvedValue(null);   // no order of this rider in AUDIT_IN_PROGRESS
    const res = await complete("4821");
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "no_code_yet" });
});

it("creates no second set of payouts when the same code arrives twice", async () => {
    findRider.mockResolvedValue({ id: "r-1", approvalStatus: "APPROVED" } as never);
    findOrder.mockResolvedValue(waitingOrder as never);
    updateOrders
        .mockResolvedValueOnce({ count: 1 })    // the try is counted
        .mockResolvedValueOnce({ count: 0 });   // but the first request already delivered it
    const res = await complete("4821");
    expect(res.status).toBe(409);
    expect(createPayouts).not.toHaveBeenCalled();
    expect(setRiderStatus).not.toHaveBeenCalled();
});

it("refuses a PENDING rider and a code that isn't 4 digits", async () => {
    findRider.mockResolvedValue({ id: "r-1", approvalStatus: "PENDING" } as never);
    expect((await complete("4821")).status).toBe(403);
    findRider.mockResolvedValue({ id: "r-1", approvalStatus: "APPROVED" } as never);
    expect((await complete("48")).status).toBe(400);
    expect(findOrder).not.toHaveBeenCalled();
});

// ---- Location, only while online ----

const sendLocation = (body: object) => request(app).post("/api/v1/riders/me/location").set(auth(riderToken)).send(body);

it("saves an online rider's position, replacing the last one", async () => {
    findRider.mockResolvedValue({ id: "r-1", approvalStatus: "APPROVED", status: "AVAILABLE" } as never);
    const res = await sendLocation({ lat: -1.29, lng: 36.78 });
    expect(res.status).toBe(204);
    expect(saveLocation).toHaveBeenCalledWith({
        where: { riderId: "r-1" },
        create: { riderId: "r-1", lat: -1.29, lng: 36.78 },
        update: { lat: -1.29, lng: 36.78 },
    });
});

it("never stores an offline rider's position", async () => {
    findRider.mockResolvedValue({ id: "r-1", approvalStatus: "APPROVED", status: "OFFLINE" } as never);
    const res = await sendLocation({ lat: -1.29, lng: 36.78 });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "offline" });
    expect(saveLocation).not.toHaveBeenCalled();
});

it("refuses a position that isn't on the map", async () => {
    findRider.mockResolvedValue({ id: "r-1", approvalStatus: "APPROVED", status: "AVAILABLE" } as never);
    expect((await sendLocation({ lat: 91, lng: 36.78 })).status).toBe(400);
    expect((await sendLocation({ lat: -1.29 })).status).toBe(400);
    expect(saveLocation).not.toHaveBeenCalled();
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
    // Only this rider, and never while answering an offer or on a delivery
    expect(setRiderStatus).toHaveBeenCalledWith({
        where: { id: "r-1", status: { in: ["OFFLINE", "AVAILABLE"] } },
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

it("returns 409 offer_pending while an offer is waiting for an answer", async () => {
    findRider
        .mockResolvedValueOnce(approvedRider as never)                          // requireApproved
        .mockResolvedValueOnce({ status: "OFFERED" } as never);                 // why the update matched nothing
    setRiderStatus.mockResolvedValue({ count: 0 });
    const res = await request(app).patch("/api/v1/riders/me/availability").set(auth(riderToken)).send({ available: false });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "offer_pending" });
});

// ---- Offers ----

it("shows the rider their open offer with the seconds left and what they'd earn, but no customer details", async () => {
    findRider.mockResolvedValue(approvedRider as never);
    const expiresAt = new Date(Date.now() + 20_000);
    findOffer.mockResolvedValue({ id: "of-1", expiresAt, order: { id: "o-1", brand: "K-Gas", size: "13kg" } } as never);
    const res = await request(app).get("/api/v1/riders/me/offer").set(auth(riderToken));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: "of-1", secondsLeft: 20, earnings: 180 });   // 200 minus 10%
    const query = findOffer.mock.calls[0][0]!;
    expect(query.where).toEqual({ riderId: "r-1", status: "PENDING", expiresAt: { gt: expect.any(Date) } });
    expect(JSON.stringify(query.select)).not.toContain("customer");
});

it("answers null when there's no open offer", async () => {
    findRider.mockResolvedValue(approvedRider as never);
    findOffer.mockResolvedValue(null);
    const res = await request(app).get("/api/v1/riders/me/offer").set(auth(riderToken));
    expect(res.status).toBe(200);
    expect(res.body).toBeNull();
});

it("accepts an offer for the rider in the token", async () => {
    findRider.mockResolvedValue(approvedRider as never);
    accept.mockResolvedValue("o-1");
    const res = await request(app).post("/api/v1/riders/me/offers/of-1/accept").set(auth(riderToken));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ orderId: "o-1" });
    expect(accept).toHaveBeenCalledWith("r-1", "of-1");
});

it("returns 409 offer_gone when the offer can no longer be accepted or declined", async () => {
    findRider.mockResolvedValue(approvedRider as never);
    accept.mockResolvedValue(null);
    decline.mockResolvedValue(false);
    const a = await request(app).post("/api/v1/riders/me/offers/of-1/accept").set(auth(riderToken));
    const d = await request(app).post("/api/v1/riders/me/offers/of-1/decline").set(auth(riderToken));
    expect([a.status, d.status]).toEqual([409, 409]);
    expect(a.body).toEqual({ error: "offer_gone" });
});

it("declines an offer", async () => {
    findRider.mockResolvedValue(approvedRider as never);
    decline.mockResolvedValue(true);
    const res = await request(app).post("/api/v1/riders/me/offers/of-1/decline").set(auth(riderToken));
    expect(res.status).toBe(204);
    expect(decline).toHaveBeenCalledWith("r-1", "of-1");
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
import { it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

// Fake database: the calls the vendor app's routes make
vi.mock("../src/lib/prisma", () => {
    const vendor = { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn() };
    const inventoryStock = { findMany: vi.fn(), upsert: vi.fn() };
    const cylinderPrice = { findMany: vi.fn() };
    const vendorOffer = { findMany: vi.fn() };
    const order = { findMany: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn() };
    return {
        prisma: { vendor, inventoryStock, cylinderPrice, vendorOffer, order, $transaction: async (fn: (tx: unknown) => unknown) => fn({ vendor }) },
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
// Accepting and declining have their own tests (vendorOffers.test.ts)
vi.mock("../src/modules/orders/vendorOffers", () => ({ acceptVendorOffer: vi.fn(), declineVendorOffer: vi.fn() }));

import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { signAccessToken, signSignupToken } from "../src/modules/auth/tokens";
import { verifyOtp, OtpError } from "../src/modules/auth/otp";
import { createSession } from "../src/modules/auth/sessions";
import { acceptVendorOffer, declineVendorOffer } from "../src/modules/orders/vendorOffers";
import { notifyOrder } from "../src/modules/realtime/realtime";   // a fake, from setup.ts

const findVendor = vi.mocked(prisma.vendor.findUnique);   // typed handles on the fakes
const listVendors = vi.mocked(prisma.vendor.findMany);
const createVendor = vi.mocked(prisma.vendor.create);
const updateVendor = vi.mocked(prisma.vendor.update);
const listStock = vi.mocked(prisma.inventoryStock.findMany);
const setStock = vi.mocked(prisma.inventoryStock.upsert);
const listPrices = vi.mocked(prisma.cylinderPrice.findMany);
const listOffers = vi.mocked(prisma.vendorOffer.findMany);
const listOrders = vi.mocked(prisma.order.findMany);
const findOrder = vi.mocked(prisma.order.findFirst);
const moveOrder = vi.mocked(prisma.order.updateMany);
const checkCode = vi.mocked(verifyOtp);
const openSession = vi.mocked(createSession);
const accept = vi.mocked(acceptVendorOffer);
const decline = vi.mocked(declineVendorOffer);

const googleToken = signSignupToken({ sub: "g-1", email: "shop@b.co" });
const vendorToken = signAccessToken({ sub: "v-1", role: "vendor", sid: "s-1" });
const riderToken = signAccessToken({ sub: "r-1", role: "rider", sid: "s-2" });
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const adminKey = { "x-admin-key": "test-admin-key" };

// Makes the vendor's permit status what the gate reads
const verified = () => findVendor.mockResolvedValue({ permitStatus: "VERIFIED", lat: -1.29 } as never);

beforeEach(() => {
    vi.resetAllMocks();
    checkCode.mockResolvedValue({ challengeId: "ch-1" });
    openSession.mockResolvedValue({ accessToken: "acc", refreshToken: "ref", sessionId: "s-1" });
});

// ---- Sign-up: POST /vendors/me ----

const signUpBody = {
    businessName: "Mama Gas", epraPermitNumber: "EPRA/123", payoutPhone: "0712 345 678", code: "123456", lat: -1.29, lng: 36.78,
};
const signUp = (body: object = signUpBody, token = googleToken) =>
    request(app).post("/api/v1/vendors/me").set(auth(token)).send(body);

it("signs up a PENDING vendor with a verified payout phone and opens a session", async () => {
    findVendor.mockResolvedValue(null);
    createVendor.mockResolvedValue({ id: "v-1", permitStatus: "PENDING" } as never);
    const res = await signUp();

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ accessToken: "acc", refreshToken: "ref", vendor: { id: "v-1", permitStatus: "PENDING" } });
    expect(checkCode).toHaveBeenCalledWith("+254712345678", "VENDOR_PHONE", "123456");
    expect(createVendor).toHaveBeenCalledWith(expect.objectContaining({
        // Google identity from the token; status and isOpen left to the schema defaults
        data: { businessName: "Mama Gas", epraPermitNumber: "EPRA/123", payoutPhone: "+254712345678", googleId: "g-1", email: "shop@b.co", lat: -1.29, lng: 36.78 },
    }));
    expect(openSession).toHaveBeenCalledWith(expect.anything(), { userType: "VENDOR", userId: "v-1" });
});

it("needs a sign-up token, not a vendor or rider session", async () => {
    expect((await signUp(signUpBody, vendorToken)).status).toBe(403);
    expect((await request(app).post("/api/v1/vendors/me").send(signUpBody)).status).toBe(401);
});

it("refuses a second sign-up for the same Google account", async () => {
    findVendor.mockResolvedValue({ id: "v-1" } as never);
    const res = await signUp();
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "already_signed_up" });
    expect(checkCode).not.toHaveBeenCalled();
});

it("answers invalid_phone for a number that isn't Kenyan mobile", async () => {
    const res = await signUp({ ...signUpBody, payoutPhone: "12" });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "invalid_phone" });
});

it("passes a wrong code through as the usual code error", async () => {
    findVendor.mockResolvedValue(null);
    checkCode.mockRejectedValue(new OtpError("invalid_code", 2));
    const res = await signUp();
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("invalid_code");
    expect(createVendor).not.toHaveBeenCalled();
});

it("needs a business name, permit number and shop position", async () => {
    const { lat: _lat, ...noPosition } = signUpBody;
    expect((await signUp({ ...signUpBody, businessName: " " })).status).toBe(400);
    expect((await signUp({ ...signUpBody, epraPermitNumber: "" })).status).toBe(400);
    expect((await signUp(noPosition)).status).toBe(400);
});

// ---- Profile and the open switch ----

it("returns the vendor's own profile, whatever the permit status", async () => {
    findVendor.mockResolvedValue({ id: "v-1", permitStatus: "PENDING" } as never);
    const res = await request(app).get("/api/v1/vendors/me").set(auth(vendorToken));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: "v-1", permitStatus: "PENDING" });
    expect((await request(app).get("/api/v1/vendors/me").set(auth(riderToken))).status).toBe(403);
});

it("opens a verified shop that has a position", async () => {
    verified();
    updateVendor.mockResolvedValue({ id: "v-1", isOpen: true } as never);
    const res = await request(app).patch("/api/v1/vendors/me").set(auth(vendorToken)).send({ isOpen: true });
    expect(res.status).toBe(200);
    expect(updateVendor).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "v-1" }, data: { isOpen: true } }));
});

it("won't open a shop whose permit isn't verified yet", async () => {
    findVendor.mockResolvedValue({ permitStatus: "PENDING", lat: -1.29 } as never);
    const res = await request(app).patch("/api/v1/vendors/me").set(auth(vendorToken)).send({ isOpen: true });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "not_verified" });
    expect(updateVendor).not.toHaveBeenCalled();
});

it("won't open a shop with no position", async () => {
    findVendor.mockResolvedValue({ permitStatus: "VERIFIED", lat: null } as never);
    const res = await request(app).patch("/api/v1/vendors/me").set(auth(vendorToken)).send({ isOpen: true });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "no_location" });
});

it("closes a shop at any time", async () => {
    findVendor.mockResolvedValue({ permitStatus: "PENDING", lat: null } as never);
    updateVendor.mockResolvedValue({ id: "v-1", isOpen: false } as never);
    expect((await request(app).patch("/api/v1/vendors/me").set(auth(vendorToken)).send({ isOpen: false })).status).toBe(200);
});

// ---- Stock ----

it("lists every priced product with the vendor's own stock, plus unpriced stock, by brand then size", async () => {
    listPrices.mockResolvedValue([
        { brand: "K-Gas", size: "13kg", price: "3200.00" },
        { brand: "K-Gas", size: "6kg", price: "1300.00" },
        { brand: "Total", size: "13kg", price: "3300.00" },
    ] as never);
    listStock.mockResolvedValue([
        { brand: "K-Gas", size: "13kg", quantity: 4 },
        { brand: "Pro Gas", size: "6kg", quantity: 2 },   // no price: shown, but can't be ordered
    ] as never);
    const list = await request(app).get("/api/v1/vendors/me/inventory").set(auth(vendorToken));
    expect(list.status).toBe(200);
    expect(listStock).toHaveBeenCalledWith(expect.objectContaining({ where: { vendorId: "v-1" } }));
    expect(list.body).toEqual([
        { brand: "K-Gas", size: "6kg", quantity: 0, price: 1300 },    // never set: 0; sizes in number order
        { brand: "K-Gas", size: "13kg", quantity: 4, price: 3200 },
        { brand: "Pro Gas", size: "6kg", quantity: 2, price: null },
        { brand: "Total", size: "13kg", quantity: 0, price: 3300 },
    ]);
});

it("sets the vendor's own stock", async () => {

    setStock.mockResolvedValue({ brand: "K-Gas", size: "13kg", quantity: 12 } as never);
    const set = await request(app).post("/api/v1/vendors/me/inventory").set(auth(vendorToken)).send({ brand: "K-Gas", size: "13kg", quantity: 12 });
    expect(set.status).toBe(200);
    // The vendor id comes from the token
    expect(setStock).toHaveBeenCalledWith(expect.objectContaining({
        where: { vendorId_brand_size: { vendorId: "v-1", brand: "K-Gas", size: "13kg" } },
        create: { vendorId: "v-1", brand: "K-Gas", size: "13kg", quantity: 12 },
    }));
});

it("refuses negative stock", async () => {
    const res = await request(app).post("/api/v1/vendors/me/inventory").set(auth(vendorToken)).send({ brand: "K-Gas", size: "13kg", quantity: -1 });
    expect(res.status).toBe(400);
});

// ---- Offers ----

it("lists open offers with seconds left and what the vendor earns, without customer details", async () => {
    verified();
    listOffers.mockResolvedValue([{
        id: "of-1",
        expiresAt: new Date(Date.now() + 45_000),
        order: { id: "o-1", brand: "K-Gas", size: "13kg", orderType: "REFILL", totalAmount: 3400, address: { estateName: "Kilimani" } },
    }] as never);
    const res = await request(app).get("/api/v1/vendors/me/offers").set(auth(vendorToken));
    expect(res.status).toBe(200);
    expect(res.body[0].secondsLeft).toBeGreaterThan(40);
    // 3,400 - 200 delivery = 3,200 cylinder; 5% off = 3,040
    expect(res.body[0].earnings).toBe(3040);
    expect(res.body[0].order).toEqual({ id: "o-1", brand: "K-Gas", size: "13kg", orderType: "REFILL", address: { estateName: "Kilimani" } });
});

it("keeps offers and orders from vendors whose permit isn't verified", async () => {
    findVendor.mockResolvedValue({ permitStatus: "PENDING" } as never);
    expect((await request(app).get("/api/v1/vendors/me/offers").set(auth(vendorToken))).status).toBe(403);
    expect((await request(app).get("/api/v1/vendors/me/orders").set(auth(vendorToken))).status).toBe(403);
    expect((await request(app).post("/api/v1/vendors/me/offers/of-1/accept").set(auth(vendorToken))).status).toBe(403);
    expect(accept).not.toHaveBeenCalled();
});

it("accepts an offer for the signed-in vendor", async () => {
    verified();
    accept.mockResolvedValue({ orderId: "o-1" });
    const res = await request(app).post("/api/v1/vendors/me/offers/of-1/accept").set(auth(vendorToken));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ orderId: "o-1" });
    expect(accept).toHaveBeenCalledWith("v-1", "of-1");
});

it.each(["offer_gone", "out_of_stock"] as const)("answers 409 %s when accepting fails", async (reason) => {
    verified();
    accept.mockResolvedValue(reason);
    const res = await request(app).post("/api/v1/vendors/me/offers/of-1/accept").set(auth(vendorToken));
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: reason });
});

it("declines an offer, or answers 409 when it's gone", async () => {
    verified();
    decline.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect((await request(app).post("/api/v1/vendors/me/offers/of-1/decline").set(auth(vendorToken))).status).toBe(204);
    expect(decline).toHaveBeenCalledWith("v-1", "of-1");
    expect((await request(app).post("/api/v1/vendors/me/offers/of-1/decline").set(auth(vendorToken))).status).toBe(409);
});

// ---- Orders and handover ----

it("lists the vendor's orders with the rider who collects and the vendor's earnings", async () => {
    verified();
    listOrders.mockResolvedValue([{ id: "o-1", status: "ASSIGNED", orderType: "REFILL", totalAmount: 3400, rider: { name: "Peter" } }] as never);
    const res = await request(app).get("/api/v1/vendors/me/orders").set(auth(vendorToken));
    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ id: "o-1", status: "ASSIGNED", orderType: "REFILL", rider: { name: "Peter" }, earnings: 3040 }]);
    expect(listOrders).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ vendorId: "v-1" }) }));
});

it("hands an ASSIGNED order over: EN_ROUTE, and the rider and customer are told", async () => {
    verified();
    moveOrder.mockResolvedValue({ count: 1 });
    const res = await request(app).post("/api/v1/vendors/me/orders/o-1/handover").set(auth(vendorToken));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ orderId: "o-1", status: "EN_ROUTE" });
    // Only this vendor's order, and only from ASSIGNED
    expect(moveOrder).toHaveBeenCalledWith({ where: { id: "o-1", vendorId: "v-1", status: "ASSIGNED" }, data: { status: "EN_ROUTE" } });
    expect(notifyOrder).toHaveBeenCalledWith("o-1");
});

it("answers 409 no_rider_yet before a rider has accepted", async () => {
    verified();
    moveOrder.mockResolvedValue({ count: 0 });
    findOrder.mockResolvedValue({ status: "DISPATCHING" } as never);
    const res = await request(app).post("/api/v1/vendors/me/orders/o-1/handover").set(auth(vendorToken));
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "no_rider_yet" });
    expect(notifyOrder).not.toHaveBeenCalled();
});

it("answers 409 already_handed_over on a second tap", async () => {
    verified();
    moveOrder.mockResolvedValue({ count: 0 });
    findOrder.mockResolvedValue({ status: "EN_ROUTE" } as never);
    const res = await request(app).post("/api/v1/vendors/me/orders/o-1/handover").set(auth(vendorToken));
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "already_handed_over" });
});

it("answers 404 for another vendor's order", async () => {
    verified();
    moveOrder.mockResolvedValue({ count: 0 });
    findOrder.mockResolvedValue(null);
    expect((await request(app).post("/api/v1/vendors/me/orders/o-9/handover").set(auth(vendorToken))).status).toBe(404);
});

it("saves the vendor's push token", async () => {
    const res = await request(app).patch("/api/v1/vendors/me/push-token").set(auth(vendorToken)).send({ pushToken: "ExponentPushToken[x]" });
    expect(res.status).toBe(204);
    expect(updateVendor).toHaveBeenCalledWith({ where: { id: "v-1" }, data: { pushToken: "ExponentPushToken[x]" } });
});

// ---- Admin list: GET /vendors ----

it("lists vendors for an admin, filtered by permit status", async () => {
    listVendors.mockResolvedValue([{ id: "v-1" }] as never);
    const res = await request(app).get("/api/v1/vendors?permitStatus=PENDING").set(adminKey);
    expect(res.status).toBe(200);
    expect(listVendors).toHaveBeenCalledWith(expect.objectContaining({ where: { permitStatus: "PENDING" } }));
    expect((await request(app).get("/api/v1/vendors?permitStatus=NOPE").set(adminKey)).status).toBe(400);
    expect((await request(app).get("/api/v1/vendors").set(auth(vendorToken))).status).toBe(401);
});

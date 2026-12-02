import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

// Fake database: only the calls these routes make
vi.mock("../src/lib/prisma", () => ({
    prisma: {
        vendor: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
        inventoryStock: { upsert: vi.fn() },
        cylinderPrice: { upsert: vi.fn() },
    },
}));

import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { signAccessToken } from "../src/modules/auth/tokens";

const createVendor = vi.mocked(prisma.vendor.create);   // typed handles on the fakes
const findVendor = vi.mocked(prisma.vendor.findUnique);
const updateVendor = vi.mocked(prisma.vendor.update);
const upsertStock = vi.mocked(prisma.inventoryStock.upsert);
const upsertPrice = vi.mocked(prisma.cylinderPrice.upsert);

beforeEach(() => vi.resetAllMocks());   // every test starts with fakes that return nothing

const adminKey = { "x-admin-key": "test-admin-key" };   // the key from tests/setup.ts
const customerToken = signAccessToken({ sub: "c-1", role: "customer", sid: "s-1" });

// The three routes that change what customers see and pay. Bodies are deliberately empty:
// a stranger must be turned away before the body is even looked at.
const adminWrites = [
    ["POST /vendors", "/api/v1/vendors"],
    ["POST /vendors/:vendorId/inventory", "/api/v1/vendors/v-1/inventory"],
    ["POST /cylinder-prices", "/api/v1/cylinder-prices"],
] as const;

describe.each(adminWrites)("%s", (_name, path) => {
    it("returns 401 without the admin key", async () => {
        const res = await request(app).post(path).send({});
        expect(res.status).toBe(401);
    });

    it("returns 401 for a signed-in customer", async () => {
        const res = await request(app).post(path).set({ Authorization: `Bearer ${customerToken}` }).send({});
        expect(res.status).toBe(401);
    });

    it("lets the admin key through to validation", async () => {
        const res = await request(app).post(path).set(adminKey).send({});
        expect(res.status).toBe(400);   // past the gate; the empty body is what's refused now
    });
});

it("never touches the database for a caller without the admin key", async () => {
    for (const [, path] of adminWrites) await request(app).post(path).send({});
    expect(createVendor).not.toHaveBeenCalled();
    expect(upsertStock).not.toHaveBeenCalled();
    expect(upsertPrice).not.toHaveBeenCalled();
});

// ---- A vendor's payout number ----

it("stores a vendor's payout number in the +254 format", async () => {
    createVendor.mockResolvedValue({ id: "v-1" } as never);
    const res = await request(app).post("/api/v1/vendors").set(adminKey).send({ businessName: "Mama Njeri Gas", payoutPhone: "0700 000 001" });
    expect(res.status).toBe(201);
    expect(createVendor).toHaveBeenCalledWith({ data: { businessName: "Mama Njeri Gas", epraPermitNumber: undefined, payoutPhone: "+254700000001" } });
});

it("refuses a payout number that isn't a Kenyan mobile number", async () => {
    const res = await request(app).post("/api/v1/vendors").set(adminKey).send({ businessName: "Mama Njeri Gas", payoutPhone: "12345" });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "invalid_phone" });
    expect(createVendor).not.toHaveBeenCalled();
});

// ---- Updating a vendor for matching ----

const patchVendor = (body: object, headers: object = adminKey) => request(app).patch("/api/v1/vendors/v-1").set(headers).send(body);

it("sets a vendor's location, opens it and marks the permit verified", async () => {
    findVendor.mockResolvedValue({ id: "v-1" } as never);
    updateVendor.mockResolvedValue({ id: "v-1" } as never);
    const res = await patchVendor({ lat: -1.29, lng: 36.78, isOpen: true, permitStatus: "VERIFIED", payoutPhone: "0700 000 001" });
    expect(res.status).toBe(200);
    expect(updateVendor).toHaveBeenCalledWith({
        where: { id: "v-1" },
        data: { lat: -1.29, lng: 36.78, isOpen: true, permitStatus: "VERIFIED", payoutPhone: "+254700000001" },
    });
});

it("changes only the fields sent", async () => {
    findVendor.mockResolvedValue({ id: "v-1" } as never);
    updateVendor.mockResolvedValue({ id: "v-1" } as never);
    await patchVendor({ isOpen: false });
    // undefined = left as it is
    expect(updateVendor).toHaveBeenCalledWith({
        where: { id: "v-1" },
        data: { lat: undefined, lng: undefined, isOpen: false, permitStatus: undefined, payoutPhone: undefined },
    });
});

it("refuses lat without lng", async () => {
    const res = await patchVendor({ lat: -1.29 });
    expect(res.status).toBe(400);
    expect(updateVendor).not.toHaveBeenCalled();
});

it("returns 404 for a vendor that doesn't exist", async () => {
    findVendor.mockResolvedValue(null);
    expect((await patchVendor({ isOpen: true })).status).toBe(404);
    expect(updateVendor).not.toHaveBeenCalled();
});

it("refuses a vendor update without the admin key", async () => {
    expect((await patchVendor({ isOpen: true }, { Authorization: `Bearer ${customerToken}` })).status).toBe(401);
    expect(updateVendor).not.toHaveBeenCalled();
});

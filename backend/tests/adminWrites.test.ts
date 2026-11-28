import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

// Fake database: only the calls these routes make
vi.mock("../src/lib/prisma", () => ({
    prisma: {
        vendor: { create: vi.fn() },
        inventoryStock: { upsert: vi.fn() },
        cylinderPrice: { upsert: vi.fn() },
    },
}));

import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { signAccessToken } from "../src/modules/auth/tokens";

const createVendor = vi.mocked(prisma.vendor.create);   // typed handles on the fakes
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

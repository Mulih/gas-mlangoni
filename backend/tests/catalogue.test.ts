import { it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

// Fake database and matching: this file tests the route, matching.test.ts the search
vi.mock("../src/lib/prisma", () => ({ prisma: { address: { findFirst: vi.fn() } } }));
vi.mock("../src/modules/matching/matching", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../src/modules/matching/matching")>()),
    catalogueNear: vi.fn(),
}));

import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { signAccessToken } from "../src/modules/auth/tokens";
import { catalogueNear } from "../src/modules/matching/matching";

const findAddress = vi.mocked(prisma.address.findFirst);   // typed handles on the fakes
const catalogue = vi.mocked(catalogueNear);

beforeEach(() => vi.resetAllMocks());

const ADDRESS = "1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e";
const customer = { Authorization: `Bearer ${signAccessToken({ sub: "c-1", role: "customer", sid: "s-1" })}` };
const rider = { Authorization: `Bearer ${signAccessToken({ sub: "r-1", role: "rider", sid: "s-9" })}` };
const get = (query: string, headers: object = customer) => request(app).get(`/api/v1/catalogue${query}`).set(headers);

it("lists what can be delivered to the customer's own saved address", async () => {
    findAddress.mockResolvedValue({ id: ADDRESS, gpsLat: -1.29, gpsLng: 36.78 } as never);
    catalogue.mockResolvedValue([{ brand: "K-Gas", size: "13kg", price: "3200" }] as never);

    const res = await get(`?addressId=${ADDRESS}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ brand: "K-Gas", size: "13kg", price: "3200" }]);
    // Looked up by id AND the token's customer
    expect(findAddress).toHaveBeenCalledWith({ where: { id: ADDRESS, customerId: "c-1" } });
    expect(catalogue).toHaveBeenCalledWith({ lat: -1.29, lng: 36.78 });
});

it("returns 404 for an address that isn't theirs", async () => {
    findAddress.mockResolvedValue(null);
    expect((await get(`?addressId=${ADDRESS}`)).status).toBe(404);
    expect(catalogue).not.toHaveBeenCalled();
});

it("returns 400 without a valid addressId", async () => {
    expect((await get("")).status).toBe(400);
    expect((await get("?addressId=home")).status).toBe(400);
    expect(findAddress).not.toHaveBeenCalled();
});

it("is for customers only", async () => {
    expect((await get(`?addressId=${ADDRESS}`, {})).status).toBe(401);
    expect((await get(`?addressId=${ADDRESS}`, rider)).status).toBe(403);
});

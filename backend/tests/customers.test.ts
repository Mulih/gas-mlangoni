import { it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

// Fake database: only the calls these routes make
vi.mock("../src/lib/prisma", () => ({
    prisma: {
        customer: { findUnique: vi.fn(), update: vi.fn() },
        address: { create: vi.fn() },
    },
}));

import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { signAccessToken } from "../src/modules/auth/tokens";

const findCustomer = vi.mocked(prisma.customer.findUnique);   // typed handles on the fakes
const updateCustomer = vi.mocked(prisma.customer.update);
const createAddress = vi.mocked(prisma.address.create);

beforeEach(() => vi.resetAllMocks());   // every test starts with fakes that return nothing

const customerToken = signAccessToken({ sub: "c-1", role: "customer", sid: "s-1" });   // signed-in customer c-1
const riderToken = signAccessToken({ sub: "r-1", role: "rider", sid: "s-9" });
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

it("returns 401 without a token", async () => {
    const res = await request(app).get("/api/v1/customers/me");
    expect(res.status).toBe(401);
});

it("returns 403 for a rider token", async () => {
    const res = await request(app).get("/api/v1/customers/me").set(auth(riderToken));
    expect(res.status).toBe(403);
    expect(findCustomer).not.toHaveBeenCalled();
});

it("returns the signed-in customer, looked up by the token's id", async () => {
    findCustomer.mockResolvedValue({ id: "c-1", phone: "+254712345678", name: "Asha", email: null, addresses: [] } as never);
    const res = await request(app).get("/api/v1/customers/me").set(auth(customerToken));
    expect(res.status).toBe(200);
    expect(res.body.name).toBe("Asha");
    expect(findCustomer).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "c-1" } }));
});

it("returns 401 when the token's customer no longer exists", async () => {
    findCustomer.mockResolvedValue(null);
    const res = await request(app).get("/api/v1/customers/me").set(auth(customerToken));
    expect(res.status).toBe(401);
});

it("updates the customer's name", async () => {
    updateCustomer.mockResolvedValue({ id: "c-1", phone: "+254712345678", name: "Asha", email: null } as never);
    const res = await request(app).patch("/api/v1/customers/me").set(auth(customerToken)).send({ name: "  Asha " });
    expect(res.status).toBe(200);
    expect(updateCustomer).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "c-1" }, data: { name: "Asha" } })); // trimmed by the schema
});

it("returns 400 for an empty name", async () => {
    const res = await request(app).patch("/api/v1/customers/me").set(auth(customerToken)).send({ name: "" });
    expect(res.status).toBe(400);
    expect(updateCustomer).not.toHaveBeenCalled();
});

it("saves an address under the token's customer, ignoring any customerId in the body", async () => {
    createAddress.mockResolvedValue({ id: "a-1" } as never);
    const res = await request(app).post("/api/v1/customers/me/addresses").set(auth(customerToken))
        .send({ estateName: "Mlangoni Court", gpsLat: -1.29, gpsLng: 36.82, customerId: "c-999" });
    expect(res.status).toBe(201);
    expect(createAddress).toHaveBeenCalledWith({
        data: { customerId: "c-1", estateName: "Mlangoni Court", gpsLat: -1.29, gpsLng: 36.82 },
    });
});

it("no longer hands out tokens from POST /customers", async () => {
    const res = await request(app).post("/api/v1/customers").send({ phone: "+254712345678" });
    expect(res.status).toBe(404);   // the route is gone
});

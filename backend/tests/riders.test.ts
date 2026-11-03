import { it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

// Fake database: only the calls these routes make
vi.mock("../src/lib/prisma", () => ({
    prisma: {
        rider: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
        order: { findFirst: vi.fn() },
    },
}));

import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { signRoleToken, verifyRoleToken } from "../src/modules/auth/tokens";
import { signCustomerToken } from "../src/middleware/auth";

const findRider = vi.mocked(prisma.rider.findUnique);   // typed handles on the fakes
const createRider = vi.mocked(prisma.rider.create);
const updateRider = vi.mocked(prisma.rider.update);
const findOrder = vi.mocked(prisma.order.findFirst);

beforeEach(() => vi.resetAllMocks());   // every test starts with fakes that return nothing

// Ready-made tokens and a helper that turns one into a header
const googleToken = signRoleToken({ sub: "g-1", role: "google", email: "a@b.co" }); // signed in, not signed up
const riderToken = signRoleToken({ sub: "r-1", role: "rider" });                    // signed-up rider r-1
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const adminKey = { "x-admin-key": "test-admin-key" };                               // matches setup.ts
const signUpBody = { name: "Peter", phone: "+254712345678" };

// ---- Sign-up: POST /riders/me ----

it("signs up a PENDING rider from a google token", async () => {
    findRider.mockResolvedValueOnce(null).mockResolvedValueOnce(null);   // no rider with this Google id, none with this phone
    createRider.mockResolvedValue({ id: "r-1", approvalStatus: "PENDING" } as never);
    const res = await request(app).post("/riders/me").set(auth(googleToken)).send(signUpBody);
    expect(res.status).toBe(201);
    expect(createRider).toHaveBeenCalledWith(expect.objectContaining({
        data: { name: "Peter", phone: "+254712345678", googleId: "g-1", email: "a@b.co" }, // identity comes from the token, not the body
    }));
    expect(verifyRoleToken(res.body.token)).toMatchObject({ sub: "r-1", role: "rider" });   // now a rider token
});

it("returns 409 when this Google account already signed up", async () => {
    findRider.mockResolvedValueOnce({ id: "r-1" } as never);             // Google id already taken
    const res = await request(app).post("/riders/me").set(auth(googleToken)).send(signUpBody);
    expect(res.status).toBe(409);
    expect(createRider).not.toHaveBeenCalled();
});

it("returns 409 when the phone belongs to another rider", async () => {
    findRider.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "r-2" } as never); // Google id free, phone taken
    const res = await request(app).post("/riders/me").set(auth(googleToken)).send(signUpBody);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("phone already registered");             // the app shows its own message for this
});

it("returns 400 for a phone with spaces", async () => {
    const res = await request(app).post("/riders/me").set(auth(googleToken)).send({ name: "Peter", phone: "+254 712 345 678" });
    expect(res.status).toBe(400);
});

it("refuses sign-up with a rider token", async () => {
    const res = await request(app).post("/riders/me").set(auth(riderToken)).send(signUpBody);
    expect(res.status).toBe(403);                                        // already a rider; sign-up needs a google token
});

// ---- Profile and jobs ----

it("returns the profile for a PENDING rider", async () => {
    findRider.mockResolvedValue({ id: "r-1", name: "Peter", approvalStatus: "PENDING" } as never);
    const res = await request(app).get("/riders/me").set(auth(riderToken));
    expect(res.status).toBe(200);
    expect(res.body.approvalStatus).toBe("PENDING");                    // the app uses this to show the Waiting screen
});

it("hides current-order from a PENDING rider", async () => {
    findRider.mockResolvedValue({ id: "r-1", approvalStatus: "PENDING" } as never);
    expect((await request(app).get("/riders/me/current-order").set(auth(riderToken))).status).toBe(403);
});

it("returns 401 on current-order without a token", async () => {
    expect((await request(app).get("/riders/me/current-order")).status).toBe(401);
});

it("returns 403 on current-order with a customer token", async () => {
    const res = await request(app).get("/riders/me/current-order").set(auth(signCustomerToken("c-1")));
    expect(res.status).toBe(403);
});

it("returns the current order of an approved rider, looked up by the token's rider id", async () => {
    findRider.mockResolvedValue({ id: "r-1", approvalStatus: "APPROVED" } as never);
    findOrder.mockResolvedValue(null);                                   // no job right now
    const res = await request(app).get("/riders/me/current-order").set(auth(riderToken));
    expect(res.status).toBe(200);
    expect(findOrder).toHaveBeenCalledWith(expect.objectContaining({
        where: { riderId: "r-1", status: { in: ["EN_ROUTE", "ASSIGNED"] } },
    }));
});

it("saves a push token for the signed-in rider", async () => {
    const res = await request(app).patch("/riders/me/push-token").set(auth(riderToken)).send({ pushToken: "ExponentPushToken[x]" });
    expect(res.status).toBe(204);
    expect(updateRider).toHaveBeenCalledWith({ where: { id: "r-1" }, data: { pushToken: "ExponentPushToken[x]" } });
});

// ---- Admin approval ----

it("approves a rider with the admin key", async () => {
    findRider.mockResolvedValue({ id: "r-1" } as never);
    updateRider.mockResolvedValue({ id: "r-1", approvalStatus: "APPROVED" } as never);
    const res = await request(app).patch("/riders/r-1/approval").set(adminKey).send({ status: "APPROVED" });
    expect(res.status).toBe(200);
    expect(updateRider).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "r-1" }, data: { approvalStatus: "APPROVED" } }));
});

it("refuses approval without the admin key", async () => {
    expect((await request(app).patch("/riders/r-1/approval").send({ status: "APPROVED" })).status).toBe(401);
});

it("returns 404 when approving a rider that doesn't exist", async () => {
    findRider.mockResolvedValue(null);
    expect((await request(app).patch("/riders/nope/approval").set(adminKey).send({ status: "APPROVED" })).status).toBe(404);
});

it("no longer accepts the open POST /riders", async () => {
    expect((await request(app).post("/riders").send({ name: "X", phone: "+254700000000" })).status).toBe(404);
});
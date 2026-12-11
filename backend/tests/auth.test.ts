import { it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

// Fake database: the sign-in route only looks customers, riders and vendors up
vi.mock("../src/lib/prisma", () => ({
    prisma: { customer: { findUnique: vi.fn() }, rider: { findUnique: vi.fn() }, vendor: { findUnique: vi.fn() } },
}));

// Fake the session service (it has its own tests)
vi.mock("../src/modules/auth/sessions", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../src/modules/auth/sessions")>()),
    createSession: vi.fn(),
}));

// Fake our verifier, but keep the real InvalidGoogleTokenError class so `instanceof` still works in the route
vi.mock("../src/modules/auth/googleVerifier", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../src/modules/auth/googleVerifier")>()),
    verifyGoogleIdToken: vi.fn(),
}));

import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { verifyGoogleIdToken, InvalidGoogleTokenError } from "../src/modules/auth/googleVerifier";
import { verifyRoleToken } from "../src/modules/auth/tokens";
import { createSession } from "../src/modules/auth/sessions";

const verifyGoogle = vi.mocked(verifyGoogleIdToken);   // typed handles on the fakes
const findRider = vi.mocked(prisma.rider.findUnique);
const findVendor = vi.mocked(prisma.vendor.findUnique);
const findCustomer = vi.mocked(prisma.customer.findUnique);
const openSession = vi.mocked(createSession);

beforeEach(() => {
    verifyGoogle.mockReset();
    findRider.mockReset();
    findVendor.mockReset();
    findCustomer.mockReset();
    openSession.mockReset();
    openSession.mockResolvedValue({ accessToken: "acc", refreshToken: "ref", sessionId: "s-1" });
    verifyGoogle.mockResolvedValue({ googleId: "g-1", email: "a@b.co" });   // default: Google says this is g-1
});

// Sends a sign-in request with the given body
const signIn = (body: object) => request(app).post("/api/v1/auth/google").send(body);

it("returns 401 when Google rejects the token", async () => {
    verifyGoogle.mockRejectedValue(new InvalidGoogleTokenError("bad token"));
    expect((await signIn({ idToken: "tok", role: "rider" })).status).toBe(401);
});

it("returns rider: null and a sign-up token for an account that hasn't signed up", async () => {
    findRider.mockResolvedValue(null);                                    // no rider with this Google id
    const res = await signIn({ idToken: "tok", role: "rider" });
    expect(res.status).toBe(200);
    expect(res.body.rider).toBeNull();
    expect(verifyRoleToken(res.body.signupToken)).toMatchObject({ sub: "g-1", role: "google", email: "a@b.co" });
    expect(openSession).not.toHaveBeenCalled();                           // no session until they've signed up
});

it("returns the rider and a session for an account that has signed up", async () => {
    findRider.mockResolvedValue({ id: "r-1", name: "Peter", approvalStatus: "PENDING" } as never);
    const res = await signIn({ idToken: "tok", role: "rider" });
    expect(res.status).toBe(200);
    expect(res.body.rider.id).toBe("r-1");
    expect(res.body).toMatchObject({ accessToken: "acc", refreshToken: "ref" });
    expect(openSession).toHaveBeenCalledWith(expect.anything(), { userType: "RIDER", userId: "r-1" });
    expect(findRider).toHaveBeenCalledWith(expect.objectContaining({ where: { googleId: "g-1" } })); // looked up by Google id
});

it("gives a new vendor a sign-up token, never a rider lookup", async () => {
    findVendor.mockResolvedValue(null);
    const res = await signIn({ idToken: "tok", role: "vendor" });
    expect(res.status).toBe(200);
    expect(res.body.vendor).toBeNull();
    expect(verifyRoleToken(res.body.signupToken)).toMatchObject({ sub: "g-1", role: "google", email: "a@b.co" });
    expect(findVendor).toHaveBeenCalledWith(expect.objectContaining({ where: { googleId: "g-1" } }));
    expect(findRider).not.toHaveBeenCalled();
});

it("opens a VENDOR session for a vendor who has signed up", async () => {
    const vendor = { id: "v-1", businessName: "Mama Gas", permitStatus: "PENDING" };
    findVendor.mockResolvedValue(vendor as never);
    const res = await signIn({ idToken: "tok", role: "vendor" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ accessToken: "acc", refreshToken: "ref", vendor });
    expect(openSession).toHaveBeenCalledWith(expect.anything(), { userType: "VENDOR", userId: "v-1" });
});

it("signs a returning Google customer straight in", async () => {
    const customer = { id: "c-1", phone: "+254712345678", name: "Wanjiru", email: "a@b.co" };
    findCustomer.mockResolvedValue(customer as never);
    const res = await signIn({ idToken: "tok", role: "customer" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ accessToken: "acc", refreshToken: "ref", customer });
    expect(findCustomer).toHaveBeenCalledWith(expect.objectContaining({ where: { googleId: "g-1" } }));
    expect(openSession).toHaveBeenCalledWith(expect.anything(), { userType: "CUSTOMER", userId: "c-1" });
});

it("gives a new Google customer a sign-up token and no session: the phone comes next", async () => {
    findCustomer.mockResolvedValue(null);
    const res = await signIn({ idToken: "tok", role: "customer" });
    expect(res.status).toBe(200);
    expect(res.body.customer).toBeNull();
    expect(verifyRoleToken(res.body.signupToken)).toMatchObject({ sub: "g-1", role: "google", email: "a@b.co" });
    expect(openSession).not.toHaveBeenCalled();
    expect(findRider).not.toHaveBeenCalled();
});

it("rejects an unknown role with 400", async () => {
    expect((await signIn({ idToken: "tok", role: "driver" })).status).toBe(400);
});

it("rejects a request with no idToken with 400", async () => {
    expect((await signIn({ role: "rider" })).status).toBe(400);
});

// ---- Admin sign-in (the dashboard) ----

it("gives an allow-listed Google account a one-hour admin token", async () => {
    // Mixed case on purpose: the allow-list must ignore case
    verifyGoogle.mockResolvedValue({ googleId: "g-admin", email: "Admin@GasMlangoni.co.ke" });
    const res = await signIn({ idToken: "tok", role: "admin" });
    expect(res.status).toBe(200);
    expect(res.body.expiresInSec).toBe(3600);
    expect(res.body.admin).toEqual({ email: "Admin@GasMlangoni.co.ke" });
    expect(verifyRoleToken(res.body.accessToken)).toMatchObject({ sub: "g-admin", role: "admin" });
    // Admins have no rider row and no session
    expect(findRider).not.toHaveBeenCalled();
    expect(openSession).not.toHaveBeenCalled();
});

it("refuses a Google account that isn't on the allow-list with 403", async () => {
    // The default Google answer is a@b.co, which is not an admin
    const res = await signIn({ idToken: "tok", role: "admin" });
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "not_admin" });
});
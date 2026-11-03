import { it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

// Fake database: the sign-in route only looks riders up
vi.mock("../src/lib/prisma", () => ({
    prisma: { rider: { findUnique: vi.fn() } },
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

const verifyGoogle = vi.mocked(verifyGoogleIdToken);   // typed handles on the fakes
const findRider = vi.mocked(prisma.rider.findUnique);

beforeEach(() => {
    verifyGoogle.mockReset();
    findRider.mockReset();
    verifyGoogle.mockResolvedValue({ googleId: "g-1", email: "a@b.co" });   // default: Google says this is g-1
});

// Sends a sign-in request with the given body
const signIn = (body: object) => request(app).post("/auth/google").send(body);

it("returns 401 when Google rejects the token", async () => {
    verifyGoogle.mockRejectedValue(new InvalidGoogleTokenError("bad token"));
    expect((await signIn({ idToken: "tok", role: "rider" })).status).toBe(401);
});

it("returns rider: null and a google token for an account that hasn't signed up", async () => {
    findRider.mockResolvedValue(null);                                    // no rider with this Google id
    const res = await signIn({ idToken: "tok", role: "rider" });
    expect(res.status).toBe(200);
    expect(res.body.rider).toBeNull();
    expect(verifyRoleToken(res.body.token)).toMatchObject({ sub: "g-1", role: "google", email: "a@b.co" });
});

it("returns the rider and a rider token for an account that has signed up", async () => {
    findRider.mockResolvedValue({ id: "r-1", name: "Peter", approvalStatus: "PENDING" } as never);
    const res = await signIn({ idToken: "tok", role: "rider" });
    expect(res.status).toBe(200);
    expect(res.body.rider.id).toBe("r-1");
    expect(verifyRoleToken(res.body.token)).toMatchObject({ sub: "r-1", role: "rider" });
    expect(findRider).toHaveBeenCalledWith(expect.objectContaining({ where: { googleId: "g-1" } })); // looked up by Google id
});

it("rejects role vendor with 400 until the vendor app exists", async () => {
    expect((await signIn({ idToken: "tok", role: "vendor" })).status).toBe(400);
});

it("rejects a request with no idToken with 400", async () => {
    expect((await signIn({ role: "rider" })).status).toBe(400);
});
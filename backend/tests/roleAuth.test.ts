import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"; // test tools; vi creates fake functions
import express from "express";                                             // to build a tiny app just for these tests
import request from "supertest";                                           // sends requests to that app
import jwt from "jsonwebtoken";                                            // to forge a token with the wrong secret

// Replace the real database client with fakes. vi.mock is moved to the top of the file automatically,
// so the files imported below receive this fake instead of a real Postgres connection.
vi.mock("../src/lib/prisma", () => ({
    prisma: { rider: { findUnique: vi.fn() } },   // the only database call these middlewares make
}));

import { prisma } from "../src/lib/prisma";                                   // the fake from vi.mock above
import { signAccessToken, signSignupToken, signAdminToken } from "../src/modules/auth/tokens";
import { requireRole, requireApproved, requireAdmin } from "../src/middleware/roleAuth"; // not written yet

const findRider = vi.mocked(prisma.rider.findUnique);   // typed handle on the fake, so we can say what it returns

// A tiny app with one route behind each gate; the routes just answer { ok: true } if the gates let them through
const t = express();
t.get("/r", requireRole("rider"), requireApproved, (_req, res) => res.json({ ok: true }));
t.get("/a", requireAdmin, (_req, res) => res.json({ ok: true }));

// Sends GET path with a valid rider token for rider "r-1"
const asRider = (path: string) =>
    request(t).get(path).set("Authorization", `Bearer ${signAccessToken({ sub: "r-1", role: "rider", sid: "s-9" })}`);

beforeEach(() => findRider.mockReset());                                     // each test sets its own database answer
// Undo any test that removed the key or changed the allow-list
afterEach(() => {
    process.env.ADMIN_API_KEY = "test-admin-key";
    process.env.ADMIN_EMAILS = "admin@gasmlangoni.co.ke";
});

describe("requireRole", () => {
    it("rejects a request with no token with 401", async () => {
        expect((await request(t).get("/r")).status).toBe(401);
    });

    it("rejects a token signed with a different secret with 401", async () => {
        const forged = jwt.sign({ sub: "r-1", role: "rider" }, "not-our-secret"); // looks right but isn't ours
        expect((await request(t).get("/r").set("Authorization", `Bearer ${forged}`)).status).toBe(401);
    });

    it("rejects a google token (signed in, not signed up) with 403", async () => {
        const tok = signSignupToken({ sub: "g-1", email: "a@b.co" });
        expect((await request(t).get("/r").set("Authorization", `Bearer ${tok}`)).status).toBe(403);
    });

    it("rejects a customer token with 403", async () => {
        const tok = signAccessToken({ sub: "c-1", role: "customer", sid: "s-1" }); // valid token, wrong kind of user
        expect((await request(t).get("/r").set("Authorization", `Bearer ${tok}`)).status).toBe(403);
    });

    it("rejects an old-style customer token (no role) with 403", async () => {
        const old = jwt.sign({ customerId: "c-1" }, "test-secret");               // what POST /customers used to hand out
        expect((await request(t).get("/r").set("Authorization", `Bearer ${old}`)).status).toBe(403);
    });
});

describe("requireApproved", () => {
    it("rejects a rider whose row was deleted with 401", async () => {
        findRider.mockResolvedValue(null);                                        // database: no such rider
        expect((await asRider("/r")).status).toBe(401);
    });

    it.each(["PENDING", "SUSPENDED"])("rejects a %s rider with 403", async (status) => {
        findRider.mockResolvedValue({ id: "r-1", approvalStatus: status } as never); // "as never": a partial row is enough here
        expect((await asRider("/r")).status).toBe(403);
    });

    it("lets an approved rider through", async () => {
        findRider.mockResolvedValue({ id: "r-1", approvalStatus: "APPROVED" } as never);
        expect((await asRider("/r")).status).toBe(200);
    });
});

describe("requireAdmin", () => {
    it("refuses everyone when ADMIN_API_KEY is not set", async () => {
        delete process.env.ADMIN_API_KEY;                                         // simulate a forgotten .env line
        expect((await request(t).get("/a").set("x-admin-key", "")).status).toBe(401);
    });

    it("rejects a wrong admin key with 401", async () => {
        expect((await request(t).get("/a").set("x-admin-key", "nope")).status).toBe(401);
    });

    it("accepts the right admin key", async () => {
        expect((await request(t).get("/a").set("x-admin-key", "test-admin-key")).status).toBe(200);
    });

    // Sends GET /a with the given Bearer token
    const withToken = (tok: string) => request(t).get("/a").set("Authorization", `Bearer ${tok}`);

    it("accepts an admin token for an allow-listed email", async () => {
        const tok = signAdminToken({ sub: "g-admin", email: "admin@gasmlangoni.co.ke" });
        expect((await withToken(tok)).status).toBe(200);
    });

    it("locks out an admin as soon as their email leaves ADMIN_EMAILS", async () => {
        const tok = signAdminToken({ sub: "g-admin", email: "admin@gasmlangoni.co.ke" });
        process.env.ADMIN_EMAILS = "someone-else@gasmlangoni.co.ke";
        expect((await withToken(tok)).status).toBe(401);
    });

    it("rejects an expired admin token with 401", async () => {
        const expired = jwt.sign(
            { sub: "g-admin", email: "admin@gasmlangoni.co.ke", role: "admin" },
            "test-secret",
            { expiresIn: -10 },
        );
        expect((await withToken(expired)).status).toBe(401);
    });

    it("rejects a rider token with 401", async () => {
        const tok = signAccessToken({ sub: "r-1", role: "rider", sid: "s-9" });
        expect((await withToken(tok)).status).toBe(401);
    });
});
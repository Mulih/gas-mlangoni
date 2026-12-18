import { it, expect, vi, beforeEach, afterEach } from "vitest";
import request from "supertest";

// Fake database: only the call this route makes
vi.mock("../src/lib/prisma", () => ({
    prisma: {
        weightAuditLog: { findMany: vi.fn() },
    },
}));

import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { signAccessToken } from "../src/modules/auth/tokens";
import { auditToleranceKg, expectedGasKg } from "../src/modules/customers/weightAudits";

const findAudits = vi.mocked(prisma.weightAuditLog.findMany);

beforeEach(() => vi.resetAllMocks());
afterEach(() => vi.unstubAllEnvs());

const customerToken = signAccessToken({ sub: "c-1", role: "customer", sid: "s-1" });
const riderToken = signAccessToken({ sub: "r-1", role: "rider", sid: "s-9" });
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

// One row as the select in the route returns it
function row(orderId: string, size: string, measuredWeight: number, recordedAt: string) {
    return { orderId, measuredWeight, recordedAt: new Date(recordedAt), order: { brand: "K-Gas", size } };
}

// ---- Who may ask ----

it("returns 401 without a token", async () => {
    const res = await request(app).get("/api/v1/customers/me/audits");
    expect(res.status).toBe(401);
});

it("returns 403 for a rider token", async () => {
    const res = await request(app).get("/api/v1/customers/me/audits").set(auth(riderToken));
    expect(res.status).toBe(403);
    expect(findAudits).not.toHaveBeenCalled();
});

// ---- What comes back ----

it("only asks for the token's own orders, newest weighing first", async () => {
    findAudits.mockResolvedValue([]);
    await request(app).get("/api/v1/customers/me/audits").set(auth(customerToken));
    expect(findAudits).toHaveBeenCalledWith(expect.objectContaining({
        where: { order: { customerId: "c-1" } },
        orderBy: { recordedAt: "desc" },
    }));
});

it("returns an empty list for a customer with no audits", async () => {
    findAudits.mockResolvedValue([]);
    const res = await request(app).get("/api/v1/customers/me/audits").set(auth(customerToken));
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
});

it("keeps the database's newest-first order and shapes each audit", async () => {
    findAudits.mockResolvedValue([
        row("o-2", "13kg", 27.4, "2026-12-10T09:00:00.000Z"),
        row("o-1", "6kg", 15.1, "2026-12-01T09:00:00.000Z"),
    ] as never);
    const res = await request(app).get("/api/v1/customers/me/audits").set(auth(customerToken));
    expect(res.status).toBe(200);
    expect(res.body).toEqual([
        { orderId: "o-2", brand: "K-Gas", size: "13kg", expectedKg: 13, measuredKg: 27.4, toleranceKg: 0.2, verdict: null, recordedAt: "2026-12-10T09:00:00.000Z" },
        { orderId: "o-1", brand: "K-Gas", size: "6kg", expectedKg: 6, measuredKg: 15.1, toleranceKg: 0.2, verdict: null, recordedAt: "2026-12-01T09:00:00.000Z" },
    ]);
});

// The scale reading includes the empty cylinder, so no Pass/Fail is given:
// not even when the number happens to match, or is far below, the gas paid for.
it("gives no verdict, whatever the reading", async () => {
    findAudits.mockResolvedValue([
        row("o-3", "13kg", 13, "2026-12-03T09:00:00.000Z"),     // exactly the gas weight
        row("o-2", "13kg", 12.8, "2026-12-02T09:00:00.000Z"),   // right on the tolerance
        row("o-1", "13kg", 5, "2026-12-01T09:00:00.000Z"),      // far below it
    ] as never);
    const res = await request(app).get("/api/v1/customers/me/audits").set(auth(customerToken));
    expect(res.body.map((a: { verdict: unknown }) => a.verdict)).toEqual([null, null, null]);
});

it("sends the tolerance from AUDIT_TOLERANCE_KG", async () => {
    vi.stubEnv("AUDIT_TOLERANCE_KG", "0.5");
    findAudits.mockResolvedValue([row("o-1", "13kg", 27, "2026-12-01T09:00:00.000Z")] as never);
    const res = await request(app).get("/api/v1/customers/me/audits").set(auth(customerToken));
    expect(res.body[0].toleranceKg).toBe(0.5);
});

it("sends expectedKg null when the size isn't a kg amount", async () => {
    findAudits.mockResolvedValue([row("o-1", "Large", 27, "2026-12-01T09:00:00.000Z")] as never);
    const res = await request(app).get("/api/v1/customers/me/audits").set(auth(customerToken));
    expect(res.body[0].expectedKg).toBeNull();
});

// ---- The helpers ----

it("uses 0.2 kg when AUDIT_TOLERANCE_KG isn't set, and refuses nonsense", () => {
    vi.stubEnv("AUDIT_TOLERANCE_KG", "");
    expect(auditToleranceKg()).toBe(0.2);
    vi.stubEnv("AUDIT_TOLERANCE_KG", "0");
    expect(auditToleranceKg()).toBe(0);
    vi.stubEnv("AUDIT_TOLERANCE_KG", "0.3");
    expect(auditToleranceKg()).toBe(0.3);
    vi.stubEnv("AUDIT_TOLERANCE_KG", "-0.1");
    expect(() => auditToleranceKg()).toThrow("AUDIT_TOLERANCE_KG");
    vi.stubEnv("AUDIT_TOLERANCE_KG", "abc");
    expect(() => auditToleranceKg()).toThrow("AUDIT_TOLERANCE_KG");
});

it("reads the gas weight from the size", () => {
    expect(expectedGasKg("13kg")).toBe(13);
    expect(expectedGasKg("6 kg")).toBe(6);
    expect(expectedGasKg("12.5KG")).toBe(12.5);
    expect(expectedGasKg("Large")).toBeNull();
    expect(expectedGasKg("13")).toBeNull();
});

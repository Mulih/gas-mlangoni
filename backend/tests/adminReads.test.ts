import { it, expect, vi, beforeEach, afterEach, describe } from "vitest";
import request from "supertest";

// Fake database: only the calls the dashboard read routes make
vi.mock("../src/lib/prisma", () => ({
    prisma: {
        order: { findMany: vi.fn(), aggregate: vi.fn(), count: vi.fn() },
        rider: { findMany: vi.fn(), count: vi.fn() },
        vendor: { count: vi.fn() },
        payout: { count: vi.fn() },
        cylinderPrice: { findMany: vi.fn() },
    },
}));

import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { signAccessToken } from "../src/modules/auth/tokens";
import { startOfBusinessDay } from "../src/modules/admin/businessDay";
import { resetSentryCache, getSentrySummary } from "../src/modules/admin/sentryIssues";

const findOrders = vi.mocked(prisma.order.findMany);
const aggregateOrders = vi.mocked(prisma.order.aggregate);
const countOrders = vi.mocked(prisma.order.count);
const findRiders = vi.mocked(prisma.rider.findMany);
const countRiders = vi.mocked(prisma.rider.count);
const countVendors = vi.mocked(prisma.vendor.count);
const countPayouts = vi.mocked(prisma.payout.count);
const findPrices = vi.mocked(prisma.cylinderPrice.findMany);
const fetchMock = vi.fn();

beforeEach(() => {
    vi.resetAllMocks();
    resetSentryCache();
    vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
});

const adminKey = { "x-admin-key": "test-admin-key" };   // matches setup.ts
const customerToken = signAccessToken({ sub: "c-1", role: "customer", sid: "s-1" });
const ORDER_ID = "6f1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

// ---- Admin only ----

it.each([
    "/api/v1/orders",
    "/api/v1/riders",
    "/api/v1/cylinder-prices",
    "/api/v1/admin/summary",
    "/api/v1/admin/sentry/issues",
])("GET %s refuses a customer and touches nothing", async (path) => {
    const res = await request(app).get(path).set({ Authorization: `Bearer ${customerToken}` });
    expect(res.status).toBe(401);   // a customer token is not an admin credential
    expect(findOrders).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
});

// ---- GET /orders ----

describe("GET /orders", () => {
    it("returns the first page, newest first, with a cursor when there is more", async () => {
        // limit 2 asks the database for 3: the third only proves a next page exists
        findOrders.mockResolvedValue([{ id: "o-3" }, { id: "o-2" }, { id: "o-1" }] as never);
        const res = await request(app).get("/api/v1/orders?limit=2").set(adminKey);

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ items: [{ id: "o-3" }, { id: "o-2" }], nextCursor: "o-2" });
        expect(findOrders).toHaveBeenCalledWith(expect.objectContaining({
            where: {},
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: 3,
        }));
    });

    it("says there is no next page on the last one", async () => {
        findOrders.mockResolvedValue([{ id: "o-1" }] as never);
        const res = await request(app).get("/api/v1/orders").set(adminKey);
        expect(res.body).toEqual({ items: [{ id: "o-1" }], nextCursor: null });
    });

    it("filters by several statuses and continues after the cursor", async () => {
        findOrders.mockResolvedValue([]);
        await request(app).get(`/api/v1/orders?status=NO_VENDOR, DISPATCH_TIMEOUT&cursor=${ORDER_ID}`).set(adminKey);
        expect(findOrders).toHaveBeenCalledWith(expect.objectContaining({
            where: { status: { in: ["NO_VENDOR", "DISPATCH_TIMEOUT"] } },
            cursor: { id: ORDER_ID },
            skip: 1,
        }));
    });

    it("never selects the customer's delivery code", async () => {
        findOrders.mockResolvedValue([]);
        await request(app).get("/api/v1/orders").set(adminKey);
        const { select } = findOrders.mock.calls[0][0] as { select: Record<string, unknown> };
        expect(select).not.toHaveProperty("deliveryCode");
    });

    it.each([
        ["an unknown status", "status=SHIPPED"],
        ["an empty status", "status="],
        ["a cursor that isn't an id", "cursor=abc"],
        ["a limit over 100", "limit=101"],
        ["a limit that isn't a number", "limit=ten"],
    ])("refuses %s", async (_label, qs) => {
        const res = await request(app).get(`/api/v1/orders?${qs}`).set(adminKey);
        expect(res.status).toBe(400);
        expect(findOrders).not.toHaveBeenCalled();
    });
});

// ---- GET /riders and /cylinder-prices ----

it("lists riders of one approval status, by name, without private fields", async () => {
    findRiders.mockResolvedValue([]);
    const res = await request(app).get("/api/v1/riders?approvalStatus=PENDING").set(adminKey);
    expect(res.status).toBe(200);
    const args = findRiders.mock.calls[0][0] as { where: unknown; orderBy: unknown; select: Record<string, unknown> };
    expect(args.where).toEqual({ approvalStatus: "PENDING" });
    expect(args.orderBy).toEqual([{ name: "asc" }, { id: "asc" }]);
    expect(args.select).not.toHaveProperty("googleId");
    expect(args.select).not.toHaveProperty("pushToken");
});

it("refuses an unknown rider approval status", async () => {
    const res = await request(app).get("/api/v1/riders?approvalStatus=BANNED").set(adminKey);
    expect(res.status).toBe(400);
    expect(findRiders).not.toHaveBeenCalled();
});

it("sorts prices by brand, then size by number (6kg before 13kg)", async () => {
    findPrices.mockResolvedValue([
        { id: "1", brand: "Total", size: "13kg", price: "3000" },
        { id: "2", brand: "K-Gas", size: "13kg", price: "2900" },
        { id: "3", brand: "K-Gas", size: "6kg", price: "1300" },
    ] as never);
    const res = await request(app).get("/api/v1/cylinder-prices").set(adminKey);
    expect(res.body.map((p: { id: string }) => p.id)).toEqual(["3", "2", "1"]);
});

// ---- GET /admin/summary ----

describe("GET /admin/summary", () => {
    it("counts today's paid orders from Nairobi midnight and the admin queue", async () => {
        aggregateOrders.mockResolvedValue({ _count: { _all: 4 }, _sum: { totalAmount: "12500" } } as never);
        countOrders.mockResolvedValueOnce(3).mockResolvedValueOnce(2);   // active, then stuck
        countVendors.mockResolvedValue(1);
        countRiders.mockResolvedValue(5);
        countPayouts.mockResolvedValue(6);

        const res = await request(app).get("/api/v1/admin/summary").set(adminKey);

        expect(res.status).toBe(200);
        expect(res.headers["cache-control"]).toBe("no-store");
        expect(res.body).toEqual({
            today: { since: startOfBusinessDay().toISOString(), paidOrders: 4, grossValue: "12500" },
            activeOrders: 3,
            needsYou: { ordersStuck: 2, permitsToVerify: 1, ridersToApprove: 5, payoutsToPay: 6 },
        });
        // Only paid orders count as sales; refunds and cancellations don't
        expect(aggregateOrders).toHaveBeenCalledWith(expect.objectContaining({
            where: expect.objectContaining({
                status: { notIn: ["CANCELLED", "REFUNDED"] },
                payment: { is: { status: "COMPLETED" } },
            }),
        }));
    });

    it("reports zero sales on a day with none", async () => {
        aggregateOrders.mockResolvedValue({ _count: { _all: 0 }, _sum: { totalAmount: null } } as never);
        countOrders.mockResolvedValue(0);
        countVendors.mockResolvedValue(0);
        countRiders.mockResolvedValue(0);
        countPayouts.mockResolvedValue(0);
        const res = await request(app).get("/api/v1/admin/summary").set(adminKey);
        expect(res.body.today).toMatchObject({ paidOrders: 0, grossValue: "0" });
    });
});

// ---- Nairobi day boundary ----

describe("startOfBusinessDay", () => {
    it("starts the Nairobi day at 21:00 UTC the evening before", () => {
        // 10:00 in Nairobi on the 13th
        expect(startOfBusinessDay(new Date("2026-12-13T07:00:00Z")).toISOString()).toBe("2026-12-12T21:00:00.000Z");
    });

    it("rolls over at Nairobi midnight, not UTC midnight", () => {
        // 23:59 UTC on the 13th is already 02:59 on the 14th in Nairobi
        expect(startOfBusinessDay(new Date("2026-12-13T23:59:00Z")).toISOString()).toBe("2026-12-13T21:00:00.000Z");
        // 20:59 UTC is still 23:59 on the 13th
        expect(startOfBusinessDay(new Date("2026-12-13T20:59:00Z")).toISOString()).toBe("2026-12-12T21:00:00.000Z");
    });

    it("works for a zone at UTC", () => {
        expect(startOfBusinessDay(new Date("2026-12-13T07:00:00Z"), "UTC").toISOString()).toBe("2026-12-13T00:00:00.000Z");
    });
});

// ---- GET /admin/sentry/issues ----

// One issue as Sentry sends it (only the fields we read, plus one we ignore)
const sentryIssue = (n: number, project = "api") => ({
    id: String(n),
    shortId: `${project.toUpperCase()}-${n}`,
    title: `Error ${n}`,
    level: "error",
    count: String(100 - n),   // Sentry sends counts as text
    userCount: n,
    lastSeen: "2026-12-13T05:00:00Z",
    permalink: `https://gas-mlangoni.sentry.io/issues/${n}/`,
    project: { id: "1", slug: project, name: project },
    hasSeen: false,
});
const sentryReply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("GET /admin/sentry/issues", () => {
    beforeEach(() => {
        vi.stubEnv("SENTRY_API_TOKEN", "test-sentry-token");
        vi.stubEnv("SENTRY_ORG", "gas-mlangoni");
    });

    it("asks Sentry for unresolved issues in every project and trims the answer", async () => {
        fetchMock.mockResolvedValue(sentryReply([sentryIssue(1, "customer-app"), sentryIssue(2, "api"), sentryIssue(3, "api")]));

        const res = await request(app).get("/api/v1/admin/sentry/issues").set(adminKey);

        expect(res.status).toBe(200);
        const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
        expect(url.origin + url.pathname).toBe("https://sentry.io/api/0/organizations/gas-mlangoni/issues/");
        expect(url.searchParams.get("project")).toBe("-1");
        expect(url.searchParams.get("query")).toBe("is:unresolved");
        expect(init.headers).toEqual({ Authorization: "Bearer test-sentry-token" });

        expect(res.body.projects).toEqual([
            { slug: "api", name: "api", unresolved: 2 },
            { slug: "customer-app", name: "customer-app", unresolved: 1 },
        ]);
        expect(res.body.top[0]).toEqual({
            id: "1", shortId: "CUSTOMER-APP-1", title: "Error 1", project: "customer-app", level: "error",
            events: 99, users: 1, lastSeen: "2026-12-13T05:00:00Z", link: "https://gas-mlangoni.sentry.io/issues/1/",
        });
        expect(res.body).toMatchObject({ truncated: false, stale: false, period: "14d" });
        expect(JSON.stringify(res.body)).not.toContain("test-sentry-token");
    });

    it("uses the EU host when configured", async () => {
        vi.stubEnv("SENTRY_API_HOST", "https://de.sentry.io");
        fetchMock.mockResolvedValue(sentryReply([]));
        await request(app).get("/api/v1/admin/sentry/issues").set(adminKey);
        expect((fetchMock.mock.calls[0][0] as URL).origin).toBe("https://de.sentry.io");
    });

    it("marks the counts as a floor when Sentry returns a full page", async () => {
        fetchMock.mockResolvedValue(sentryReply(Array.from({ length: 100 }, (_, i) => sentryIssue(i))));
        const res = await request(app).get("/api/v1/admin/sentry/issues").set(adminKey);
        expect(res.body.truncated).toBe(true);
        expect(res.body.top).toHaveLength(10);
    });

    it("answers 503 when the token isn't set, without calling Sentry", async () => {
        vi.stubEnv("SENTRY_API_TOKEN", "");
        const res = await request(app).get("/api/v1/admin/sentry/issues").set(adminKey);
        expect(res.status).toBe(503);
        expect(res.body).toEqual({ error: "sentry_not_configured" });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each([
        ["refuses the token", () => Promise.resolve(sentryReply({ detail: "Invalid token" }, 401))],
        ["is unreachable", () => Promise.reject(new TypeError("fetch failed"))],
        ["changes its reply", () => Promise.resolve(sentryReply([{ id: 1 }]))],
    ])("answers 502 when Sentry %s", async (_label, reply) => {
        fetchMock.mockImplementation(reply);
        const res = await request(app).get("/api/v1/admin/sentry/issues").set(adminKey);
        expect(res.status).toBe(502);
        expect(res.body).toEqual({ error: "sentry_unavailable" });
    });
});

describe("Sentry cache", () => {
    beforeEach(() => {
        vi.stubEnv("SENTRY_API_TOKEN", "test-sentry-token");
        vi.stubEnv("SENTRY_ORG", "gas-mlangoni");
    });

    it("calls Sentry once a minute at most", async () => {
        fetchMock.mockImplementation(() => Promise.resolve(sentryReply([sentryIssue(1)])));
        const start = Date.parse("2026-12-13T07:00:00Z");
        await getSentrySummary(start);
        await getSentrySummary(start + 30_000);   // 30 s later: cached
        expect(fetchMock).toHaveBeenCalledTimes(1);
        await getSentrySummary(start + 61_000);   // over a minute: asks again
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("shares one call between requests that arrive together", async () => {
        fetchMock.mockImplementation(() => Promise.resolve(sentryReply([])));
        const now = Date.parse("2026-12-13T07:00:00Z");
        await Promise.all([getSentrySummary(now), getSentrySummary(now)]);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("shows the last answer, marked stale, while Sentry is down", async () => {
        const start = Date.parse("2026-12-13T07:00:00Z");
        fetchMock.mockResolvedValueOnce(sentryReply([sentryIssue(1)]));
        await getSentrySummary(start);

        fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
        const stale = await getSentrySummary(start + 2 * 60_000);
        expect(stale.stale).toBe(true);
        expect(stale.top).toHaveLength(1);
    });

    it("gives up on the old answer after 10 minutes", async () => {
        const start = Date.parse("2026-12-13T07:00:00Z");
        fetchMock.mockResolvedValueOnce(sentryReply([sentryIssue(1)]));
        await getSentrySummary(start);

        fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
        await expect(getSentrySummary(start + 11 * 60_000)).rejects.toThrow("Sentry unreachable");
    });
});

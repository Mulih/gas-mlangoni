import { it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { WebSocket, type WebSocketServer } from "ws";
import jwt from "jsonwebtoken";

// setup.ts replaces this module with fakes for every other test file;
// this file tests the real one, over real sockets
vi.unmock("../src/modules/realtime/realtime");

// Fake database: the rider approval check and the order lookup
vi.mock("../src/lib/prisma", () => ({
    prisma: {
        rider: { findUnique: vi.fn() },
        vendor: { findUnique: vi.fn() },
        order: { findUnique: vi.fn() },
    },
}));

import { prisma } from "../src/lib/prisma";
import { signAccessToken, signSignupToken } from "../src/modules/auth/tokens";
import {
    attachRealtime, sendToUser, notifyOrder, notifyOffer, notifyVendorOffer, notifyPaymentFailed, connectionCount,
    LIVE_PATH, CLOSE_UNAUTHORIZED, CLOSE_FORBIDDEN, type LiveEvent,
} from "../src/modules/realtime/realtime";

const findRider = vi.mocked(prisma.rider.findUnique);   // typed handles on the fakes
const findVendor = vi.mocked(prisma.vendor.findUnique);
const findOrder = vi.mocked(prisma.order.findUnique);

let server: Server;
let wss: WebSocketServer;
let url: string;

// A real HTTP server on a free port, with the live endpoint attached
beforeAll(async () => {
    server = createServer();
    wss = attachRealtime(server);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    url = `ws://localhost:${(server.address() as AddressInfo).port}${LIVE_PATH}`;
});

afterAll(async () => {
    wss.close();
    await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
    vi.resetAllMocks();
    findRider.mockResolvedValue({ approvalStatus: "APPROVED" } as never);
    findVendor.mockResolvedValue({ permitStatus: "VERIFIED" } as never);
});

const customerToken = (id = "c-1") => signAccessToken({ sub: id, role: "customer", sid: "s-1" });
const riderToken = (id = "r-1") => signAccessToken({ sub: id, role: "rider", sid: "s-1" });
const vendorToken = (id = "v-1") => signAccessToken({ sub: id, role: "vendor", sid: "s-1" });

// Connects like the apps do, and records what arrives
function connect(token?: string, path = url) {
    const ws = new WebSocket(path, token ? { headers: { Authorization: `Bearer ${token}` } } : {});
    const messages: LiveEvent[] = [];
    ws.on("message", (data) => messages.push(JSON.parse(String(data))));
    const closed = new Promise<number>((resolve) => ws.on("close", (code) => resolve(code)));
    ws.on("error", () => {});   // a refused upgrade shows up as an error, then close
    return { ws, messages, closed };
}

// Waits until the server has checked the token and registered the user
const registered = (role: "customer" | "rider" | "vendor", id: string, count = 1) =>
    vi.waitFor(() => expect(connectionCount(role, id)).toBe(count));

it("delivers an event only to the user it's for", async () => {
    const mine = connect(customerToken("c-1"));
    const other = connect(customerToken("c-2"));
    await registered("customer", "c-1");
    await registered("customer", "c-2");

    sendToUser("customer", "c-1", { type: "order_updated", orderId: "o-1" });
    await vi.waitFor(() => expect(mine.messages).toEqual([{ type: "order_updated", orderId: "o-1" }]));
    expect(other.messages).toEqual([]);

    mine.ws.close();
    other.ws.close();
    await Promise.all([mine.closed, other.closed]);
    // Forgotten once closed. The phone side can report "closed" a moment
    // before the server has run its own clean-up, so wait for it.
    await registered("customer", "c-1", 0);
});

it("reaches every phone a user is signed in on", async () => {
    const phoneA = connect(riderToken("r-9"));
    const phoneB = connect(riderToken("r-9"));
    await registered("rider", "r-9", 2);

    notifyOffer("r-9");
    await vi.waitFor(() => {
        expect(phoneA.messages).toEqual([{ type: "offer_changed" }]);
        expect(phoneB.messages).toEqual([{ type: "offer_changed" }]);
    });
    phoneA.ws.close();
    phoneB.ws.close();
});

it("tells both the customer and the rider when an order changes", async () => {
    findOrder.mockResolvedValue({ customerId: "c-5", riderId: "r-5" } as never);
    const customer = connect(customerToken("c-5"));
    const rider = connect(riderToken("r-5"));
    await registered("customer", "c-5");
    await registered("rider", "r-5");

    notifyOrder("o-5");
    const event = { type: "order_updated", orderId: "o-5" };
    await vi.waitFor(() => {
        expect(customer.messages).toEqual([event]);
        expect(rider.messages).toEqual([event]);
    });
    customer.ws.close();
    rider.ws.close();
});

it("tells the vendor too when their order changes", async () => {
    findOrder.mockResolvedValue({ customerId: "c-8", riderId: null, vendorId: "v-8" } as never);
    const shop = connect(vendorToken("v-8"));
    await registered("vendor", "v-8");
    notifyOrder("o-8");
    await vi.waitFor(() => expect(shop.messages).toEqual([{ type: "order_updated", orderId: "o-8" }]));
    shop.ws.close();
});

it("tells a vendor when an offer for them opens or closes", async () => {
    const shop = connect(vendorToken("v-9"));
    await registered("vendor", "v-9");
    notifyVendorOffer("v-9");
    await vi.waitFor(() => expect(shop.messages).toEqual([{ type: "offer_changed" }]));
    shop.ws.close();
});

it("closes with 4003 for a vendor whose permit isn't verified", async () => {
    findVendor.mockResolvedValue({ permitStatus: "PENDING" } as never);
    expect(await connect(vendorToken("v-2")).closed).toBe(CLOSE_FORBIDDEN);
    expect(connectionCount("vendor", "v-2")).toBe(0);
});

it("tells only the customer when their payment failed", async () => {
    const customer = connect(customerToken("c-6"));
    await registered("customer", "c-6");
    notifyPaymentFailed("c-6", "o-6");
    await vi.waitFor(() => expect(customer.messages).toEqual([{ type: "payment_failed", orderId: "o-6" }]));
    customer.ws.close();
});

it("closes with 4001 when the token is missing or forged, so the app refreshes it", async () => {
    expect(await connect().closed).toBe(CLOSE_UNAUTHORIZED);
    const forged = jwt.sign({ sub: "c-1", role: "customer" }, "not-our-secret");
    expect(await connect(forged).closed).toBe(CLOSE_UNAUTHORIZED);
});

it("closes with 4001 when the access token runs out", async () => {
    // Signed like a real access token, but short-lived. JWT expiry is in
    // whole seconds, so "1 s" can mean a few milliseconds if it's signed
    // late in a second, and the token would be refused before it was ever
    // registered. 2 s always leaves at least one full second.
    const shortLived = jwt.sign({ sub: "c-7", role: "customer", sid: "s-1" }, process.env.JWT_SECRET!, { expiresIn: 2 });
    const { closed } = connect(shortLived);
    await registered("customer", "c-7");
    expect(await closed).toBe(CLOSE_UNAUTHORIZED);
});

it("closes with 4003 for a rider who isn't approved", async () => {
    findRider.mockResolvedValue({ approvalStatus: "SUSPENDED" } as never);
    expect(await connect(riderToken("r-2")).closed).toBe(CLOSE_FORBIDDEN);
    expect(connectionCount("rider", "r-2")).toBe(0);
});

it("closes with 4003 for tokens that have no live channel (sign-up)", async () => {
    const signup = signSignupToken({ sub: "google-1", email: "a@b.c" });
    expect(await connect(signup).closed).toBe(CLOSE_FORBIDDEN);
});

it("refuses connections to any other path", async () => {
    const wrong = url.replace(LIVE_PATH, "/api/v1/other");
    const { ws, closed } = connect(customerToken(), wrong);
    await closed;
    expect(ws.readyState).toBe(WebSocket.CLOSED);
    expect(connectionCount("customer", "c-1")).toBe(0);
});

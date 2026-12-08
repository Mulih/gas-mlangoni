import { it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

// Fake database: only the calls the callback makes
vi.mock("../src/lib/prisma", () => ({
    prisma: {
        payment: { findUnique: vi.fn(), update: vi.fn() },
        order: { update: vi.fn() },
    },
}));
// Dispatch is tested on its own; here we only care whether it was started
vi.mock("../src/modules/orders/dispatch", () => ({ dispatchOrder: vi.fn() }));
// Stock is tested in matching; here: did we reserve, and what if it ran out
vi.mock("../src/modules/matching/matching", () => ({ reserveCylinder: vi.fn() }));

import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { dispatchOrder } from "../src/modules/orders/dispatch";
import { reserveCylinder } from "../src/modules/matching/matching";

const findPayment = vi.mocked(prisma.payment.findUnique);   // typed handles on the fakes
const updatePayment = vi.mocked(prisma.payment.update);
const updateOrder = vi.mocked(prisma.order.update);
const reserve = vi.mocked(reserveCylinder);

beforeEach(() => vi.resetAllMocks());   // every test starts with fakes that return nothing

const GOOD_URL = "/api/v1/payments/callback/test-callback-secret";   // the secret from tests/setup.ts

// What Daraja posts when the customer has paid
const paidCallback = {
    Body: {
        stkCallback: {
            MerchantRequestID: "m-1",
            CheckoutRequestID: "ws_CO_1",
            ResultCode: 0,
            ResultDesc: "The service request is processed successfully.",
            CallbackMetadata: {
                Item: [
                    { Name: "Amount", Value: 1200 },
                    { Name: "MpesaReceiptNumber", Value: "SLK4XYZ123" },
                ],
            },
        },
    },
};

it("answers 404 and changes nothing when the secret is wrong", async () => {
    const res = await request(app).post("/api/v1/payments/callback/guess").send(paidCallback);
    expect(res.status).toBe(404);
    expect(findPayment).not.toHaveBeenCalled();
    expect(dispatchOrder).not.toHaveBeenCalled();
});

it("answers 404 for the old address with no secret", async () => {
    const res = await request(app).post("/api/v1/payments/callback").send(paidCallback);
    expect(res.status).toBe(404);
    expect(findPayment).not.toHaveBeenCalled();
});

it("refuses everyone when DARAJA_CALLBACK_SECRET is not set", async () => {
    const saved = process.env.DARAJA_CALLBACK_SECRET;
    delete process.env.DARAJA_CALLBACK_SECRET;                // simulate a forgotten .env line
    try {
        const res = await request(app).post("/api/v1/payments/callback/undefined").send(paidCallback);
        expect(res.status).toBe(404);
    } finally {
        process.env.DARAJA_CALLBACK_SECRET = saved;           // put it back for the other tests
    }
});

it("with the right secret, marks the payment paid, reserves the cylinder and starts dispatch", async () => {
    findPayment.mockResolvedValue({ id: "p-1", orderId: "o-1", status: "PENDING", order: { status: "PLACED" } } as never);
    reserve.mockResolvedValue(true);
    const res = await request(app).post(GOOD_URL).send(paidCallback);
    expect(res.status).toBe(200);
    expect(updatePayment).toHaveBeenCalledWith({
        where: { id: "p-1" },
        data: { status: "COMPLETED", mpesaReceiptNumber: "SLK4XYZ123" },
    });
    expect(updateOrder).toHaveBeenCalledWith({ where: { id: "o-1" }, data: { status: "ESCROW_HELD" } });
    expect(reserve).toHaveBeenCalledWith({ status: "PLACED" });   // the order, with its vendor, brand and size
    expect(dispatchOrder).toHaveBeenCalledWith("o-1");
});

it("sends no rider, and leaves the order for an admin, when the vendor's stock ran out", async () => {
    findPayment.mockResolvedValue({ id: "p-1", orderId: "o-1", status: "PENDING", order: { status: "PLACED" } } as never);
    reserve.mockResolvedValue(false);   // another paid order took the last cylinder
    const res = await request(app).post(GOOD_URL).send(paidCallback);
    expect(res.status).toBe(200);
    expect(dispatchOrder).not.toHaveBeenCalled();
    expect(updateOrder).toHaveBeenLastCalledWith({ where: { id: "o-1" }, data: { status: "DISPATCH_TIMEOUT" } });
});

it("with the right secret, still answers 200 to a payload it doesn't recognise", async () => {
    const res = await request(app).post(GOOD_URL).send({ hello: "world" });
    expect(res.status).toBe(200);                             // Daraja retries on anything else
    expect(findPayment).not.toHaveBeenCalled();
});

// ---- Live messages (the senders are fakes from setup.ts) ----

it("tells the customer's app the order is paid", async () => {
    const { notifyOrder } = await import("../src/modules/realtime/realtime");
    findPayment.mockResolvedValue({ id: "p-1", orderId: "o-1", status: "PENDING", order: { status: "PLACED" } } as never);
    reserve.mockResolvedValue(true);
    await request(app).post(GOOD_URL).send(paidCallback);
    expect(notifyOrder).toHaveBeenCalledWith("o-1");
});

it("when the customer cancels the M-Pesa prompt, marks the payment CANCELLED and tells their app", async () => {
    const { notifyPaymentFailed } = await import("../src/modules/realtime/realtime");
    findPayment.mockResolvedValue({ id: "p-1", orderId: "o-1", status: "PENDING", order: { status: "PLACED", customerId: "c-1" } } as never);
    const cancelled = { Body: { stkCallback: { MerchantRequestID: "m-1", CheckoutRequestID: "ws_CO_1", ResultCode: 1032, ResultDesc: "Request cancelled by user" } } };
    const res = await request(app).post(GOOD_URL).send(cancelled);
    expect(res.status).toBe(200);
    expect(updatePayment).toHaveBeenCalledWith({ where: { id: "p-1" }, data: { status: "CANCELLED" } });
    expect(updateOrder).not.toHaveBeenCalled();           // the order stays PLACED, so they can pay again
    expect(notifyPaymentFailed).toHaveBeenCalledWith("c-1", "o-1");
    expect(dispatchOrder).not.toHaveBeenCalled();
});

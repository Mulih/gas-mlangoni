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

import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { dispatchOrder } from "../src/modules/orders/dispatch";

const findPayment = vi.mocked(prisma.payment.findUnique);   // typed handles on the fakes
const updatePayment = vi.mocked(prisma.payment.update);
const updateOrder = vi.mocked(prisma.order.update);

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

it("with the right secret, marks the payment paid and starts dispatch", async () => {
    findPayment.mockResolvedValue({ id: "p-1", orderId: "o-1", status: "PENDING", order: { status: "PLACED" } } as never);
    const res = await request(app).post(GOOD_URL).send(paidCallback);
    expect(res.status).toBe(200);
    expect(updatePayment).toHaveBeenCalledWith({
        where: { id: "p-1" },
        data: { status: "COMPLETED", mpesaReceiptNumber: "SLK4XYZ123" },
    });
    expect(updateOrder).toHaveBeenCalledWith({ where: { id: "o-1" }, data: { status: "ESCROW_HELD" } });
    expect(dispatchOrder).toHaveBeenCalledWith("o-1");
});

it("with the right secret, still answers 200 to a payload it doesn't recognise", async () => {
    const res = await request(app).post(GOOD_URL).send({ hello: "world" });
    expect(res.status).toBe(200);                             // Daraja retries on anything else
    expect(findPayment).not.toHaveBeenCalled();
});

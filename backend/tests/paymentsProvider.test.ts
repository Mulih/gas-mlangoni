import { it, expect, vi, beforeEach, afterEach } from "vitest";

// Only the switch is tested here; the callback steps have their own tests
vi.mock("../src/modules/payments/stkCallback", () => ({
    processStkCallback: vi.fn(),
}));
vi.mock("../src/modules/payments/darajaClient", () => ({
    initiateStkPush: vi.fn(),
}));

import { startStkPush } from "../src/modules/payments/paymentProvider";
import { processStkCallback } from "../src/modules/payments/stkCallback";
import { initiateStkPush } from "../src/modules/payments/darajaClient";

const processCallback = vi.mocked(processStkCallback);
const realPush = vi.mocked(initiateStkPush);

const req = { phone: "254712345678", amount: 1200, orderId: "o-1", accountReference: "o-1" };

beforeEach(() => {
    vi.resetAllMocks();
    // Lets the test skip the 5-second wait instantly
    vi.useFakeTimers();
    processCallback.mockResolvedValue();
});

afterEach(() => {
    vi.useRealTimers();
    delete process.env.PAYMENTS_PROVIDER;
    process.env.NODE_ENV = "test";
});

it("uses the real Daraja push by default", async () => {
    realPush.mockResolvedValue({ merchantRequestId: "m", checkoutRequestId: "c" });
    await startStkPush(req);
    expect(realPush).toHaveBeenCalledWith(req);
});

it("in fake mode, never calls Daraja and reports success a few seconds later", async () => {
    process.env.PAYMENTS_PROVIDER = "fake";
    const ids = await startStkPush(req);

    expect(realPush).not.toHaveBeenCalled();
    // The pretend customer hasn't entered the PIN yet
    expect(processCallback).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(5000);

    expect(processCallback).toHaveBeenCalledWith({
        Body: {
            stkCallback: expect.objectContaining({
                CheckoutRequestID: ids.checkoutRequestId,
                ResultCode: 0,
            }),
        },
    });
});

it("refuses fake mode in production", async () => {
    process.env.PAYMENTS_PROVIDER = "fake";
    process.env.NODE_ENV = "production";
    await expect(startStkPush(req)).rejects.toThrow("not allowed in production");
});

it("refuses an unknown provider", async () => {
    process.env.PAYMENTS_PROVIDER = "paypal";
    await expect(startStkPush(req)).rejects.toThrow("Unknown PAYMENTS_PROVIDER");
});
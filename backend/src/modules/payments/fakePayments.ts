import { randomUUID } from "node:crypto";
import * as Sentry from "@sentry/node";
import type { StkPushRequest, StkPushResult } from "./darajaClient";
import { processStkCallback } from "./stkCallback";

// How long the pretend customer takes to enter their PIN.
// Long enough to see the app's "waiting for payment" state.
const FAKE_PIN_DELAY_MS = 5000;

// Development stand-in for initiateStkPush: no Safaricom, no phone, no PIN.
// A few seconds later it reports a successful payment through the same
// code a real Daraja callback runs, so the order moves on as in real life.
export function fakeStkPush(req: StkPushRequest): StkPushResult {
    const ids = {
        merchantRequestId: `fake-merchant-${randomUUID()}`,
        checkoutRequestId: `fake-checkout-${randomUUID()}`,
    };
    console.log(
        `[payments] fake STK push for order ${req.orderId}: ` +
        `KSh ${req.amount}, paid in ${FAKE_PIN_DELAY_MS / 1000}s`,
    );

    // Not awaited: the pay route answers now and "M-Pesa" answers later,
    // like the real thing. By then the route has saved the Payment row.
    setTimeout(() => {
        processStkCallback(paidCallback(ids, req.amount)).catch((err) => {
            console.error("[payments] fake payment failed:", err);
            Sentry.captureException(err);
        });
    }, FAKE_PIN_DELAY_MS);

    return ids;
}

// The body Daraja sends for a successful payment, with a made-up receipt
function paidCallback(ids: StkPushResult, amount: number) {
    return {
        Body: {
            stkCallback: {
                MerchantRequestID: ids.merchantRequestId,
                CheckoutRequestID: ids.checkoutRequestId,
                ResultCode: 0,
                ResultDesc: "Fake payment for development",
                CallbackMetadata: {
                    Item: [
                        { Name: "Amount", Value: amount },
                        { Name: "MpesaReceiptNumber", Value: `FAKE${Date.now()}` },
                    ],
                },
            },
        },
    };
}
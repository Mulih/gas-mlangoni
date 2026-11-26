import { initiateStkPush, type StkPushRequest, type StkPushResult } from "./darajaClient";
import { fakeStkPush } from "./fakePayments";

// Picks how payments are taken, from PAYMENTS_PROVIDER:
//   "daraja" (default): a real STK push to the customer's phone
//   "fake": no M-Pesa at all; the payment succeeds by itself
// Read on every call, not at import, so tests can change it.
export async function startStkPush(req: StkPushRequest): Promise<StkPushResult> {
    const provider = process.env.PAYMENTS_PROVIDER ?? "daraja";

    if (provider === "daraja") return initiateStkPush(req);

    if (provider === "fake") {
        // Would mark real orders paid without any money moving
        if (process.env.NODE_ENV === "production") {
            throw new Error("PAYMENTS_PROVIDER=fake is not allowed in production");
        }
        return fakeStkPush(req);
    }

    throw new Error(`Unknown PAYMENTS_PROVIDER: ${provider}`);
}
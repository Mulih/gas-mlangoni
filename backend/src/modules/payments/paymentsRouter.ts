import { Router } from "express";
import * as Sentry from "@sentry/node";
import { timingSafeEqual } from "node:crypto";
import { processStkCallback } from "./stkCallback";

export const paymentsRouter = Router();

// Daraja can't send our tokens, and it doesn't sign its callbacks.
// So the proof that a callback is really from Daraja is a long random
// secret in the URL itself: we give Daraja the full URL when starting
// each payment (see darajaClient), and nobody else knows it.
function isCallbackSecret(given: string): boolean {
    // Read now, not at import, so tests can change it
    const expected = process.env.DARAJA_CALLBACK_SECRET;
    // A missing .env line locks the route
    if (!expected) return false;
    const a = Buffer.from(given);
    const b = Buffer.from(expected);
    // Constant time, like the admin key
    return a.length === b.length && timingSafeEqual(a, b);
}

paymentsRouter.post<{ secret: string }>("/callback/:secret", async (req, res) => {
    // Not Daraja: answer like a route that doesn't exist, and touch nothing
    if (!isCallbackSecret(req.params.secret)) {
        return res.status(404).json({ error: "Not found" });
    }

    // Daraja needs a 200 whatever happens, or it keeps retrying.
    // So errors go to Sentry instead of failing the request.
    try {
        await processStkCallback(req.body);
    } catch (err) {
        Sentry.captureException(err);
    }

    res.status(200).json({ ResultCode: 0, ResultDesc: "Accepted" });
});

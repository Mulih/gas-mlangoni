import { ApiError } from "../api/client";

// The backend answers auth failures with stable codes ({ error: "invalid_code", ... }).
// The wording lives here, so it can change without touching the server, and the app
// never has to compare message text. Same codes and copy as the customer app.
const NO_CONNECTION = "No connection. Check your internet and try again.";
const UNKNOWN = "Something went wrong. Please try again.";

// Reads the backend's error code out of an ApiError, or null for anything else
export function errorCode(err: unknown): string | null {
    if (!(err instanceof ApiError)) return null;
    const code = (err.body as { error?: unknown } | null)?.error;
    return typeof code === "string" ? code : null;
}

// Turns any error from a phone-code call into a sentence to show the rider.
export function authErrorMessage(err: unknown): string {
    if (!(err instanceof ApiError)) return NO_CONNECTION;   // fetch itself failed: the server was never reached
    const body = (err.body ?? {}) as { attemptsLeft?: unknown; retryAfterSec?: unknown };

    switch (errorCode(err)) {
        case "invalid_phone":
            return "Enter a valid Safaricom or Airtel number, like 0712 345 678.";
        case "invalid_code": {
            const left = body.attemptsLeft;
            if (typeof left !== "number") return "That code isn't right. Try again.";
            return `That code isn't right. ${left} ${left === 1 ? "try" : "tries"} left.`;
        }
        case "code_expired":
            return "That code has expired. Request a new one.";
        case "too_many_attempts":
            return "Too many wrong tries. Request a new code.";
        case "rate_limited": {
            const wait = body.retryAfterSec;
            if (typeof wait !== "number") return "Too many requests. Please wait and try again.";
            return wait < 90
                ? `Please wait ${wait} seconds before asking for another code.`
                : `Too many codes requested. Try again in about ${Math.ceil(wait / 60)} minutes.`;
        }
        case "sms_failed":
            return "We couldn't send the SMS. Please try again.";
        case "phone_taken":
            return "This phone number is already registered.";
        case "already_signed_up":
            return "This Google account already has a rider profile. Log out and sign in again.";
        default:
            return UNKNOWN;
    }
}

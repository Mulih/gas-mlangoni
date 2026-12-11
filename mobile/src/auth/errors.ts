import { ApiError } from "../api/client";

// The backend answers auth failures with stable codes ({ error: "invalid_code", ... }).
// The wording lives here, so it can change without touching the server, and the app
// never has to compare message text.
const NO_CONNECTION = "No connection. Check your internet and try again.";
const UNKNOWN = "Something went wrong. Please try again.";

// Turns any error from an auth call into a sentence to show the customer.
export function authErrorMessage(err: unknown): string {
    if (!(err instanceof ApiError)) return NO_CONNECTION;   // fetch itself failed: the server was never reached

    switch (err.message) {
        case "invalid_phone":
            return "Enter a valid Safaricom or Airtel number, like 712 345 678.";
        case "invalid_code": {
            const left = err.body.attemptsLeft;
            if (typeof left !== "number") return "That code isn't right. Try again.";
            return `That code isn't right. ${left} ${left === 1 ? "try" : "tries"} left.`;
        }
        case "code_expired":
            return "That code has expired. Request a new one.";
        case "too_many_attempts":
            return "Too many wrong tries. Request a new code.";
        case "rate_limited": {
            const wait = err.body.retryAfterSec;
            if (typeof wait !== "number") return "Too many requests. Please wait and try again.";
            return wait < 90
                ? `Please wait ${wait} seconds before asking for another code.`
                : `Too many codes requested. Try again in about ${Math.ceil(wait / 60)} minutes.`;
        }
        case "sms_failed":
            return "We couldn't send the SMS. Please try again.";
        case "google_conflict":
            return "This number is already linked to a different Google account. Use another number, or sign in with your phone instead.";
        case "invalid_signup_token":
            return "Your Google sign-in timed out. Go back and continue with Google again.";
        default:
            return UNKNOWN;
    }
}

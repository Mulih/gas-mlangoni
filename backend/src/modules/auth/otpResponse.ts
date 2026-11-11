import type { Response } from "express";
import type { OtpError } from "./otp";

// HTTP status for each OTP error code; the code itself goes in the body for the app
const OTP_STATUS: Record<OtpError["code"], number> = {
    invalid_code: 400,
    code_expired: 400,
    too_many_attempts: 429,
    rate_limited: 429,
    sms_failed: 502,
};

// Shared by every route that checks a code (customer sign-in, rider sign-up),
// so the apps get the same answer shape from both.
export function sendOtpError(res: Response, err: OtpError) {
    return res.status(OTP_STATUS[err.code]).json({ error: err.code, ...err.extra });
}

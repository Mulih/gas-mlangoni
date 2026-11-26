import { z } from "zod";

// Body for POST /auth/google. "vendor" joins the enum when the vendor app is built.
export const googleSignInSchema = z.object({
    idToken: z.string().min(1, "idToken is required"),  // the token the app got from google
    role: z.enum(["rider", "admin"]),   // which app is signing in
});

// Body for POST /auth/otp/request. The phone is normalised in the route, so it can
// answer with the stable invalid_phone code instead of a generic validation error.
export const otpRequestSchema = z.object({
    phone: z.string(),
    purpose: z.enum(["SIGN_IN", "RIDER_PHONE"]).default("SIGN_IN"),
});

// Body for POST /auth/otp/verify (customer sign-in)
export const otpVerifySchema = z.object({
    phone: z.string(),
    code: z.string().regex(/^\d{6}$/, "code must be 6 digits"),
});

// Body for POST /auth/refresh and POST /auth/logout
export const refreshSchema = z.object({
    refreshToken: z.string().min(1, "refreshToken is required"),
});
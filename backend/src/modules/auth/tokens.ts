import jwt from "jsonwebtoken";     // signs and checks our own tokens

// the kinds of user a role token can desribe. "google" = signed in with Google but not signed up yet.
export type Role = "google" | "rider" | "vendor" | "customer";

// what is put inside a role token
export interface RoleTokenPayload {
    sub: string;    // who: the rider id, or the Google id for a "google" token
    role: Role;     // what kind of user they are
    email?: string;  // only present for "google" tokens, so we can show the email in the signup form
    sid?: string;   // the Session row behind an access token; absent on a "google" sign-up token
}

// Short-lived token for a signed-in customer or rider. The app swaps its refresh token
// for a new one of these every 15 minutes, so a stolen access token is useful only briefly.
export function signAccessToken(payload: { sub: string; role: "customer" | "rider"; sid: string }): string {
    return jwt.sign(payload, secret(), { expiresIn: "15m" });
}

// Reads the secret at call time (not at import), so tests ccan set it first
function secret(): string {
    const s = process.env.JWT_SECRET;   // same secret the customer tokens use
    if (!s) throw new Error("JWT_SECRET is not set");  // refuse to sign anything with an empty secret
    return s;
}

// Token for someone who signed in with Google but hasn't signed up as a rider yet.
// It only opens the sign-up route, and lasts 15 minutes: long enough to fill in the form.
export function signSignupToken(payload: { sub: string; email: string }): string {
    return jwt.sign({ ...payload, role: "google" }, secret(), { expiresIn: "15m" });
}

// Checks the signature and expiry, then returns what's inside.
// Throws if the token is forged or expired. Fields can be missing (a customer token has no role),
// so the caller decides what a missing role means.
export function verifyRoleToken(token: string): Partial<RoleTokenPayload> {
    const decoded = jwt.verify(token, secret());  // throws on a bad signature or an expired token
    if (typeof decoded === "string") return {};   // a plain-string payload is never one of ours
    return { sub: decoded.sub, role: decoded.role, email: decoded.email, sid: decoded.sid };
}
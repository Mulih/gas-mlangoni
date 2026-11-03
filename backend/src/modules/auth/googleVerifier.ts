import { OAuth2Client } from "google-auth-library";   // Google's token checker

// A specific error type, so the route can turn "Google said no" into a 401 instead of a 500
export class InvalidGoogleTokenError extends Error {}

// One client for the whole app; it caches Google's public signing keys between requests
const client = new OAuth2Client();

// Asks Google whether this ID token is genuine, unexpired, issued for OUR app, and for a verified email.
export async function verifyGoogleIdToken(idToken: string): Promise<{ googleId: string; email: string }> {
    const audience = process.env.GOOGLE_WEB_CLIENT_ID;                       // our web client id, read at call time
    if (!audience) throw new Error("GOOGLE_WEB_CLIENT_ID is not set");      // a setup mistake, so a 500, not the user's fault

    let payload;
    try {
        // BOTH lines must be inside the try, so any refusal from Google is caught below
        const ticket = await client.verifyIdToken({ idToken, audience });   // checks signature, expiry and audience
        payload = ticket.getPayload();                                       // the claims inside the token
    } catch {
        // Swap Google's error for ours; never rethrow the original here
        throw new InvalidGoogleTokenError("Google rejected this token");
    }

    // Google must tell us who this is, with an email it has verified
    if (!payload?.sub || !payload.email || payload.email_verified !== true) {
        throw new InvalidGoogleTokenError("Google account email is not verified");
    }
    return { googleId: payload.sub, email: payload.email };                 // sub = Google's permanent user id
}
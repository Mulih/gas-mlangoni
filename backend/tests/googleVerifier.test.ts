import { it, expect, vi, beforeEach } from "vitest";

// vi.hoisted runs before vi.mock below (both move to the top of the file), so the mock can use these
const { verify, google } = vi.hoisted(() => ({
    verify: vi.fn(),                                        // records what Google was asked; never throws itself
    google: { answer: async (): Promise<unknown> => ({}) }, // what "Google" answers; each test replaces it
}));

// Replace Google's client with a class whose verifyIdToken records the call, then answers with a plain function.
// The answer is kept outside vi.fn on purpose: a vi.fn that rejects gets reported by Vitest even when our code catches it.
vi.mock("google-auth-library", () => ({
    OAuth2Client: class {
        verifyIdToken = (options: unknown) => {
            verify(options);        // remember the arguments, for toHaveBeenCalledWith
            return google.answer(); // resolve or reject, as the current test decided
        };
    },
}));

import { verifyGoogleIdToken, InvalidGoogleTokenError } from "../src/modules/auth/googleVerifier";

beforeEach(() => verify.mockReset());   // forget the previous test's calls

// Builds what Google's verifyIdToken returns: an object with getPayload()
const ticket = (payload: object) => ({ getPayload: () => payload });

it("checks the token against GOOGLE_WEB_CLIENT_ID and returns the identity", async () => {
    google.answer = async () => ticket({ sub: "g-1", email: "a@b.co", email_verified: true });  // Google says yes
    await expect(verifyGoogleIdToken("tok")).resolves.toEqual({ googleId: "g-1", email: "a@b.co" });
    expect(verify).toHaveBeenCalledWith({ idToken: "tok", audience: "test-web-client" });       // asked about OUR app
});

it("rejects a token Google refuses, such as one issued for another app", async () => {
    google.answer = async () => { throw new Error("Wrong recipient, payload audience != requiredAudience"); }; // Google says no
    await expect(verifyGoogleIdToken("tok")).rejects.toBeInstanceOf(InvalidGoogleTokenError);
});

it("rejects an account whose email Google hasn't verified", async () => {
    google.answer = async () => ticket({ sub: "g-1", email: "a@b.co", email_verified: false }); // valid token, unverified email
    await expect(verifyGoogleIdToken("tok")).rejects.toBeInstanceOf(InvalidGoogleTokenError);
});
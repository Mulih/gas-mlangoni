import { z } from "zod";

// Body for POST /auth/google. "vendor" joins the enum when the vendor app is built.
export const googleSignInSchema = z.object({
    idToken: z.string().min(1, "idToken is required"),  // the token the app got from google
    role: z.enum(["rider"]),   // which app is signing in
});
import { Router } from "express";
import { prisma } from "../../lib/prisma";
import { validate } from "../../middleware/validate";
import { googleSignInSchema } from "./authSchemas";
import { verifyGoogleIdToken, InvalidGoogleTokenError } from "./googleVerifier";
import { signRoleToken } from "./tokens";
import { riderProfileSelect } from "../riders/riderProfile";

export const authRouter = Router();

authRouter.post("/google", validate(googleSignInSchema), async (req, res) => {
    const { idToken } = req.body;  // checked by validate

    let identity;
    try {
        identity = await verifyGoogleIdToken(idToken);  //who google says this is
    } catch (err) {
        if (err instanceof InvalidGoogleTokenError) {
            return res.status(401).json({ error: "Couldn't verify Google sign-in" });
        }
        throw err;  // anything else is a server error, not the user's fault
    }

    // Has this Google account already signed up as a rider?
    const rider = await prisma.rider.findUnique({
        where: { googleId: identity.googleId },
        select: riderProfileSelect,  // only the safe fields
    });

    if (rider) {
        // signed up already: a rider token. Approval is checked per request by requireApproved, not here.
        return res.json({ token: signRoleToken({ sub: rider.id, role: "rider" }), rider });
    }

    // Not signed up yet: a google token that only allows the sign-up route
    res.json({
        token: signRoleToken({ sub: identity.googleId, role: "google", email: identity.email }),
        rider: null,
    });
});
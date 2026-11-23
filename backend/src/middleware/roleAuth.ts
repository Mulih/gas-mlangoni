import { timingSafeEqual } from "node:crypto";                          // compares secrets without leaking timing
import type { Request, Response, NextFunction } from "express";
import * as Sentry from "@sentry/node";                                 // tags errors with the user id
import { prisma } from "../lib/prisma";                                 // to look up the rider's approval status
import { verifyRoleToken, type Role, type RoleTokenPayload } from "../modules/auth/tokens";  // checks the token and reads its payload

// Teach TypeScript that a request can carry the checked token
declare global {
    namespace Express {
        interface Request {
            auth?: RoleTokenPayload; // set by requireRole once the token is checked
        }
    }
}

// Gate: only lets through a valid token of the given role.
// 401 = we don't know who you are. 403 = we know who you are, but this route isn't for you.
export function requireRole(role: Role) {
    return (req: Request, res: Response, next: NextFunction) => {
        const header = req.headers.authorization;                                // expected: "Bearer <token>"
        if (!header?.startsWith("Bearer ")) {
            return res.status(401).json({ error: "Missing or malformed Authorization header" });
        }
        let payload: Partial<RoleTokenPayload>;
        try {
            payload = verifyRoleToken(header.slice(7));                          // strip "Bearer " and check it
        } catch {
            return res.status(401).json({ error: "Invalid or expired token" });  // forged or expired
        }
        if (payload.role !== role || !payload.sub) {
            return res.status(403).json({ error: "Access denied" });             // valid token, wrong kind of user
        }
        req.auth = payload as RoleTokenPayload;                                  // later handlers read req.auth.sub
        Sentry.setUser({ id: payload.sub });                                     // errors in this request show which user hit them (id only, no PII)
        next();                                                                  // let the request continue
    };
}

// Gate: only lets through riders the admin has approved. Use it after requireRole("rider").
// It reads the database on every request, so a suspension takes effect on the rider's very next request.
export async function requireApproved(req: Request, res: Response, next: NextFunction) {
    const rider = await prisma.rider.findUnique({ where: { id: req.auth!.sub } }); // "!" is safe: requireRole ran first
    if (!rider) return res.status(401).json({ error: "Rider not found" });          // token outlived its rider
    if (rider.approvalStatus !== "APPROVED") {
        return res.status(403).json({ error: "Rider not approved" });               // PENDING or SUSPENDED
    }
    next();
}

// Gate: only lets through requests that send the admin key in the x-admin-key header.
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
    const expected = process.env.ADMIN_API_KEY;               // read now, not at import, so tests can change it
    const given = req.header("x-admin-key");                  // what the caller sent
    if (!expected || !given) {
        return res.status(401).json({ error: "Admin key required" });   // a missing .env key locks the route
    }
    const a = Buffer.from(given);                             // timingSafeEqual compares bytes
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {    // same length and same bytes, compared in constant time
        return res.status(401).json({ error: "Admin key required" });
    }
    next();
}
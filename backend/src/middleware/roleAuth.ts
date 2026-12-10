import { timingSafeEqual } from "node:crypto";                          // compares secrets without leaking timing
import type { Request, Response, NextFunction } from "express";
import * as Sentry from "@sentry/node";                                 // tags errors with the user id
import { prisma } from "../lib/prisma";                                 // to look up the rider's approval status
import { verifyRoleToken, type Role, type RoleTokenPayload } from "../modules/auth/tokens";  // checks the token and reads its payload
import { isAdminEmail } from "../modules/auth/adminEmails"; // dashboard's allow list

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

// Gate: only lets through vendors whose EPRA permit an admin has verified.
// Use it after requireRole("vendor"). Read on every request, like riders,
// so a permit marked EXPIRED or REJECTED stops orders at once.
export async function requireVerifiedVendor(req: Request, res: Response, next: NextFunction) {
    const vendor = await prisma.vendor.findUnique({ where: { id: req.auth!.sub }, select: { permitStatus: true } });
    if (!vendor) return res.status(401).json({ error: "Vendor not found" });
    if (vendor.permitStatus !== "VERIFIED") {
        return res.status(403).json({ error: "Vendor not verified" });
    }
    next();
}

// Gate: only lets through an admin. Two ways in:
//      1. the dashboard: "Authorization: Bearer <admin token>" from POST /auth/google with role "admin"
//      2. scripts and curl: the shared key in the x-admin-key header (to be removed once the dashboard covers everything)
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
    const header = req.headers.authorization;
    if (header?.startsWith("Bearer ")) {
        try {
            const payload = verifyRoleToken(header.slice(7));
            // the allow-list is checked again on every request, not just at sign in;
            // taking an email off ADMIN_EMAILS locks that person out even if their token has time left.
            if (payload.role === "admin" && payload.sub && isAdminEmail(payload.email)) {
                req.auth = payload as RoleTokenPayload;
                Sentry.setUser({ id: payload.sub });
                return next();
            }
        } catch {
            // forged or expired: fall through to the key check, which refuses
        }
    }

    const expected = process.env.ADMIN_API_KEY;               // read now, not at import, so tests can change it
    const given = req.header("x-admin-key");                  // what the caller sent
    if (!expected || !given) {
        return res.status(401).json({ error: "Admin sign-in required" });   // a missing .env key locks the route
    }
    const a = Buffer.from(given);                             // timingSafeEqual compares bytes
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {    // same length and same bytes, compared in constant time
        return res.status(401).json({ error: "Admin sign-in required" });
    }
    next();
}
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { prisma } from "../../lib/prisma";
import type { Prisma, UserType } from "../../generated/prisma/client";
import { signAccessToken } from "./tokens";

const SESSION_TTL_MS = 60 * 24 * 60 * 60_000;   // 60 days, renewed on every refresh

export type SessionErrorCode = "invalid_refresh" | "refresh_reused";

export class SessionError extends Error {
    constructor(public readonly code: SessionErrorCode) {
        super(code);
    }
}

// A refresh token is 32 random bytes, so unlike a password it can't be guessed;
// a plain fast SHA-256 is enough to make a leaked database useless for signing in
const hashRefresh = (token: string) => createHash("sha256").update(token).digest("hex");

const ROLES = { CUSTOMER: "customer", RIDER: "rider", VENDOR: "vendor" } as const;
const roleFor = (userType: UserType) => ROLES[userType];

interface SessionUser {
    userType: UserType;
    userId: string;
}

// Opens a session for one device and returns the tokens the app keeps.
// Pass a transaction client so it commits together with the OTP being consumed.
// familyId/pushToken are only passed by rotateSession, to carry them over.
export async function createSession(
    db: Prisma.TransactionClient,
    user: SessionUser,
    carry: { familyId?: string; pushToken?: string | null } = {},
) {
    const refreshToken = randomBytes(32).toString("base64url");
    const session = await db.session.create({
        data: {
            userType: user.userType,
            userId: user.userId,
            refreshTokenHash: hashRefresh(refreshToken),
            familyId: carry.familyId ?? randomUUID(),   // a new sign-in starts a new family
            pushToken: carry.pushToken ?? null,
            expiresAt: new Date(Date.now() + SESSION_TTL_MS),
        },
        select: { id: true },
    });
    const accessToken = signAccessToken({ sub: user.userId, role: roleFor(user.userType), sid: session.id });
    return { accessToken, refreshToken, sessionId: session.id };
}

// Revokes every session descended from the same sign-in
async function revokeFamily(familyId: string) {
    await prisma.session.updateMany({
        where: { familyId, revokedAt: null },
        data: { revokedAt: new Date() },
    });
}

// Swaps a refresh token for a new pair. Each refresh token works exactly once.
// If an already-swapped token comes back, someone else has a copy of it (or of its
// successor), so we can't tell thief from owner: we sign the whole family out.
export async function rotateSession(refreshToken: string) {
    const current = await prisma.session.findUnique({
        where: { refreshTokenHash: hashRefresh(refreshToken) },
    });
    if (!current || current.revokedAt || current.expiresAt.getTime() <= Date.now()) {
        throw new SessionError("invalid_refresh");
    }
    if (current.replacedAt) {
        await revokeFamily(current.familyId);
        throw new SessionError("refresh_reused");
    }

    const next = await prisma.$transaction(async (tx) => {
        // Claim the old row with a condition, so two simultaneous refreshes can't both succeed
        const claimed = await tx.session.updateMany({
            where: { id: current.id, replacedAt: null, revokedAt: null },
            data: { replacedAt: new Date() },
        });
        if (claimed.count === 0) return null;
        return createSession(tx, current, { familyId: current.familyId, pushToken: current.pushToken });
    });

    if (!next) {
        // lost the race to another refresh with the same token: same as reuse
        await revokeFamily(current.familyId);
        throw new SessionError("refresh_reused");
    }
    return { accessToken: next.accessToken, refreshToken: next.refreshToken };
}

// Signs this device out. Unknown or already-revoked tokens are fine: logout always "works".
export async function revokeSession(refreshToken: string) {
    const current = await prisma.session.findUnique({
        where: { refreshTokenHash: hashRefresh(refreshToken) },
        select: { familyId: true },
    });
    if (current) await revokeFamily(current.familyId);
}

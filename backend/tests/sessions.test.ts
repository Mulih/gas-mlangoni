import { it, expect, vi, beforeEach, afterEach } from "vitest";

// In-memory sessions table understanding only the queries sessions.ts makes
const { db, rows } = vi.hoisted(() => {
    type Row = {
        id: string; userType: string; userId: string; refreshTokenHash: string; familyId: string;
        replacedAt: Date | null; revokedAt: Date | null; expiresAt: Date; pushToken: string | null;
    };
    const rows: Row[] = [];
    let nextId = 1;

    // where: { id?, familyId?, replacedAt?: null, revokedAt?: null }
    const matches = (r: Row, w: Record<string, any>) =>
        (w.id === undefined || r.id === w.id) &&
        (w.familyId === undefined || r.familyId === w.familyId) &&
        (w.replacedAt === undefined || r.replacedAt === w.replacedAt) &&
        (w.revokedAt === undefined || r.revokedAt === w.revokedAt);

    const session = {
        create: async ({ data }: any) => {
            const row = { id: `s${nextId++}`, replacedAt: null, revokedAt: null, ...data };
            rows.push(row);
            return { id: row.id };
        },
        findUnique: async ({ where }: any) => {
            const row = rows.find((r) => r.refreshTokenHash === where.refreshTokenHash);
            return row ? { ...row } : null;
        },
        updateMany: async ({ where, data }: any) => {
            const hit = rows.filter((r) => matches(r, where));
            for (const r of hit) Object.assign(r, data);
            return { count: hit.length };
        },
    };
    const db = { session, $transaction: async (fn: any) => fn({ session }) };
    return { db, rows };
});

vi.mock("../src/lib/prisma", () => ({ prisma: db }));

import { createSession, rotateSession, revokeSession, SessionError } from "../src/modules/auth/sessions";
import { verifyRoleToken } from "../src/modules/auth/tokens";

beforeEach(() => {
    rows.length = 0;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-08T10:00:00Z"));
});
afterEach(() => vi.useRealTimers());

const CUSTOMER = { userType: "CUSTOMER" as const, userId: "cust-1" };
const signIn = () => createSession(db as never, CUSTOMER);

async function expectSessionError(p: Promise<unknown>, code: string) {
    const err = await p.then(() => null, (e) => e);
    expect(err).toBeInstanceOf(SessionError);
    expect(err.code).toBe(code);
}

it("creates a session whose access token names the user, role and session", async () => {
    const { accessToken, refreshToken, sessionId } = await signIn();
    expect(verifyRoleToken(accessToken)).toMatchObject({ sub: "cust-1", role: "customer", sid: sessionId });
    // only a hash is stored, never the token itself
    expect(rows[0]!.refreshTokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0]!.refreshTokenHash).not.toBe(refreshToken);
});

it("gives a rider session the rider role", async () => {
    const { accessToken } = await createSession(db as never, { userType: "RIDER", userId: "r-1" });
    expect(verifyRoleToken(accessToken)).toMatchObject({ sub: "r-1", role: "rider" });
});

it("gives a vendor session the vendor role", async () => {
    const { accessToken } = await createSession(db as never, { userType: "VENDOR", userId: "v-1" });
    expect(verifyRoleToken(accessToken)).toMatchObject({ sub: "v-1", role: "vendor" });
});

it("rotates: the new refresh token works, in the same family, with a fresh 60 days", async () => {
    const first = await signIn();
    vi.setSystemTime(new Date("2026-11-20T10:00:00Z"));
    const second = await rotateSession(first.refreshToken);

    expect(second.refreshToken).not.toBe(first.refreshToken);
    expect(rows).toHaveLength(2);
    expect(rows[1]!.familyId).toBe(rows[0]!.familyId);
    expect(rows[1]!.expiresAt).toEqual(new Date("2027-01-19T10:00:00Z"));
    await expect(rotateSession(second.refreshToken)).resolves.toBeTruthy();
});

it("carries the push token over to the new session", async () => {
    const first = await signIn();
    rows[0]!.pushToken = "ExponentPushToken[abc]";
    await rotateSession(first.refreshToken);
    expect(rows[1]!.pushToken).toBe("ExponentPushToken[abc]");
});

it("reusing an old refresh token signs the whole family out", async () => {
    const first = await signIn();
    const second = await rotateSession(first.refreshToken);

    await expectSessionError(rotateSession(first.refreshToken), "refresh_reused");
    // the thief's copy is dead, and so is the legitimate newer token
    await expectSessionError(rotateSession(second.refreshToken), "invalid_refresh");
});

it("reuse in one family doesn't touch another device's session", async () => {
    const phone = await signIn();
    const tablet = await signIn();
    await rotateSession(phone.refreshToken);
    await expectSessionError(rotateSession(phone.refreshToken), "refresh_reused");
    await expect(rotateSession(tablet.refreshToken)).resolves.toBeTruthy();
});

it("rejects an unknown refresh token", async () => {
    await expectSessionError(rotateSession("not-a-real-token"), "invalid_refresh");
});

it("rejects an expired session", async () => {
    const { refreshToken } = await signIn();
    vi.setSystemTime(new Date("2027-01-08T10:00:00Z"));   // 61 days later
    await expectSessionError(rotateSession(refreshToken), "invalid_refresh");
});

it("logout revokes the session, and logging out twice is fine", async () => {
    const { refreshToken } = await signIn();
    await revokeSession(refreshToken);
    await expectSessionError(rotateSession(refreshToken), "invalid_refresh");
    await expect(revokeSession(refreshToken)).resolves.toBeUndefined();
    await expect(revokeSession("unknown")).resolves.toBeUndefined();
});

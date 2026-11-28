import { it, expect, vi } from "vitest";
import request from "supertest";

// Its own file because the limiter's in-memory counter lives as long as the app module;
// Vitest gives every test file a fresh module, so other tests' requests don't count here.
vi.mock("../src/modules/auth/otp", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../src/modules/auth/otp")>()),
    requestOtp: vi.fn(async () => ({ retryAfterSec: 60 })),
}));

import { app } from "../src/app";

it("allows 20 code requests per IP per hour, then answers 429 rate_limited", async () => {
    for (let i = 0; i < 20; i++) {
        // different phones each time: this is the "one machine, many numbers" attack
        const phone = `07123456${String(i).padStart(2, "0")}`;
        expect((await request(app).post("/api/v1/auth/otp/request").send({ phone })).status).toBe(202);
    }
    const res = await request(app).post("/api/v1/auth/otp/request").send({ phone: "0799999999" });
    expect(res.status).toBe(429);
    expect(res.body.error).toBe("rate_limited");
    expect(res.body.retryAfterSec).toBeGreaterThan(3500);
});

import { it, expect, afterEach } from "vitest";
import request from "supertest";
import { app } from "../src/app";

// ADMIN_ORIGIN in tests/setup.ts
const DASHBOARD = "http://localhost:5173";

afterEach(() => { process.env.ADMIN_ORIGIN = DASHBOARD; });

it("answers the dashboard's preflight with the headers a token request needs", async () => {
    const res = await request(app)
        .options("/api/v1/riders/r-1/approval")
        .set("Origin", DASHBOARD)
        .set("Access-Control-Request-Method", "PATCH")
        .set("Access-Control-Request-Headers", "authorization, content-type");
    expect(res.status).toBe(204);
    expect(res.headers["access-control-allow-origin"]).toBe(DASHBOARD);
    expect(res.headers["access-control-allow-methods"]).toMatch(/PATCH/);
    expect(res.headers["access-control-allow-headers"]).toMatch(/Authorization/);
    expect(res.headers["access-control-allow-headers"]).toMatch(/Content-Type/);
});

it("lets the dashboard read the request id", async () => {
    const res = await request(app).get("/health").set("Origin", DASHBOARD);
    expect(res.headers["access-control-expose-headers"]).toMatch(/x-request-id/i);
});

it("gives no CORS headers to any other website", async () => {
    const res = await request(app).get("/health").set("Origin", "https://evil.example");
    expect(res.status).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
});

it("gives no CORS headers when ADMIN_ORIGIN is not set", async () => {
    delete process.env.ADMIN_ORIGIN;
    const res = await request(app).get("/health").set("Origin", DASHBOARD);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
});

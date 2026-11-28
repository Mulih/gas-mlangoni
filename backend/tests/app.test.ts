// it = one test, expect = an assertion
import { it, expect } from "vitest";
// request() wraps the Express app so as to call routes without a running server
import request from "supertest";
import { app } from "../src/app";  // the Express app to test

it("answers health check", async () => {
    const res = await request(app).get("/health");   // send GET /health to the app in memory
    expect(res.status).toBe(200);    // the route should answer OK
    expect(res.body).toEqual({ status: "ok" });   // with exactly this JSON body
})

it("serves the API only under /api/v1", async () => {
    // The old path is gone, so an outdated app gets a clear 404
    expect((await request(app).get("/vendors/v-1/inventory")).status).toBe(404);
    // Health stays at the root for uptime checks
    expect((await request(app).get("/api/v1/health")).status).toBe(404);
});
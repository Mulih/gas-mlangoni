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
import { it, expect, vi, afterEach } from "vitest";
import request from "supertest";
import type { Router } from "express";
import { app } from "../src/app";
import { operations } from "../src/modules/docs/openapiDocument";
import { customersRouter } from "../src/modules/customers/customersRouter";
import { vendorsRouter } from "../src/modules/vendors/vendorsRouter";
import { vendorMeRouter } from "../src/modules/vendors/vendorMeRouter";
import { cylinderPricesRouter } from "../src/modules/cylinderPrices/cylinderPricesRouter";
import { ridersRouter } from "../src/modules/riders/ridersRouter";
import { ordersRouter } from "../src/modules/orders/ordersRouter";
import { paymentsRouter } from "../src/modules/payments/paymentsRouter";
import { authRouter } from "../src/modules/auth/authRouter";
import { payoutsRouter } from "../src/modules/payouts/payoutsRouter";
import { catalogueRouter } from "../src/modules/matching/catalogueRouter";
import { adminRouter } from "../src/modules/admin/adminRouter";

afterEach(() => vi.unstubAllEnvs());

// The same mounts as app.ts. Express 5 doesn't remember mount paths,
// so they're listed here; a new router must be added in both places.
const mounts: [string, Router][] = [
    ["/customers", customersRouter],
    ["/vendors/me", vendorMeRouter],
    ["/vendors", vendorsRouter],
    ["/cylinder-prices", cylinderPricesRouter],
    ["/riders", ridersRouter],
    ["", ordersRouter],
    ["/payments", paymentsRouter],
    ["/auth", authRouter],
    ["/payouts", payoutsRouter],
    ["/catalogue", catalogueRouter],
    ["/admin", adminRouter],
];

// "POST /riders/me" for every route the routers really declare
function declaredRoutes() {
    const found: string[] = [];
    for (const [prefix, router] of mounts) {
        for (const layer of router.stack) {
            const route = layer.route as { path: string; methods: Record<string, boolean> } | undefined;
            if (!route) continue;   // middleware, not a route
            for (const method of Object.keys(route.methods)) {
                // A router's "/" is the mount path itself: /vendors, not /vendors/
                const path = route.path === "/" ? prefix : prefix + route.path;
                found.push(`${method.toUpperCase()} ${path}`);
            }
        }
    }
    return found.sort();
}

it("documents every route, and only routes that exist", () => {
    const documented = operations.map((op) => `${op.method.toUpperCase()} ${op.path}`).sort();
    expect(documented).toEqual(declaredRoutes());
});

it("serves the document with request bodies generated from Zod", async () => {
    const res = await request(app).get("/api/v1/openapi.json");
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe("3.1.0");
    // :riderId style paths become OpenAPI's {riderId}
    expect(res.body.paths).toHaveProperty(["/riders/{riderId}/approval", "patch"]);
    // availabilitySchema, as JSON Schema
    const body = res.body.paths["/riders/me/availability"].patch.requestBody.content["application/json"].schema;
    expect(body).toMatchObject({ type: "object", properties: { available: { type: "boolean" } }, required: ["available"] });
    // A field with a default is optional for the caller
    const otp = res.body.paths["/auth/otp/request"].post.requestBody.content["application/json"].schema;
    expect(otp.required).toEqual(["phone"]);
});

it("serves Swagger UI", async () => {
    const res = await request(app).get("/api/v1/docs");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/html/);
    expect(res.text).toContain("/api/v1/openapi.json");
});

it("doesn't serve the docs in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    // A fresh copy of the app, built with NODE_ENV=production
    vi.resetModules();
    const { app: prodApp } = await import("../src/app");
    expect((await request(prodApp).get("/api/v1/docs")).status).toBe(404);
    expect((await request(prodApp).get("/api/v1/openapi.json")).status).toBe(404);
});

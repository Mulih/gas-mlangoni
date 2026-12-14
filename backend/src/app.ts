import express from "express";                                        // the web framework
// Reports unexpected errors so production bugs aren't invisible
import * as Sentry from "@sentry/node";
import { requestId } from "./middleware/requestId";                   // gives every request an id for logs
import { customersRouter } from "./modules/customers/customersRouter";
import { vendorsRouter } from "./modules/vendors/vendorsRouter";
import { vendorMeRouter } from "./modules/vendors/vendorMeRouter";
import { cylinderPricesRouter } from "./modules/cylinderPrices/cylinderPricesRouter";
import { ridersRouter } from "./modules/riders/ridersRouter";
import { ordersRouter } from "./modules/orders/ordersRouter";
import { paymentsRouter } from "./modules/payments/paymentsRouter";
import { authRouter } from "./modules/auth/authRouter";  // Google sign-in
import { adminCors } from "./middleware/cors";
import { docsRouter } from "./modules/docs/docsRouter";
import { payoutsRouter } from "./modules/payouts/payoutsRouter";
import { catalogueRouter } from "./modules/matching/catalogueRouter";
import { adminRouter } from "./modules/admin/adminRouter";

// Exported so both index.ts (the real server) and tests can use the same app
export const app = express();

// How many proxies (ngrok, the host's load balancer) sit in front of us.
// Express then reads the caller's real IP from X-Forwarded-For,
// which the OTP rate limiter needs. 0 = none (local).
app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS ?? 0));

// First, so even error answers carry the CORS headers the dashboard's browser needs
app.use(adminCors);
app.use(express.json());   // read JSON request bodies
app.use(requestId);        // every route gets an id

// Every API route lives under /api/v1. A breaking change later goes
// to /api/v2, so app builds already on phones keep working.
// /health stays at the root for uptime checks.
const v1 = express.Router();
v1.use("/customers", customersRouter);
// Before /vendors, whose /:vendorId routes would otherwise read "me" as an id
v1.use("/vendors/me", vendorMeRouter);
v1.use("/vendors", vendorsRouter);
v1.use("/cylinder-prices", cylinderPricesRouter);
v1.use("/riders", ridersRouter);
v1.use(ordersRouter);
v1.use("/payments", paymentsRouter);
v1.use("/auth", authRouter);  // POST /auth/google
v1.use("/payouts", payoutsRouter);
v1.use("/catalogue", catalogueRouter);
v1.use("/admin", adminRouter);   // dashboard summary and the Sentry panel
// Swagger UI and openapi.json in development only; production
// doesn't advertise its routes, admin ones included
if (process.env.NODE_ENV !== "production") v1.use(docsRouter);
app.use("/api/v1", v1);

// Simple liveness check; the test above calls this
app.get("/health", (req, res) => {
    res.json({ status: "ok" });
});

// Prisma's database errors carry a string code like "P2002".
// Returns it, or undefined for any other kind of error.
function prismaErrorCode(err: unknown): string | undefined {
    if (err && typeof err === "object" && "code" in err) {
        const code = (err as { code: unknown }).code;
        if (typeof code === "string" && code.startsWith("P")) return code;
    }
    return undefined;
}

// Error handler: Express calls this when a route throws.
// The client gets a short code and the request id; the details
// stay in the server log and Sentry, never in the response.
app.use(
    (err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
        // This request's id, so a log line can be matched to the response
        const rid = req.requestId;
        const code = prismaErrorCode(err);

        // Unique constraint hit: the row already exists (e.g. a double tap)
        if (code === "P2002") {
            console.error(`[${rid}] Prisma P2002:`, err);
            return res.status(409).json({ error: "conflict", requestId: rid });
        }

        // The row to update or delete no longer exists
        if (code === "P2025") {
            console.error(`[${rid}] Prisma P2025:`, err);
            return res.status(404).json({ error: "not_found", requestId: rid });
        }

        // Anything else, other database errors included, is a bug
        console.error(`[${rid}] Unexpected error:`, err);
        Sentry.captureException(err);
        res.status(500).json({ error: "Internal server error", requestId: rid });
    },
);
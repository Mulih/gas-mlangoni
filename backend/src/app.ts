import express from "express";                                        // the web framework
import { requestId } from "./middleware/requestId";                   // gives every request an id for logs
import { customersRouter } from "./modules/customers/customersRouter";
import { vendorsRouter } from "./modules/vendors/vendorsRouter";
import { cylinderPricesRouter } from "./modules/cylinderPrices/cylinderPricesRouter";
import { ridersRouter } from "./modules/riders/ridersRouter";
import { ordersRouter } from "./modules/orders/ordersRouter";
import { paymentsRouter } from "./modules/payments/paymentsRouter";
import { authRouter } from "./modules/auth/authRouter";  // Google sign-in

// Exported so both index.ts (the real server) and tests can use the same app
export const app = express();

// How many proxies (ngrok, the host's load balancer) sit in front of us.
// Express then reads the caller's real IP from X-Forwarded-For,
// which the OTP rate limiter needs. 0 = none (local).
app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS ?? 0));

app.use(express.json());   // read JSON request bodies
app.use(requestId);        // every route gets an id

app.use("/customers", customersRouter);
app.use("/vendors", vendorsRouter);
app.use("/cylinder-prices", cylinderPricesRouter);
app.use("/riders", ridersRouter);
app.use(ordersRouter);
app.use("/payments", paymentsRouter);
app.use("/auth", authRouter);  // POST /auth/google

// Simple liveness check; the test above calls this
app.get("/health", (req, res) => {
    res.json({ status: "ok" });
});

// Error handler: Express calls this when a route throws. Unchanged from index.ts.
app.use(
    (err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
        const rid = req.requestId;   // this request's id, so the log line can be matched to the response
        // Prisma database errors carry a string "code" that starts with "P"
        if (
            err &&
            typeof err === "object" &&
            "code" in err &&
            typeof (err as { code: unknown }).code === "string" &&
            (err as { code: string }).code.startsWith("P")
        ) {
            const prismaErr = err as { code: string; meta?: unknown };
            console.error(`[${rid}] Prisma error:`, prismaErr.code, prismaErr.meta);   // full detail in the server log
            return res.status(400).json({ error: prismaErr.code, meta: prismaErr.meta });
        }
        console.error(`[${rid}] Unexpected error:`, err);                              // anything else is a bug
        res.status(500).json({ error: "Internal server error", requestId: rid });
    },
);
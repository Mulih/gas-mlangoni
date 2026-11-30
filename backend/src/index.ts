import "./instrument";        // Sentry must load first, before anything else, so it can watch the app
import { app } from "./app";  // the app we just moved into app.ts
import { commissionPercent } from "./modules/payouts/payoutSplit";

// Fail at startup, not on the first sign-in: without these the server can't sign tokens or hash codes.
for (const name of ["JWT_SECRET", "OTP_SECRET"]) {
    if (!process.env[name]) throw new Error(`${name} is not set`);
}

// Same for the payout split: without the rates, every completed delivery would fail
commissionPercent("VENDOR_COMMISSION_PERCENT");
commissionPercent("RIDER_COMMISSION_PERCENT");

// Fake payments would hand out gas for free: refuse to even start
if (
    process.env.NODE_ENV === "production" &&
    process.env.PAYMENTS_PROVIDER === "fake"
) {
    throw new Error("PAYMENTS_PROVIDER=fake is not allowed in production");
}

const port = 3000;            // the port the server listens on

// Only the real server listens on a port; tests never import this file
app.listen(port, () => {
    console.log(`Server listening on port ${port}`);
});
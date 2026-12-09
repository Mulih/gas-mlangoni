import "./instrument";        // Sentry must load first, before anything else, so it can watch the app
import { app } from "./app";  // the app we just moved into app.ts
import { commissionPercent } from "./modules/payouts/payoutSplit";
import { startOfferSweep } from "./modules/orders/riderOffers";
import { attachRealtime } from "./modules/realtime/realtime";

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

// The host (Railway) tells us which port to use; 3000 on a laptop
const port = Number(process.env.PORT ?? 3000);

// Only the real server listens on a port; tests never import this file
const server = app.listen(port, () => {
    console.log(`Server listening on port ${port}`);
});

// Live updates for the apps, on the same port: ws://<host>/api/v1/live
const wss = attachRealtime(server);

// Expires rider offers nobody answered and asks the next rider
const sweep = startOfferSweep();

// A deploy or restart sends SIGTERM. Stop taking new work and let requests
// in progress finish, so a payment callback isn't cut off halfway. The apps
// reconnect their live connection to the new server by themselves.
process.on("SIGTERM", () => {
    console.log("SIGTERM: shutting down");
    clearInterval(sweep);
    for (const client of wss.clients) client.close(1001);   // 1001 = going away
    wss.close();
    server.close(() => process.exit(0));
    // Don't wait forever on a request that never ends
    setTimeout(() => process.exit(0), 10_000).unref();
});
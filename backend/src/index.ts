import "./instrument";        // Sentry must load first, before anything else, so it can watch the app
import { app } from "./app";  // the app we just moved into app.ts

// Fail at startup, not on the first sign-in: without these the server can't sign tokens or hash codes.
for (const name of ["JWT_SECRET", "OTP_SECRET"]) {
    if (!process.env[name]) throw new Error(`${name} is not set`);
}

const port = 3000;            // the port the server listens on

// Only the real server listens on a port; tests never import this file
app.listen(port, () => {
    console.log(`Server listening on port ${port}`);
});
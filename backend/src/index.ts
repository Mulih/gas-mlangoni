import "./instrument";        // Sentry must load first, before anything else, so it can watch the app
import { app } from "./app";  // the app we just moved into app.ts

const port = 3000;            // the port the server listens on

// Only the real server listens on a port; tests never import this file
app.listen(port, () => {
    console.log(`Server listening on port ${port}`);
});
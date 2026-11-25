import type { Request, Response, NextFunction } from "express";

// Browsers refuse to let a page on one address (the admin dashboard)
// read answers from another (this API) unless the API says so with these headers.
export function adminCors(req: Request, res: Response, next: NextFunction) {
    // Read on every request, not at import, so tests can change it
    const allowed = process.env.ADMIN_ORIGIN;
    // Set by browsers on cross-address requests; absent from the apps and curl
    const origin = req.headers.origin;

    // The answer depends on who asked, so caches must keep one copy per origin
    res.vary("Origin");

    if (allowed && origin === allowed) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE");
        // Request headers the dashboard may send: its token, JSON bodies, its request id
        res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, x-request-id");
        // Lets the dashboard read our request id, to show it when something fails
        res.setHeader("Access-Control-Expose-Headers", "x-request-id");
        // The browser may remember this answer for 10 minutes
        res.setHeader("Access-Control-Max-Age", "600");
    }

    // Before a request with a token or JSON, the browser first asks
    // permission with OPTIONS (the preflight). It only needs the
    // headers above, never a route.
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
}

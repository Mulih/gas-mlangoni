import { Router } from "express";
import { buildOpenApiDocument } from "./openapiDocument";

export const docsRouter = Router();

// Built once: the document only changes when the code does
const document = buildOpenApiDocument();

// GET /api/v1/openapi.json: the machine-readable contract
docsRouter.get("/openapi.json", (_req, res) => {
    res.json(document);
});

// Swagger UI from a CDN, pinned to an exact version, so the backend
// needs no extra package. It reads the document above, and its
// "Try it out" calls go to this same server.
const SWAGGER_UI = "https://unpkg.com/swagger-ui-dist@5.17.14";
const page = `<!doctype html>
<html>
<head>
    <meta charset="utf-8">
    <title>Gas Mlangoni API</title>
    <link rel="stylesheet" href="${SWAGGER_UI}/swagger-ui.css">
</head>
<body>
    <div id="swagger-ui"></div>
    <script src="${SWAGGER_UI}/swagger-ui-bundle.js"></script>
    <script>
        SwaggerUIBundle({ url: "/api/v1/openapi.json", dom_id: "#swagger-ui" });
    </script>
</body>
</html>`;

// GET /api/v1/docs: browse and try every route
docsRouter.get("/docs", (_req, res) => {
    res.type("html").send(page);
});

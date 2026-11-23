import "dotenv/config";
import * as Sentry from "@sentry/node";

// match kenyan mobile numbers
const PHONE = /(?:\+?254|0)[17]\d{8}/g;
// match the SMS sign-in code in "...code is 123456..." (the dev console sender logs the whole SMS)
const OTP_CODE = /(code is )\d{6}/gi;
// replace phone numbers and sign-in codes in a string with harmless placeholders
const redact = (text: string) => text.replace(PHONE, "[phone]").replace(OTP_CODE, "$1[code]");

// True only when the server runs with NODE_ENV=production
const isProduction = process.env.NODE_ENV === "production";

// Returns the extra integrations to give Sentry: the profiler if it can load otherwise nothing
function loadProfiler() {
    try {
        // The profiler is a native add-on. We use require inside try/catch so that if it
        // can't load (wrong platform, blocked install script), the API still starts and only profiling is lost.
        const { nodeProfilingIntegration } = require("@sentry/profiling-node");
        return [nodeProfilingIntegration()]; // list with one item: the profiler
    } catch (err) {
        console.warn("Sentry profiling disabled, could not load @sentry/profiling-node", err); // output to terminal
        return []; // no profiler, but the server still starts
    }
}

// Without a DSN, Sentry silently does nothing. Fine on a laptop, but in production it means flying blind.
if (isProduction && !process.env.SENTRY_DSN) {
    console.warn("SENTRY_DSN is not set: errors will NOT be reported to Sentry");
}

Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV ?? "development", // filter alerts so laptop errors ndont page
    release: process.env.SENTRY_RELEASE,  // e.g. the git commit sha, set by the deploy; ties errors to the version that caused them
    integrations: loadProfiler(),       // adds the profiler to Sentry's defaults when it loads

    // switch off every category that could hold personal or payment data
    dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: false,
        httpBodies: [],
        urlQueryParams: false,
        databaseQueryData: false,
        stackFrameVariables: false,
    },

    // profiles are attached to traces, so this setting also controls how much gets profiled.
    // Development: keeping every trace, so first test request shows up immediately
    // Production: sample 1 in 10 traces, so only a small fraction of requests get profiled
    // /health is hit by uptime checks every few seconds; tracing it would burn the trace quota on nothing.
    tracesSampler: ({ name }) => {
        if (name.includes("/health")) return 0;
        return isProduction ? 0.1 : 1.0;
    },

    profileSessionSampleRate: 1.0,

    // profiler runs only while a sampled request is in progress.
    profileLifecycle: "trace",

    // Breadcrumbs are the trail of console lines, HTTP calls and queries Sentry attaches to the next error.
    // Console lines can hold phone numbers and (from the dev SMS sender) live sign-in codes, so scrub them.
    beforeBreadcrumb(breadcrumb) {
        if (breadcrumb.message) breadcrumb.message = redact(breadcrumb.message);
        // console breadcrumbs also keep each logged argument in data.arguments
        const args = breadcrumb.data?.arguments;
        if (Array.isArray(args)) {
            breadcrumb.data!.arguments = args.map((a) => (typeof a === "string" ? redact(a) : a));
        }
        return breadcrumb;
    },

    // Runs on every error event just before its sent,
    beforeSend(event) {
        if (event.request) {
            delete event.request.data;
            delete event.request.cookies;
            if (event.request.headers) {
                delete event.request.headers["authorization"];
                delete event.request.headers["cookie"];
            }
        }
        if (event.message) event.message = redact(event.message);

        event.exception?.values?.forEach((v) => { if (v.value) v.value = redact(v.value); });
        return event;
    },
});
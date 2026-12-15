import { z } from "zod";
import * as Sentry from "@sentry/node";

// The dashboard's "app health" panel: unresolved Sentry issues across every
// project (API, customer, rider, vendor, admin), read with Sentry's API.
// The token never leaves the server; the dashboard only gets the summary.
// API: GET /api/0/organizations/{org}/issues/ (needs the event:read scope)

const PERIOD = "14d";          // how far back to look
const FETCH_LIMIT = 100;       // Sentry's maximum per request
const TOP = 10;                // issues shown on the panel
const TIMEOUT_MS = 5_000;      // never leave the admin's request hanging on Sentry
const FRESH_MS = 60_000;       // reuse an answer for a minute: one Sentry call, however many admins refresh
const STALE_MS = 10 * 60_000;  // if Sentry is down, an answer up to 10 minutes old beats none

export class SentryNotConfiguredError extends Error {}
export class SentryUnavailableError extends Error {}

// Only the fields we use. Checking Sentry's reply against this means a change
// on their side shows up as a clear error, not as undefined on the dashboard.
const sentryIssueSchema = z.object({
    id: z.string(),
    shortId: z.string(),
    title: z.string(),
    level: z.string(),
    count: z.coerce.number(),    // Sentry sends the event count as text, e.g. "150"
    userCount: z.number(),
    lastSeen: z.string(),
    permalink: z.url(),
    project: z.object({ slug: z.string(), name: z.string() }),
});
const sentryIssuesSchema = z.array(sentryIssueSchema);

export interface SentrySummary {
    period: string;
    // Unresolved issues per project, most first. Only projects with issues appear.
    projects: { slug: string; name: string; unresolved: number }[];
    // The most frequent issues, each with a link that opens it in Sentry
    top: { id: string; shortId: string; title: string; project: string; level: string; events: number; users: number; lastSeen: string; link: string }[];
    // true when Sentry had more issues than one request returns, so the counts are a floor ("100+")
    truncated: boolean;
    fetchedAt: string;
    // true when Sentry couldn't be reached and this is an older answer
    stale: boolean;
}

let cached: { at: number; value: SentrySummary } | undefined;
// A Sentry call already on its way. Two admins loading the page at once
// share it instead of making two calls.
let inFlight: Promise<SentrySummary> | undefined;

// For tests: forget the cached answer
export function resetSentryCache(): void {
    cached = undefined;
    inFlight = undefined;
}

export async function getSentrySummary(now: number = Date.now()): Promise<SentrySummary> {
    if (cached && now - cached.at < FRESH_MS) return cached.value;

    try {
        inFlight ??= fetchSummary(now);   // start a call only if none is running
        const value = await inFlight;
        cached = { at: now, value };
        return value;
    } catch (err) {
        // Sentry is down or slow: show the last answer, marked stale, if it isn't too old
        if (err instanceof SentryUnavailableError && cached && now - cached.at < STALE_MS) {
            return { ...cached.value, stale: true };
        }
        throw err;
    } finally {
        inFlight = undefined;
    }
}

async function fetchSummary(now: number): Promise<SentrySummary> {
    // Read when called, not at startup, so tests and a config change take effect
    const token = process.env.SENTRY_API_TOKEN;
    const org = process.env.SENTRY_ORG;
    const host = process.env.SENTRY_API_HOST ?? "https://sentry.io";   // EU accounts: https://de.sentry.io
    if (!token || !org) throw new SentryNotConfiguredError("SENTRY_API_TOKEN and SENTRY_ORG must be set");

    const url = new URL(`/api/0/organizations/${encodeURIComponent(org)}/issues/`, host);
    url.searchParams.set("project", "-1");             // every project the token can see
    url.searchParams.set("query", "is:unresolved");
    url.searchParams.set("statsPeriod", PERIOD);
    url.searchParams.set("sort", "freq");              // most events first
    url.searchParams.set("limit", String(FETCH_LIMIT));
    url.searchParams.append("collapse", "stats");      // drop the hourly charts we don't show
    url.searchParams.append("collapse", "lifetime");

    let res: Response;
    try {
        res = await fetch(url, {
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
    } catch (err) {
        // Network failure or the time limit ran out
        throw new SentryUnavailableError(`Sentry unreachable: ${String(err)}`);
    }
    // 401/403 here means a wrong or expired token; the message says which, the token itself is never logged
    if (!res.ok) throw new SentryUnavailableError(`Sentry API HTTP ${res.status}`);

    const parsed = sentryIssuesSchema.safeParse(await res.json());
    if (!parsed.success) {
        // Sentry changed its reply: a bug for us to fix, so report it
        Sentry.captureException(parsed.error);
        throw new SentryUnavailableError("Sentry API reply had an unexpected shape");
    }
    return summarise(parsed.data, now);
}

function summarise(issues: z.infer<typeof sentryIssuesSchema>, now: number): SentrySummary {
    // Count issues per project
    const perProject = new Map<string, { slug: string; name: string; unresolved: number }>();
    for (const issue of issues) {
        const entry = perProject.get(issue.project.slug) ?? { ...issue.project, unresolved: 0 };
        entry.unresolved += 1;
        perProject.set(issue.project.slug, entry);
    }

    return {
        period: PERIOD,
        projects: [...perProject.values()].sort((a, b) => b.unresolved - a.unresolved),
        // Already sorted by Sentry (sort=freq), so the first TOP are the most frequent
        top: issues.slice(0, TOP).map((issue) => ({
            id: issue.id,
            shortId: issue.shortId,
            title: issue.title,
            project: issue.project.slug,
            level: issue.level,
            events: issue.count,
            users: issue.userCount,
            lastSeen: issue.lastSeen,
            link: issue.permalink,
        })),
        truncated: issues.length === FETCH_LIMIT,
        fetchedAt: new Date(now).toISOString(),
        stale: false,
    };
}

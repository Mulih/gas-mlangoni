import { View, Text, ScrollView, RefreshControl, Pressable, StyleSheet, Linking } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useApi, type ApiState } from "../hooks/useApi";
import { useIsWide } from "../hooks/useIsWide";
import { ApiError } from "../api/client";
import { errorMessage } from "../api/errors";
import type { AdminSummary, SentryIssue, SentrySummary } from "../api/types";
import type { TabScreenProps } from "../navigation/types";
import { Screen } from "../components/Screen";
import { Card } from "../components/Card";
import { StatusPill } from "../components/StatusPill";
import { ErrorState, InlineError, LoadingState } from "../components/StateViews";
import { formatAgo, formatDateTime, formatKsh } from "../utils/format";
import type { Tone } from "../utils/orderStatus";
import { colors } from "../theme/colors";
import { radius } from "../theme/radius";
import { spacing } from "../theme/spacing";
import { fonts, type } from "../theme/typography";

type IconName = keyof typeof Ionicons.glyphMap;

// One "Needs you" tile: its count, words, and where tapping it goes
interface NeedTile {
    key: keyof AdminSummary["needsYou"];
    label: string;
    icon: IconName;
    open: () => void;
}

export function OverviewScreen({ navigation }: TabScreenProps<"Overview">) {
    const wide = useIsWide();
    // Two independent loads: Sentry being down must never hide the business figures
    const summary = useApi<AdminSummary>("/admin/summary");
    const sentry = useApi<SentrySummary>("/admin/sentry/issues");

    const refreshing = summary.refreshing || sentry.refreshing;
    const refresh = () => {
        void summary.reload();
        void sentry.reload();
    };

    // Each tile opens the tab that clears it, already filtered to the right list
    const tiles: NeedTile[] = [
        { key: "ordersStuck", label: "Stuck orders", icon: "alert-circle-outline", open: () => navigation.navigate("Orders", { filter: "needsAction" }) },
        { key: "permitsToVerify", label: "Permits to verify", icon: "storefront-outline", open: () => navigation.navigate("Approvals", { section: "vendors" }) },
        { key: "ridersToApprove", label: "Riders to approve", icon: "bicycle-outline", open: () => navigation.navigate("Approvals", { section: "riders" }) },
        { key: "payoutsToPay", label: "Payouts to pay", icon: "wallet-outline", open: () => navigation.navigate("Payouts") },
    ];

    return (
        <Screen title="Overview" subtitle="Today at a glance" onRefresh={refresh} refreshing={refreshing}>
            <ScrollView
                contentContainerStyle={styles.scroll}
                // Pull to refresh on Android; on the web Screen shows a Refresh button instead
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[colors.primaryDark]} />}
            >
                {summary.loading ? (
                    <LoadingState label="Loading today's figures" />
                ) : !summary.data ? (
                    <ErrorState message={errorMessage(summary.error)} onRetry={() => void summary.reload()} />
                ) : (
                    <>
                        {summary.error ? <InlineError message={`Couldn't refresh. ${errorMessage(summary.error)}`} /> : null}

                        {/* Today's money and what's moving */}
                        <View style={[styles.grid, wide && styles.gridWide]}>
                            <Stat
                                label="Paid orders today"
                                value={String(summary.data.today.paidOrders)}
                                detail={`Since ${formatDateTime(summary.data.today.since)}`}
                            />
                            <Stat label="Gross value today" value={formatKsh(summary.data.today.grossValue)} detail="Paid orders today, refunded and cancelled left out" />
                            <Stat label="Active orders" value={String(summary.data.activeOrders)} detail="Paid and moving now" />
                        </View>

                        <Text style={styles.section} accessibilityRole="header">
                            Needs you
                        </Text>
                        <View style={[styles.grid, wide && styles.gridWide]}>
                            {tiles.map((tile) => (
                                <NeedsYouTile key={tile.key} tile={tile} count={summary.data!.needsYou[tile.key]} />
                            ))}
                        </View>
                    </>
                )}

                <Text style={styles.section} accessibilityRole="header">
                    App health
                </Text>
                <SentryPanel state={sentry} />
            </ScrollView>
        </Screen>
    );
}

// A big number with a label, e.g. "KSh 12,500 / Gross value today"
function Stat({ label, value, detail }: { label: string; value: string; detail: string }) {
    return (
        <Card style={styles.stat} accessible accessibilityLabel={`${label}: ${value}. ${detail}`}>
            <Text style={styles.statLabel}>{label}</Text>
            <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
                {value}
            </Text>
            <Text style={styles.statDetail}>{detail}</Text>
        </Card>
    );
}

// A tappable count. Red when something is waiting, green "All clear" when zero.
function NeedsYouTile({ tile, count }: { tile: NeedTile; count: number }) {
    const waiting = count > 0;
    return (
        <Pressable
            onPress={tile.open}
            accessibilityRole="button"
            accessibilityLabel={`${tile.label}: ${count}`}
            accessibilityHint="Opens the list"
            style={({ pressed }) => [styles.tile, waiting && styles.tileWaiting, pressed && styles.tilePressed]}
        >
            <View style={[styles.tileIcon, waiting && styles.tileIconWaiting]}>
                <Ionicons name={tile.icon} size={22} color={waiting ? colors.primaryDark : colors.success} />
            </View>
            <View style={styles.tileText}>
                <Text style={[styles.tileCount, waiting && styles.tileCountWaiting]}>{count}</Text>
                <Text style={styles.tileLabel}>{tile.label}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>
    );
}

// Sentry level -> pill tone
function levelTone(level: string): Tone {
    if (level === "fatal" || level === "error") return "danger";
    if (level === "warning") return "warning";
    return "neutral";
}

// Unresolved errors across every app. Sentry being unconfigured or down is
// normal (it's a third party), so it gets a calm card, never a broken page.
function SentryPanel({ state }: { state: ApiState<SentrySummary> }) {
    if (state.loading) return <LoadingState label="Loading app health" />;

    if (!state.data) {
        const code = state.error instanceof ApiError ? state.error.code : null;
        const message =
            code === "sentry_not_configured"
                ? "Error tracking isn't connected on this server yet (SENTRY_API_TOKEN and SENTRY_ORG)."
                : code === "sentry_unavailable"
                  ? "Sentry isn't answering right now. The rest of the dashboard is unaffected."
                  : errorMessage(state.error);
        return (
            <Card style={styles.calm}>
                <Ionicons name="pulse-outline" size={22} color={colors.textMuted} />
                <View style={styles.calmText}>
                    <Text style={styles.calmTitle}>App health unavailable</Text>
                    <Text style={styles.calmBody}>{message}</Text>
                </View>
            </Card>
        );
    }

    const data = state.data;
    const total = data.projects.reduce((sum, p) => sum + p.unresolved, 0);
    return (
        <Card style={styles.sentry}>
            <Text style={styles.sentryHeading}>
                {total === 0
                    ? `No unresolved errors in the last ${data.period}`
                    : `${total}${data.truncated ? "+" : ""} unresolved issues in the last ${data.period}`}
            </Text>

            {data.stale ? (
                <Note tone="warning" text={`Sentry isn't answering; showing figures from ${formatAgo(data.fetchedAt)}.`} />
            ) : null}
            {data.truncated ? <Note tone="neutral" text="Sentry has more issues than one page holds, so counts are a minimum." /> : null}

            {data.projects.length > 0 ? (
                <View style={styles.projects}>
                    {data.projects.map((p) => (
                        <View key={p.slug} style={styles.project} accessible accessibilityLabel={`${p.name}: ${p.unresolved} unresolved`}>
                            <Text style={styles.projectCount}>{p.unresolved}</Text>
                            <Text style={styles.projectName} numberOfLines={1}>
                                {p.name}
                            </Text>
                        </View>
                    ))}
                </View>
            ) : null}

            {data.top.length > 0 ? (
                <View>
                    <Text style={styles.topHeading}>Most frequent</Text>
                    {data.top.map((issue) => (
                        <IssueRow key={issue.id} issue={issue} />
                    ))}
                </View>
            ) : null}
            <Text style={styles.fetched}>Checked {formatAgo(data.fetchedAt)}</Text>
        </Card>
    );
}

function IssueRow({ issue }: { issue: SentryIssue }) {
    // Opens Sentry in the browser (web: a new tab; Android: the browser app)
    const open = () => {
        Linking.openURL(issue.link).catch(() => {
            // No browser available: nothing useful to do; the short id is on screen to search for
        });
    };
    return (
        <Pressable
            onPress={open}
            accessibilityRole="link"
            accessibilityLabel={`${issue.level} in ${issue.project}: ${issue.title}. ${issue.events} events, ${issue.users} users, last seen ${formatAgo(issue.lastSeen)}`}
            accessibilityHint="Opens the issue in Sentry"
            style={({ pressed }) => [styles.issue, pressed && styles.issuePressed]}
        >
            <View style={styles.issueTop}>
                <StatusPill label={issue.level} tone={levelTone(issue.level)} />
                <Text style={styles.issueMeta} numberOfLines={1}>
                    {issue.shortId} · {issue.project}
                </Text>
            </View>
            <Text style={styles.issueTitle} numberOfLines={2}>
                {issue.title}
            </Text>
            <Text style={styles.issueMeta}>
                {issue.events} events · {issue.users} users · last seen {formatAgo(issue.lastSeen)}
            </Text>
        </Pressable>
    );
}

function Note({ text, tone }: { text: string; tone: "warning" | "neutral" }) {
    return (
        <View style={[styles.note, tone === "warning" ? styles.noteWarning : styles.noteNeutral]}>
            <Text style={[styles.noteText, tone === "warning" && styles.noteTextWarning]}>{text}</Text>
        </View>
    );
}

const styles = StyleSheet.create({
    scroll: { paddingHorizontal: spacing[5], paddingBottom: spacing[10], gap: spacing[3] },
    // Phones: one column. Wide: cards side by side, wrapping.
    grid: { gap: spacing[3] },
    gridWide: { flexDirection: "row", flexWrap: "wrap" },
    section: { ...type.heading, color: colors.textPrimary, marginTop: spacing[4] },

    stat: { flexGrow: 1, flexBasis: 240, gap: spacing[1] },
    statLabel: { ...type.label, color: colors.textSecondary },
    statValue: { fontFamily: fonts.extraBold, fontSize: 30, lineHeight: 36, color: colors.textPrimary },
    statDetail: { ...type.caption, color: colors.textMuted },

    tile: {
        flexGrow: 1,
        flexBasis: 240,
        flexDirection: "row",
        alignItems: "center",
        gap: spacing[3],
        minHeight: 72,
        padding: spacing[4],
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: colors.borderLight,
        backgroundColor: colors.white,
    },
    tileWaiting: { borderColor: colors.primaryLight },
    tilePressed: { backgroundColor: colors.whiteSoft },
    tileIcon: { width: 44, height: 44, borderRadius: radius.md, alignItems: "center", justifyContent: "center", backgroundColor: colors.successTint },
    tileIconWaiting: { backgroundColor: colors.primaryTint },
    tileText: { flex: 1 },
    tileCount: { fontFamily: fonts.extraBold, fontSize: 24, lineHeight: 28, color: colors.textPrimary },
    tileCountWaiting: { color: colors.primaryDark },
    tileLabel: { ...type.label, color: colors.textSecondary },

    calm: { flexDirection: "row", gap: spacing[3], alignItems: "flex-start" },
    calmText: { flex: 1, gap: 2 },
    calmTitle: { ...type.label, color: colors.textPrimary },
    calmBody: { ...type.body, color: colors.textSecondary },

    sentry: { gap: spacing[3] },
    sentryHeading: { ...type.label, fontSize: 16, color: colors.textPrimary },
    projects: { flexDirection: "row", flexWrap: "wrap", gap: spacing[2] },
    project: {
        flexDirection: "row",
        alignItems: "center",
        gap: spacing[2],
        paddingHorizontal: spacing[3],
        paddingVertical: spacing[2],
        borderRadius: radius.sm,
        backgroundColor: colors.whiteSoft,
    },
    projectCount: { fontFamily: fonts.extraBold, fontSize: 15, color: colors.textPrimary },
    projectName: { ...type.body, color: colors.textSecondary, maxWidth: 180 },
    topHeading: { ...type.caption, color: colors.textMuted, textTransform: "uppercase", letterSpacing: 0.6, marginBottom: spacing[1] },
    issue: { paddingVertical: spacing[3], borderTopWidth: 1, borderTopColor: colors.borderLight, gap: spacing[1] },
    issuePressed: { backgroundColor: colors.whiteSoft },
    issueTop: { flexDirection: "row", alignItems: "center", gap: spacing[2] },
    issueTitle: { ...type.label, color: colors.textPrimary },
    issueMeta: { ...type.caption, color: colors.textSecondary, flexShrink: 1 },
    fetched: { ...type.caption, color: colors.textMuted },

    note: { padding: spacing[3], borderRadius: radius.sm },
    noteWarning: { backgroundColor: colors.warningTint },
    noteNeutral: { backgroundColor: colors.whiteSoft },
    noteText: { ...type.body, color: colors.textSecondary },
    noteTextWarning: { color: colors.warning },
});

import { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Card } from "../components/Card";
import { ApiError } from "../api/client";
import { getAudits, type Audit } from "../api/audits";
import { formatKg } from "../utils/audit";
import { formatOrderDate } from "../utils/orders";
import { colors } from "../theme/colors";
import { dark } from "../theme/dark";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { fonts, type } from "../theme/typography";

type IconName = keyof typeof Ionicons.glyphMap;   // typo-proof icon names

// The three "how it works" steps. Lives outside the component so it isn't rebuilt on every render.
const STEPS: { icon: IconName; title: string; text: string }[] = [
    { icon: "scale-outline", title: "Certified scale", text: "Your rider brings a calibrated scale to your door." },
    { icon: "eye-outline", title: "Weighed in front of you", text: "You watch the cylinder being weighed before you accept it." },
    { icon: "shield-checkmark-outline", title: "Paid only if it matches", text: "If the weight is short, your payment is held and reviewed." },
];

// Solid green or red with white text: a tinted red would read as a pink tile.
function VerdictPill({ verdict }: { verdict: "PASS" | "FAIL" }) {
    const passed = verdict === "PASS";
    return (
        <View style={[styles.pill, { backgroundColor: passed ? colors.success : colors.error }]}>
            <Text style={styles.pillText}>{passed ? "Pass" : "Fail"}</Text>
        </View>
    );
}

// One weighing: what was ordered, what the scale showed, and the server's verdict when it has one.
function AuditCard({ audit }: { audit: Audit }) {
    return (
        <Card style={styles.auditCard}>
            <View style={styles.auditTop}>
                <View style={styles.auditHeading}>
                    <Text style={styles.auditTitle} numberOfLines={1}>{audit.size} · {audit.brand}</Text>
                    <Text style={styles.auditDate}>{formatOrderDate(audit.recordedAt)}</Text>
                </View>
                {/* No pill at all without a verdict: no grey "Pending" that looks like a result */}
                {audit.verdict ? <VerdictPill verdict={audit.verdict} /> : null}
            </View>

            <View style={styles.numberRow}>
                <Text style={styles.numberLabel}>Scale reading</Text>
                <Text style={styles.numberValue}>{formatKg(audit.measuredKg)}</Text>
            </View>
            {audit.expectedKg !== null ? (
                <View style={styles.numberRow}>
                    <Text style={styles.numberLabel}>Gas paid for</Text>
                    <Text style={styles.numberValue}>{formatKg(audit.expectedKg)}</Text>
                </View>
            ) : null}
            {/* Said plainly, so nobody compares the two numbers above and thinks they were overcharged */}
            <Text style={styles.auditNote}>The scale reading includes the cylinder itself.</Text>
        </Card>
    );
}

export function WeightAuditScreen() {
    const [audits, setAudits] = useState<Audit[]>([]);     // the customer's weighings, newest first
    const [loading, setLoading] = useState(true);          // first load or a retry in progress
    const [error, setError] = useState<string | null>(null);

    // Loads the list; also what Retry calls
    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            setAudits(await getAudits());
        } catch (err) {
            setError(err instanceof ApiError ? err.message : "Couldn't load your audits. Check your connection.");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { void load(); }, [load]);

    // Only one of these shows: spinner, error, empty, or the list.
    // The error wins over "empty" because an empty list after a failure would be untrue.
    function renderHistory() {
        if (loading) return <ActivityIndicator color={colors.primary} style={styles.spinner} />;
        if (error) {
            return (
                <Card style={styles.message}>
                    <Ionicons name="alert-circle" size={28} color={colors.error} />
                    <Text style={styles.messageText}>{error}</Text>
                    <Pressable onPress={load} hitSlop={8} accessibilityRole="button">
                        <Text style={styles.retry}>Try again</Text>
                    </Pressable>
                </Card>
            );
        }
        if (audits.length === 0) {
            return (
                <Card style={styles.message}>
                    <Ionicons name="scale-outline" size={28} color={colors.textMuted} />
                    <Text style={styles.messageText}>Your first audit appears here after your first delivery.</Text>
                </Card>
            );
        }
        return audits.map((audit) => <AuditCard key={audit.orderId} audit={audit} />);
    }

    return (
        // The stack header already provides the title and the top inset, so a plain ScrollView is enough here.
        <ScrollView style={styles.screen} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            {/* Intro: black card, same family as the hero on Home and Profile. */}
            <View style={styles.intro}>
                <View style={styles.introIcon}>
                    <Ionicons name="scale" size={28} color={colors.white} />
                </View>
                <Text style={styles.introTitle}>Every cylinder, weighed at your door.</Text>
                <Text style={styles.introText}>No guessing. You pay for the gas you actually get.</Text>
            </View>

            {/* How it works: plain line icons on a white group, like Profile's rows. */}
            <Text style={styles.sectionTitle} accessibilityRole="header">How it works</Text>
            <View style={styles.group}>
                {STEPS.map((step, index) => (
                    <View key={step.title} style={styles.step}>
                        <Ionicons name={step.icon} size={22} color={colors.textPrimary} />
                        {/* Hairline under the text only, not after the last step */}
                        <View style={[styles.stepBody, index < STEPS.length - 1 && styles.stepDivider]}>
                            <Text style={styles.stepTitle}>{step.title}</Text>
                            <Text style={styles.stepText}>{step.text}</Text>
                        </View>
                    </View>
                ))}
            </View>

            <Text style={styles.sectionTitle} accessibilityRole="header">Your audits</Text>
            {renderHistory()}
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.white },
    content: { padding: spacing[5], paddingBottom: spacing[10] },

    intro: { backgroundColor: colors.blackDeep, borderRadius: radius.lg, padding: spacing[6], marginBottom: spacing[6] },
    introIcon: { width: 56, height: 56, borderRadius: radius.pill, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", marginBottom: spacing[4] },
    // The Home hero headline style
    introTitle: { fontFamily: fonts.extraBold, fontSize: 24, lineHeight: 28, letterSpacing: -0.6, color: colors.white },
    introText: { ...type.body, color: dark.textDim, marginTop: spacing[2] },   // about 8:1 on black, as on Profile

    sectionTitle: { ...type.heading, color: colors.textPrimary, marginBottom: spacing[3] },

    group: { backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.borderLight, overflow: "hidden", marginBottom: spacing[6] },
    step: { flexDirection: "row", alignItems: "center", gap: spacing[4], paddingLeft: spacing[4] },
    stepBody: { flex: 1, paddingVertical: spacing[4], paddingRight: spacing[4] },
    stepDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderLight },
    stepTitle: { fontFamily: fonts.semiBold, fontSize: 16, color: colors.textPrimary },
    stepText: { ...type.body, color: colors.textSecondary, marginTop: 2 },

    spinner: { marginTop: spacing[4] },
    auditCard: { marginBottom: spacing[3] },
    auditTop: { flexDirection: "row", alignItems: "center", gap: spacing[3], marginBottom: spacing[3] },
    auditHeading: { flex: 1 },
    auditTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.textPrimary },
    auditDate: { ...type.caption, color: colors.textMuted, marginTop: 2 },
    pill: { paddingHorizontal: spacing[3], paddingVertical: 4, borderRadius: radius.pill },
    pillText: { fontFamily: fonts.bold, fontSize: 12, color: colors.white },
    numberRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: spacing[1] },
    numberLabel: { ...type.body, color: colors.textSecondary },
    numberValue: { ...type.label, fontFamily: fonts.bold, color: colors.textPrimary },
    auditNote: { ...type.caption, color: colors.textMuted, marginTop: spacing[2] },

    message: { alignItems: "center", gap: spacing[2], paddingVertical: spacing[8] },
    messageText: { ...type.body, color: colors.textSecondary, textAlign: "center" },
    retry: { ...type.label, color: colors.textPrimary, textDecorationLine: "underline", marginTop: spacing[1] },
});

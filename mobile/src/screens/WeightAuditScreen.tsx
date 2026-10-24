import { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Card } from "../components/Card";
import { StatusPill } from "../components/StatusPill";
import { getAudits, type Audit } from "../api/audits";
import { auditVerdict, formatKg } from "../utils/audit";
import { formatOrderDate } from "../utils/orders";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { fonts, type } from "../theme/typography";

type IconName = keyof typeof Ionicons.glyphMap;   // typo-proof icon names

// The three "how it works" steps. Lives outside the component so it isn't rebuilt on every render.
const STEPS: { icon: IconName; title: string; text: string }[] = [
    { icon: "scale", title: "Certified scale", text: "Your rider brings a calibrated scale to your door." },
    { icon: "eye", title: "Weighed in front of you", text: "You watch the cylinder being weighed before you accept it." },
    { icon: "shield-checkmark", title: "Paid only if it matches", text: "If the weight is short, your payment is held and reviewed." },
];

// One finished audit: title, pill, numbers and a fill bar.
function AuditCard({ audit }: { audit: Audit }) {
    // Pure rule from utils/audit.ts decides pass or fail.
    const passed = auditVerdict(audit.expectedKg, audit.measuredKg, audit.toleranceKg) === "PASS";
    // Bar fill: measured as a percentage of expected, capped at 100 so extra gas can't overflow the track.
    const percent = Math.min(100, Math.round((audit.measuredKg / audit.expectedKg) * 100));
    // Green when it passed, red when it failed (the same colours StatusPill uses).
    const barColor = passed ? colors.success : colors.error;

    return (
        <Card style={styles.auditCard}>
            {/* Top row: what was audited on the left, verdict on the right. */}
            <View style={styles.auditTop}>
                <View style={{ flex: 1 }}>
                    <Text style={styles.auditTitle}>{audit.brand} · {audit.size}</Text>
                    <Text style={styles.auditDate}>{formatOrderDate(audit.createdAt)}</Text>
                </View>
                {/* StatusPill picks green for COMPLETED and red for AUDIT_FAILED, so we pass the matching status. */}
                <StatusPill label={passed ? "Verified" : "Underweight"} status={passed ? "COMPLETED" : "AUDIT_FAILED"} />
            </View>

            {/* Bar: grey track with a coloured fill whose width is the percentage. */}
            <View style={styles.track}>
                <View style={[styles.fill, { width: `${percent}%`, backgroundColor: barColor }]} />
            </View>

            {/* Numbers under the bar. */}
            <View style={styles.auditNumbers}>
                <Text style={styles.auditMeasured}>{formatKg(audit.measuredKg)} measured</Text>
                <Text style={styles.auditExpected}>of {formatKg(audit.expectedKg)}</Text>
            </View>
        </Card>
    );
}

export function WeightAuditScreen() {
    const [audits, setAudits] = useState<Audit[]>([]);   // finished audits to list

    // Load once when the screen opens. A failure leaves the list empty, which shows the empty state.
    useEffect(() => {
        getAudits().then(setAudits).catch(() => setAudits([]));
    }, []);

    return (
        // The stack header already provides the title and the top inset, so a plain ScrollView is enough here.
        <ScrollView style={styles.screen} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            {/* Intro: black card, same family as the hero, wallet and offers. */}
            <View style={styles.intro}>
                <View style={styles.introIcon}>
                    <Ionicons name="scale" size={28} color={colors.white} />
                </View>
                <Text style={styles.introTitle}>Every cylinder, weighed at your door.</Text>
                <Text style={styles.introText}>No guessing. You pay for the gas you actually get.</Text>
            </View>

            {/* How it works. */}
            <Text style={styles.sectionTitle}>How it works</Text>
            <Card style={styles.stepsCard}>
                {STEPS.map((step, index) => (
                    // Hairline between steps, not after the last one.
                    <View key={step.title} style={[styles.step, index < STEPS.length - 1 && styles.stepDivider]}>
                        <View style={styles.stepIcon}>
                            <Ionicons name={step.icon} size={20} color={colors.primary} />
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={styles.stepTitle}>{step.title}</Text>
                            <Text style={styles.stepText}>{step.text}</Text>
                        </View>
                    </View>
                ))}
            </Card>

            {/* History. */}
            <Text style={styles.sectionTitle}>Your audits</Text>
            {audits.length === 0 ? (
                // Empty state for a new customer.
                <Card style={styles.empty}>
                    <Ionicons name="scale-outline" size={32} color={colors.textMuted} />
                    <Text style={styles.emptyText}>Your first audit appears here after your first delivery.</Text>
                </Card>
            ) : (
                audits.map((audit) => <AuditCard key={audit.id} audit={audit} />)
            )}
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.white },
    content: { padding: spacing[5], paddingBottom: spacing[10] },

    intro: { backgroundColor: colors.black, borderRadius: radius.xl, padding: spacing[6], marginBottom: spacing[6] },
    introIcon: { width: 56, height: 56, borderRadius: radius.pill, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", marginBottom: spacing[4] },
    introTitle: { ...type.title, color: colors.white },
    introText: { ...type.body, color: colors.textMuted, marginTop: spacing[2] },

    sectionTitle: { ...type.heading, color: colors.textPrimary, marginBottom: spacing[3] },

    stepsCard: { padding: 0, overflow: "hidden", marginBottom: spacing[6] },   // padding 0 so the rows run edge to edge
    step: { flexDirection: "row", alignItems: "center", gap: spacing[3], padding: spacing[4] },
    stepDivider: { borderBottomWidth: 1, borderBottomColor: colors.borderLight },
    stepIcon: { width: 40, height: 40, borderRadius: radius.sm, backgroundColor: colors.primaryTint, alignItems: "center", justifyContent: "center" },
    stepTitle: { ...type.label, color: colors.textPrimary },
    stepText: { ...type.body, color: colors.textSecondary, marginTop: 2 },

    auditCard: { marginBottom: spacing[3] },
    auditTop: { flexDirection: "row", alignItems: "center", marginBottom: spacing[4] },
    auditTitle: { ...type.heading, color: colors.textPrimary },
    auditDate: { ...type.caption, color: colors.textMuted, marginTop: 2 },
    track: { height: 10, borderRadius: radius.pill, backgroundColor: colors.whiteSoft, overflow: "hidden" },   // overflow rounds the fill's ends
    fill: { height: "100%", borderRadius: radius.pill },
    auditNumbers: { flexDirection: "row", justifyContent: "space-between", marginTop: spacing[2] },
    auditMeasured: { ...type.label, fontFamily: fonts.bold, color: colors.textPrimary },
    auditExpected: { ...type.body, color: colors.textSecondary },

    empty: { alignItems: "center", gap: spacing[2], paddingVertical: spacing[8] },
    emptyText: { ...type.body, color: colors.textSecondary, textAlign: "center" },
});
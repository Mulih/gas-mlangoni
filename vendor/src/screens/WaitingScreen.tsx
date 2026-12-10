import { useEffect, useState } from "react";
import { View, Text, StyleSheet, AppState, ScrollView, Pressable } from "react-native";   // AppState tells us when the app comes back
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useAuth, type Vendor } from "../auth/AuthContext";
import { PrimaryButton } from "../components/PrimaryButton";
import { callSupport } from "../utils/support";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { shadows } from "../theme/shadows";
import { fonts, type } from "../theme/typography";

type IconName = keyof typeof Ionicons.glyphMap;
type NotVerified = Exclude<Vendor["permitStatus"], "VERIFIED">;

// The words for each permit status that isn't VERIFIED
const COPY: Record<NotVerified, { icon: IconName; tone: string; title: string; body: string }> = {
    PENDING: {
        icon: "hourglass-outline",
        tone: colors.primaryDark,
        title: "Your shop is being reviewed",
        body: "We're checking your EPRA permit. You'll see your dashboard here as soon as it's approved.",
    },
    REJECTED: {
        icon: "close-circle-outline",
        tone: colors.error,
        title: "Permit not approved",
        body: "We couldn't approve your EPRA permit. Call us to find out why and what to send.",
    },
    EXPIRED: {
        icon: "alert-circle-outline",
        tone: colors.error,
        title: "Permit expired",
        body: "Your EPRA permit has expired. Call us once it's renewed and we'll approve your shop again.",
    },
};

// What happens between signing up and the first order
const STEPS: { title: string; detail: string }[] = [
    { title: "Shop registered", detail: "Your details and M-Pesa number are saved." },
    { title: "Permit check", detail: "Gas Mlangoni checks your EPRA permit." },
    { title: "Set your stock and open", detail: "Add your cylinders, switch on “Open for orders”, and orders start coming." },
];

export function WaitingScreen() {
    const { vendor, refresh, signOut } = useAuth();
    const [checking, setChecking] = useState(false);
    const status: NotVerified = vendor && vendor.permitStatus !== "VERIFIED" ? vendor.permitStatus : "PENDING";
    const copy = COPY[status];
    // Step 1 is done; step 2 is in progress while PENDING, stuck otherwise
    const current = 1;

    // Re-check whenever the vendor returns to the app, so an approval shows up without restarting it
    useEffect(() => {
        const sub = AppState.addEventListener("change", (s) => {
            if (s === "active") refresh();                     // "active" = the app is on screen again
        });
        return () => sub.remove();                             // stop listening when this screen goes away
    }, []);

    async function checkAgain() {
        setChecking(true);
        await refresh();
        setChecking(false);
    }

    return (
        <SafeAreaView style={styles.safeArea}>
            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
                {/* Status: a soft halo around the icon, in red for a problem */}
                <View style={[styles.halo, { backgroundColor: `${copy.tone}14` }]}>
                    <View style={[styles.iconCircle, { backgroundColor: `${copy.tone}22` }]}>
                        <Ionicons name={copy.icon} size={40} color={copy.tone} />
                    </View>
                </View>
                <Text style={styles.title} accessibilityRole="header">{copy.title}</Text>
                {vendor ? (
                    <View style={styles.shopChip}>
                        <Ionicons name="storefront-outline" size={14} color={colors.textPrimary} />
                        <Text style={styles.shopName} numberOfLines={1}>{vendor.businessName}</Text>
                    </View>
                ) : null}
                <Text style={styles.body}>{copy.body}</Text>

                {status === "PENDING" ? (
                    <View style={styles.card}>
                        <Text style={styles.cardTitle}>What happens next</Text>
                        {STEPS.map((step, i) => {
                            const done = i < current;
                            const active = i === current;
                            return (
                                <View key={step.title} style={styles.step}>
                                    {/* The dot and the line down to the next step */}
                                    <View style={styles.rail}>
                                        <View style={[styles.dot, done && styles.dotDone, active && styles.dotActive]}>
                                            {done ? <Ionicons name="checkmark" size={14} color={colors.white} /> : null}
                                        </View>
                                        {i < STEPS.length - 1 ? <View style={[styles.line, done && styles.lineDone]} /> : null}
                                    </View>
                                    <View style={styles.stepText}>
                                        <Text style={[styles.stepTitle, !done && !active && styles.stepTitleLater]}>
                                            {step.title}{active ? "  ·  in progress" : ""}
                                        </Text>
                                        <Text style={styles.stepDetail}>{step.detail}</Text>
                                    </View>
                                </View>
                            );
                        })}
                    </View>
                ) : null}

                <View style={styles.buttons}>
                    {status === "PENDING" ? (
                        <PrimaryButton title={checking ? "Checking…" : "Check again"} onPress={() => void checkAgain()} disabled={checking} />
                    ) : null}
                    <PrimaryButton title="Call support" onPress={callSupport} variant={status === "PENDING" ? "outline" : "primary"} />
                </View>

                <Pressable onPress={() => void signOut()} accessibilityRole="button" style={styles.logout} hitSlop={8}>
                    <Text style={styles.logoutText}>Log out</Text>
                </Pressable>
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.whiteSoft },
    content: { flexGrow: 1, alignItems: "center", padding: spacing[5], paddingTop: spacing[10] },

    halo: { width: 120, height: 120, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
    iconCircle: { width: 80, height: 80, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
    title: { ...type.display, fontSize: 26, lineHeight: 32, color: colors.textPrimary, textAlign: "center", marginTop: spacing[5] },
    shopChip: { flexDirection: "row", alignItems: "center", gap: spacing[1], marginTop: spacing[3], paddingHorizontal: spacing[3], paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.borderLight, maxWidth: "90%" },
    shopName: { ...type.label, color: colors.textPrimary },
    body: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.textSecondary, textAlign: "center", marginTop: spacing[3], paddingHorizontal: spacing[2] },

    card: { alignSelf: "stretch", backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.borderLight, padding: spacing[5], marginTop: spacing[7], ...shadows.sm },
    cardTitle: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1.2, color: colors.textSecondary, textTransform: "uppercase", marginBottom: spacing[4] },
    step: { flexDirection: "row", gap: spacing[3] },
    rail: { alignItems: "center", width: 24 },
    dot: { width: 24, height: 24, borderRadius: radius.pill, borderWidth: 2, borderColor: colors.borderLight, backgroundColor: colors.white, alignItems: "center", justifyContent: "center" },
    dotDone: { backgroundColor: colors.success, borderColor: colors.success },
    dotActive: { borderColor: colors.primaryDark, borderWidth: 6 },
    line: { flex: 1, width: 2, backgroundColor: colors.borderLight, marginVertical: 2, minHeight: 20 },
    lineDone: { backgroundColor: colors.success },
    stepText: { flex: 1, paddingBottom: spacing[5] },
    stepTitle: { ...type.label, fontSize: 15, color: colors.textPrimary },
    stepTitleLater: { color: colors.textSecondary },
    stepDetail: { ...type.body, color: colors.textSecondary, marginTop: 2 },

    buttons: { alignSelf: "stretch", gap: spacing[3], marginTop: spacing[7] },
    logout: { marginTop: spacing[5], minHeight: 44, justifyContent: "center" },
    logoutText: { ...type.label, color: colors.textSecondary },
});

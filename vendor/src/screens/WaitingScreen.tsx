import { useEffect } from "react";
import { View, Text, StyleSheet, AppState } from "react-native";            // AppState tells us when the app comes back
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useAuth, type Vendor } from "../auth/AuthContext";
import { PrimaryButton } from "../components/PrimaryButton";
import { callSupport } from "../utils/support";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { type } from "../theme/typography";

type IconName = keyof typeof Ionicons.glyphMap;

// The words for each permit status that isn't VERIFIED
const COPY: Record<Exclude<Vendor["permitStatus"], "VERIFIED">, { icon: IconName; title: string; body: string }> = {
    PENDING: {
        icon: "time-outline",
        title: "Waiting for approval",
        body: "We're checking your EPRA permit. Orders can come in as soon as your shop is approved.",
    },
    REJECTED: {
        icon: "close-circle-outline",
        title: "Permit not approved",
        body: "We couldn't approve your EPRA permit. Call support to find out why and what to send us.",
    },
    EXPIRED: {
        icon: "alert-circle-outline",
        title: "Permit expired",
        body: "Your EPRA permit has expired. Call support once it's renewed, and we'll approve your shop again.",
    },
};

export function WaitingScreen() {
    const { vendor, refresh, signOut } = useAuth();
    // Only shown while not VERIFIED; PENDING covers the moment before the profile loads
    const copy = COPY[vendor && vendor.permitStatus !== "VERIFIED" ? vendor.permitStatus : "PENDING"];

    // Re-check whenever the vendor returns to the app, so an approval shows up without restarting it
    useEffect(() => {
        const sub = AppState.addEventListener("change", (s) => {
            if (s === "active") refresh();                     // "active" = the app is on screen again
        });
        return () => sub.remove();                             // stop listening when this screen goes away
    }, []);

    return (
        <SafeAreaView style={styles.safeArea}>
            <View style={styles.content}>
                <Ionicons name={copy.icon} size={56} color={colors.primaryDark} />
                <Text style={styles.title} accessibilityRole="header">{copy.title}</Text>
                {vendor ? <Text style={styles.shop}>{vendor.businessName}</Text> : null}
                <Text style={styles.body}>{copy.body}</Text>

                <View style={styles.buttons}>
                    <PrimaryButton title="Check again" onPress={() => void refresh()} />
                    <PrimaryButton title="Call support" onPress={callSupport} variant="outline" />
                    <PrimaryButton title="Log out" onPress={() => void signOut()} variant="secondary" />
                </View>
            </View>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.white },
    content: { flex: 1, justifyContent: "center", alignItems: "center", padding: spacing[6] },
    title: { ...type.title, color: colors.textPrimary, marginTop: spacing[4], textAlign: "center" },
    shop: { ...type.label, color: colors.textPrimary, marginTop: spacing[1] },
    body: { ...type.body, color: colors.textSecondary, textAlign: "center", marginTop: spacing[2], marginBottom: spacing[8] },
    buttons: { alignSelf: "stretch", gap: spacing[3] },
});

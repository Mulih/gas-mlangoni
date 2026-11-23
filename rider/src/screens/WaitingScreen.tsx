import { useEffect } from "react";
import { View, Text, StyleSheet, AppState } from "react-native";            // AppState tells us when the app comes back
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../auth/AuthContext";
import { PrimaryButton } from "../components/PrimaryButton";
import { callSupport } from "../utils/support";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { type } from "../theme/typography";

export function WaitingScreen() {
    const { rider, refresh, signOut } = useAuth();
    const suspended = rider?.approvalStatus === "SUSPENDED";   // the same screen, different words

    // Re-check whenever the rider returns to the app, so an approval shows up without restarting it
    useEffect(() => {
        const sub = AppState.addEventListener("change", (s) => {
            if (s === "active") refresh();                     // "active" = the app is on screen again
        });
        return () => sub.remove();                             // stop listening when this screen goes away
    }, []);

    return (
        <SafeAreaView style={styles.safeArea}>
            <View style={styles.content}>
                <Ionicons
                    name={suspended ? "pause-circle-outline" : "time-outline"}
                    size={56}
                    color={colors.primaryDark}
                />
                <Text style={styles.title} accessibilityRole="header">
                    {suspended ? "Account suspended" : "Waiting for approval"}
                </Text>
                <Text style={styles.body}>
                    {suspended
                        ? "You can't take jobs right now. Call support to find out more."
                        : "We're checking your details. You can take jobs as soon as your account is approved."}
                </Text>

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
    body: { ...type.body, color: colors.textSecondary, textAlign: "center", marginTop: spacing[2], marginBottom: spacing[8] },
    buttons: { alignSelf: "stretch", gap: spacing[3] },           // full-width buttons, 12 apart
});
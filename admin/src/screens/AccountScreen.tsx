import { useState } from "react";
import { View, Text, ScrollView, StyleSheet, Platform } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../auth/AuthContext";
import { Screen } from "../components/Screen";
import { Card } from "../components/Card";
import { PrimaryButton } from "../components/PrimaryButton";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { colors } from "../theme/colors";
import { radius } from "../theme/radius";
import { spacing } from "../theme/spacing";
import { type } from "../theme/typography";

// "14:05" for the session's end, in the device's time zone
function timeOf(ms: number): string {
    const d = new Date(ms);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function AccountScreen() {
    const { email, expiresAt, signOut } = useAuth();
    const [confirming, setConfirming] = useState(false);

    return (
        <Screen title="Account">
            <ScrollView contentContainerStyle={styles.scroll}>
                <Card style={styles.card}>
                    <View style={styles.avatar}>
                        <Ionicons name="person" size={24} color={colors.white} />
                    </View>
                    <View style={styles.text}>
                        <Text style={styles.label}>Signed in as</Text>
                        <Text style={styles.email} selectable>
                            {email ?? "Unknown"}
                        </Text>
                        {expiresAt ? (
                            <Text style={styles.meta}>
                                Session ends at {timeOf(expiresAt)}
                                {Platform.OS === "web" ? ", or when this page is reloaded" : ""}.
                            </Text>
                        ) : null}
                    </View>
                </Card>

                <PrimaryButton title="Sign out" variant="danger" onPress={() => setConfirming(true)} />
            </ScrollView>

            <ConfirmDialog
                visible={confirming}
                title="Sign out?"
                message="You'll need your Google account to sign in again."
                confirmLabel="Sign out"
                destructive
                onConfirm={() => {
                    setConfirming(false);
                    void signOut();
                }}
                onCancel={() => setConfirming(false)}
            />
        </Screen>
    );
}

const styles = StyleSheet.create({
    scroll: { paddingHorizontal: spacing[5], paddingBottom: spacing[10], gap: spacing[4], maxWidth: 560 },
    card: { flexDirection: "row", alignItems: "center", gap: spacing[4] },
    avatar: { width: 48, height: 48, borderRadius: radius.pill, backgroundColor: colors.primaryDark, alignItems: "center", justifyContent: "center" },
    text: { flex: 1, gap: 2 },
    label: { ...type.caption, color: colors.textSecondary },
    email: { ...type.label, fontSize: 16, color: colors.textPrimary },
    meta: { ...type.caption, color: colors.textMuted, marginTop: spacing[1] },
});

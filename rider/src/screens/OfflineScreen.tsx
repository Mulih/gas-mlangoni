import { View, Text, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../auth/AuthContext";
import { PrimaryButton } from "../components/PrimaryButton";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { type } from "../theme/typography";

// Shown at launch when the rider has a saved token but the server can't be reached
export function OfflineScreen() {
    const { refresh, signOut } = useAuth();
    return (
        <SafeAreaView style={styles.safeArea}>
            <View style={styles.content}>
                <Ionicons name="cloud-offline-outline" size={56} color={colors.textSecondary} />
                <Text style={styles.title} accessibilityRole="header">No connection</Text>
                <Text style={styles.body}>No connection. Check your internet and try again.</Text>
                <View style={styles.buttons}>
                    <PrimaryButton title="Try again" onPress={() => void refresh()} />
                    <PrimaryButton title="Log out" onPress={() => void signOut()} variant="outline" />
                </View>
            </View>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.white },
    content: { flex: 1, justifyContent: "center", alignItems: "center", padding: spacing[6] },
    title: { ...type.title, color: colors.textPrimary, marginTop: spacing[4] },
    body: { ...type.body, color: colors.textSecondary, textAlign: "center", marginTop: spacing[2], marginBottom: spacing[8] },
    buttons: { alignSelf: "stretch", gap: spacing[3] },
});
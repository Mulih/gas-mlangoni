import { View, Text, ActivityIndicator, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { PrimaryButton } from "./PrimaryButton";
import { colors } from "../theme/colors";
import { radius } from "../theme/radius";
import { spacing } from "../theme/spacing";
import { type } from "../theme/typography";

type IconName = keyof typeof Ionicons.glyphMap;

// First load, nothing to show yet
export function LoadingState({ label = "Loading" }: { label?: string }) {
    return (
        <View style={styles.center} accessibilityLiveRegion="polite">
            <ActivityIndicator size="large" color={colors.primaryDark} accessibilityLabel={label} />
        </View>
    );
}

// The load failed and there's nothing older to show
export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
    return (
        <View style={styles.center} accessibilityLiveRegion="polite">
            <Ionicons name="cloud-offline-outline" size={36} color={colors.textMuted} />
            <Text style={styles.message}>{message}</Text>
            <PrimaryButton title="Try again" onPress={onRetry} variant="secondary" compact />
        </View>
    );
}

// The load worked and the list is empty; usually good news for an admin
export function EmptyState({ title, body, icon = "checkmark-circle-outline" }: { title: string; body?: string; icon?: IconName }) {
    return (
        <View style={styles.center}>
            <Ionicons name={icon} size={36} color={colors.success} />
            <Text style={styles.emptyTitle}>{title}</Text>
            {body ? <Text style={styles.message}>{body}</Text> : null}
        </View>
    );
}

// A thin bar above a list that already has data, when a refresh failed: the old rows stay visible
export function InlineError({ message }: { message: string }) {
    return (
        <View style={styles.inline} accessibilityRole="alert">
            <Ionicons name="alert-circle-outline" size={18} color={colors.error} />
            <Text style={styles.inlineText}>{message}</Text>
        </View>
    );
}

const styles = StyleSheet.create({
    center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing[3], padding: spacing[8], minHeight: 200 },
    message: { ...type.body, color: colors.textSecondary, textAlign: "center", maxWidth: 420 },
    emptyTitle: { ...type.heading, color: colors.textPrimary, textAlign: "center" },
    inline: {
        flexDirection: "row",
        alignItems: "center",
        gap: spacing[2],
        marginHorizontal: spacing[5],
        marginBottom: spacing[3],
        padding: spacing[3],
        borderRadius: radius.sm,
        backgroundColor: colors.errorTint,
    },
    inlineText: { ...type.body, color: "#B91C1C", flex: 1 },
});

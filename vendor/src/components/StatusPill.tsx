import { View, Text, StyleSheet } from "react-native";
import { colors } from "../theme/colors";
import { radius } from "../theme/radius";
import { spacing } from "../theme/spacing";
import { fonts } from "../theme/typography";

// Backend order status -> the colour family for its pill. Anything not listed counts as "in progress" (red).
const STATUS_COLORS: Record<string, string> = {
    DELIVERED: colors.success, PAYOUT_RELEASED: colors.success, COMPLETED: colors.success, // finished well: green
    CANCELLED: colors.error, REFUNDED: colors.error, AUDIT_FAILED: colors.error, DISPATCH_TIMEOUT: colors.error, // went wrong: dark red
};

// Darker text colour for each family, because small text in the base colour is too faint on its own pale tint.
const TEXT_COLORS: Record<string, string> = {
    [colors.success]: "#15803D", // darker green
    [colors.error]: "#B91C1C",   // darker red
    [colors.primary]: "#B80000", // darker brand red
};

export function StatusPill({ label, status }: { label: string; status: string }) {
    const color = STATUS_COLORS[status] ?? colors.primary; // pick the family, default to brand red
    return (
        // `${color}20` adds a hex alpha, so the background is the same colour at about 12% strength
        <View style={[styles.pill, { backgroundColor: `${color}20` }]}>
            <Text style={[styles.text, { color: TEXT_COLORS[color] }]}>{label}</Text>
        </View>
    );
}

const styles = StyleSheet.create({
    pill: { paddingHorizontal: spacing[3], paddingVertical: 4, borderRadius: radius.pill, alignSelf: "flex-start" }, // capsule that hugs its text
    text: { fontFamily: fonts.bold, fontSize: 12 }, // 12px bold, up from mobile's 11
});
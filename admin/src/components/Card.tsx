import { View, StyleSheet, type ViewProps } from "react-native";
import { colors } from "../theme/colors";
import { radius } from "../theme/radius";
import { shadows } from "../theme/shadows";
import { spacing } from "../theme/spacing";

// One white bordered box used everywhere, so a future look change happens in one place (as in the vendor app).
export function Card({ style, ...props }: ViewProps) {
    // our base style first, then the caller's, so callers can override it
    return <View style={[styles.card, style]} {...props} />;
}

const styles = StyleSheet.create({
    card: {
        backgroundColor: colors.white,
        borderWidth: 1,
        borderColor: colors.borderLight,
        borderRadius: radius.lg,
        padding: spacing[5],
        ...shadows.sm,
    },
});

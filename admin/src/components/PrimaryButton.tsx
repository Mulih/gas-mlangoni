import { Pressable, Text, StyleSheet, ActivityIndicator, View } from "react-native";
import { colors } from "../theme/colors";
import { radius } from "../theme/radius";
import { spacing } from "../theme/spacing";
import { fonts } from "../theme/typography";

interface Props {
    title: string;
    onPress: () => void;
    disabled?: boolean;
    busy?: boolean;                                              // shows a spinner and blocks taps while saving
    variant?: "primary" | "secondary" | "outline" | "danger";    // red fill, black fill, grey outline, red outline
    compact?: boolean;                                           // smaller, for buttons inside table rows and cards
    accessibilityHint?: string;
}

// The vendor app's button, plus what the admin needs: a busy state (every
// action here is a server call) and a compact size for rows.
export function PrimaryButton({ title, onPress, disabled, busy, variant = "primary", compact, accessibilityHint }: Props) {
    const blocked = !!disabled || !!busy;
    const dark = variant === "primary" || variant === "secondary";
    return (
        <Pressable
            onPress={onPress}
            disabled={blocked}
            accessibilityRole="button"
            accessibilityLabel={title}
            accessibilityHint={accessibilityHint}
            accessibilityState={{ disabled: blocked, busy: !!busy }}
            style={({ pressed }) => [
                styles.base,
                compact && styles.compact,
                variant === "secondary" && styles.secondary,
                variant === "outline" && styles.outline,
                variant === "danger" && styles.danger,
                pressed && styles.pressed,
                blocked && styles.disabled,
            ]}
        >
            <View style={styles.row}>
                {busy ? <ActivityIndicator size="small" color={dark ? colors.white : colors.textPrimary} /> : null}
                <Text
                    style={[
                        styles.text,
                        compact && styles.compactText,
                        variant === "outline" && styles.outlineText,
                        variant === "danger" && styles.dangerText,
                    ]}
                >
                    {title}
                </Text>
            </View>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    base: {
        minHeight: 48,                          // above the 44dp touch-target minimum
        paddingHorizontal: spacing[5],
        borderRadius: radius.md,
        backgroundColor: colors.primaryDark,    // #D90000: white bold text on it passes AA
        alignItems: "center",
        justifyContent: "center",
    },
    compact: { minHeight: 44, paddingHorizontal: spacing[4], borderRadius: radius.sm },
    secondary: { backgroundColor: colors.black },
    outline: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.borderLight },
    danger: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.error },
    pressed: { opacity: 0.85 },
    disabled: { opacity: 0.45 },
    row: { flexDirection: "row", alignItems: "center", gap: spacing[2] },
    text: { color: colors.white, fontFamily: fonts.bold, fontSize: 16 },
    compactText: { fontSize: 14 },
    outlineText: { color: colors.textPrimary },
    dangerText: { color: colors.error },
});

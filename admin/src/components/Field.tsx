import { View, Text, TextInput, StyleSheet, type TextInputProps } from "react-native";
import { colors } from "../theme/colors";
import { radius } from "../theme/radius";
import { spacing } from "../theme/spacing";
import { fonts, type } from "../theme/typography";

interface Props extends Omit<TextInputProps, "style"> {
    label: string;
    hint?: string;           // shown under the box when there's no error
    error?: string | null;   // replaces the hint, in red
}

// A labelled text box. The label is real text above the box (not a placeholder
// that disappears), and is also the box's accessibility label.
export function Field({ label, hint, error, ...inputProps }: Props) {
    return (
        <View style={styles.wrap}>
            <Text style={styles.label}>{label}</Text>
            <TextInput
                accessibilityLabel={label}
                accessibilityHint={error ?? hint}
                placeholderTextColor={colors.textMuted}
                style={[styles.input, !!error && styles.inputError]}
                {...inputProps}
            />
            {error ? (
                <Text style={styles.error} accessibilityLiveRegion="polite">
                    {error}
                </Text>
            ) : hint ? (
                <Text style={styles.hint}>{hint}</Text>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    wrap: { gap: spacing[1] },
    label: { ...type.label, color: colors.textPrimary },
    input: {
        minHeight: 48,
        borderWidth: 1,
        borderColor: colors.borderLight,
        borderRadius: radius.sm,
        paddingHorizontal: spacing[3],
        fontFamily: fonts.medium,
        fontSize: 16,                 // 16+ stops mobile browsers zooming in on focus
        color: colors.textPrimary,
        backgroundColor: colors.white,
    },
    inputError: { borderColor: colors.error },
    hint: { ...type.caption, color: colors.textMuted },
    error: { ...type.caption, color: "#B91C1C" },
});

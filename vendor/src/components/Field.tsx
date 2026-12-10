import { View, Text, TextInput, StyleSheet, type TextInputProps } from "react-native";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { fonts, type } from "../theme/typography";

interface Props extends TextInputProps {
    label: string;
    hint?: string;            // grey help under the field
    error?: string;           // red message under the field; replaces the hint
    prefix?: string;          // a fixed part before the input, e.g. "+254"
}

// A labelled text field with an optional fixed prefix, a hint and an
// error. Every TextInput prop (keyboardType, maxLength, ...) passes through.
export function Field({ label, hint, error, prefix, style, ...input }: Props) {
    return (
        <View style={styles.wrap}>
            <Text style={styles.label}>{label}</Text>
            <View style={[styles.box, !!error && styles.boxError]}>
                {prefix ? (
                    <View style={styles.prefix}>
                        <Text style={styles.prefixText}>{prefix}</Text>
                    </View>
                ) : null}
                <TextInput
                    placeholderTextColor={colors.textMuted}
                    accessibilityLabel={label}
                    style={[styles.input, style]}
                    {...input}
                />
            </View>
            {error ? (
                <Text style={styles.error} accessibilityRole="alert">{error}</Text>
            ) : hint ? (
                <Text style={styles.hint}>{hint}</Text>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    wrap: { gap: spacing[2] },
    label: { ...type.label, color: colors.textPrimary },
    box: {
        flexDirection: "row", alignItems: "center", minHeight: 52,
        borderWidth: 1, borderColor: colors.borderLight, borderRadius: radius.md, backgroundColor: colors.white, overflow: "hidden",
    },
    boxError: { borderColor: colors.error },
    prefix: { alignSelf: "stretch", justifyContent: "center", paddingHorizontal: spacing[4], backgroundColor: colors.whiteSoft, borderRightWidth: 1, borderRightColor: colors.borderLight },
    prefixText: { fontFamily: fonts.semiBold, fontSize: 16, color: colors.textPrimary },
    // 16+ also stops iOS zooming in on focus
    input: { flex: 1, minHeight: 52, paddingHorizontal: spacing[4], fontFamily: fonts.medium, fontSize: 16, color: colors.textPrimary },
    hint: { ...type.caption, color: colors.textSecondary },
    error: { ...type.caption, color: colors.error },
});

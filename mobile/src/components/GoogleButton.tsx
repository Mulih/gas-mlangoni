import { Pressable, Text, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "../theme/colors";
import { radius } from "../theme/radius";
import { spacing } from "../theme/spacing";
import { fonts } from "../theme/typography";

interface Props {
    title?: string;
    onPress: () => void;
    disabled?: boolean;
}

// "Continue with Google" in the style Google's branding rules ask for:
// white button, light grey border, the G mark, dark text.
// Separate from PrimaryButton because this button follows Google's rules, not ours.
// Same component as the rider app's, so both apps look like one brand.
export function GoogleButton({ title = "Continue with Google", onPress, disabled }: Props) {
    return (
        <Pressable
            onPress={onPress}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={title}
            accessibilityState={{ disabled: !!disabled }}
            style={({ pressed }) => [
                styles.button,
                pressed && styles.pressed,
                disabled && styles.disabled,
            ]}
        >
            <Ionicons name="logo-google" size={20} color={colors.textPrimary} />
            <Text style={styles.text}>{title}</Text>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    // row: the icon sits to the left of the text
    button: {
        minHeight: 48,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: spacing[3],
        paddingHorizontal: spacing[5],
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.borderLight,
        backgroundColor: colors.white,
    },
    // light grey wash while held
    pressed: { backgroundColor: colors.whiteSoft },
    disabled: { opacity: 0.45 },
    text: { fontFamily: fonts.bold, fontSize: 16, color: colors.textPrimary },
});

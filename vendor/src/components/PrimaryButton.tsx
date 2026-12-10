import { Pressable, Text, StyleSheet } from "react-native"; // Pressable = tappable box
import { colors } from "../theme/colors";
import { radius } from "../theme/radius";
import { shadows } from "../theme/shadows";
import { spacing } from "../theme/spacing";
import { fonts } from "../theme/typography"; // for the bold button font

// What the caller must (and may) pass in.
interface Props {
    title: string;                                    // the words on the button
    onPress: () => void;                              // what a tap does
    disabled?: boolean;                               // greys it out and blocks taps
    variant?: "primary" | "secondary" | "outline";    // red fill, black fill, or red outline
}

export function PrimaryButton({ title, onPress, disabled, variant = "primary" }: Props) {
    return (
        <Pressable
            onPress={onPress}                         // run the caller's action on tap
            disabled={disabled}                       // ignore taps when disabled
            accessibilityRole="button"                // screen readers announce "button"
            accessibilityLabel={title}                // and read the title aloud
            accessibilityState={{ disabled: !!disabled }} // and say when it is dimmed
            style={({ pressed }) => [                 // style can depend on the pressed state
                styles.base,                          // shape and red fill
                variant === "secondary" && styles.secondary, // black fill, no glow
                variant === "outline" && styles.outline,     // transparent with red border
                pressed && styles.pressed,            // slightly see-through while held
                disabled && styles.disabled,          // dimmed when disabled
            ]}
        >
            {/* outline buttons need red text, since their background is not red */}
            <Text style={[styles.text, variant === "outline" && styles.outlineText]}>{title}</Text>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    base: {
        minHeight: 48,                      // at least 48dp tall, above the 44dp touch-target minimum
        paddingHorizontal: spacing[5],      // 20dp left and right
        borderRadius: radius.md,            // 14dp corners
        backgroundColor: colors.primaryDark,    // brand red
        alignItems: "center",               // centre the text across
        justifyContent: "center",           // and down
        ...shadows.red,                     // red glow
    },
    secondary: { backgroundColor: colors.black, shadowOpacity: 0, elevation: 0 }, // black, glow removed
    outline: { backgroundColor: "transparent", borderWidth: 1, borderColor: colors.primary, shadowOpacity: 0, elevation: 0 }, // outline only
    pressed: { opacity: 0.85 },             // feedback while pressed
    disabled: { opacity: 0.45 },            // clearly unavailable
    text: { color: colors.white, fontFamily: fonts.bold, fontSize: 16 }, // bold 16px, which passes AA contrast on red
    outlineText: { color: colors.primary }, // red text on the outline variant
});
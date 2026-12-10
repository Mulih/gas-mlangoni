import { View, Text, StyleSheet } from "react-native";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { fonts, type } from "../theme/typography";

interface Props {
    step: number;        // 1-based
    total: number;
    title: string;
    subtitle: string;
}

// "Step 1 of 2" with a segmented bar, then the screen's title. Shared by
// the two sign-up screens so the vendor always sees how far along they are.
export function StepHeader({ step, total, title, subtitle }: Props) {
    return (
        <View>
            <View style={styles.bar} accessibilityLabel={`Step ${step} of ${total}`}>
                {Array.from({ length: total }, (_, i) => (
                    <View key={i} style={[styles.segment, i < step && styles.segmentDone]} />
                ))}
            </View>
            <Text style={styles.step}>STEP {step} OF {total}</Text>
            <Text style={styles.title} accessibilityRole="header">{title}</Text>
            <Text style={styles.subtitle}>{subtitle}</Text>
        </View>
    );
}

const styles = StyleSheet.create({
    bar: { flexDirection: "row", gap: spacing[2], marginBottom: spacing[5] },
    segment: { flex: 1, height: 4, borderRadius: radius.pill, backgroundColor: colors.borderLight },
    segmentDone: { backgroundColor: colors.primaryDark },
    step: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1.6, color: colors.primaryDark, marginBottom: spacing[2] },
    title: { ...type.display, fontSize: 28, lineHeight: 34, color: colors.textPrimary },
    subtitle: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.textSecondary, marginTop: spacing[2] },
});

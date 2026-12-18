import { View, Text, StyleSheet } from "react-native";
import type { Tone } from "../utils/orderStatus";
import { colors } from "../theme/colors";
import { radius } from "../theme/radius";
import { spacing } from "../theme/spacing";
import { fonts } from "../theme/typography";

// Background tint and darker text per tone. The text colours are darker than
// the base colours because small text on a pale tint needs it to pass AA.
const TONES: Record<Tone, { bg: string; fg: string }> = {
    success: { bg: colors.successTint, fg: "#15803D" },
    danger: { bg: colors.errorTint, fg: "#B91C1C" },
    warning: { bg: colors.warningTint, fg: colors.warning },
    neutral: { bg: colors.whiteSoft, fg: colors.textSecondary },
    active: { bg: colors.primaryTint, fg: "#B80000" },
};

// A small capsule with a status word, e.g. "No rider took it"
export function StatusPill({ label, tone }: { label: string; tone: Tone }) {
    const { bg, fg } = TONES[tone];
    return (
        <View style={[styles.pill, { backgroundColor: bg }]}>
            <Text style={[styles.text, { color: fg }]} numberOfLines={1}>
                {label}
            </Text>
        </View>
    );
}

const styles = StyleSheet.create({
    pill: { paddingHorizontal: spacing[3], paddingVertical: 4, borderRadius: radius.pill, alignSelf: "flex-start" },
    text: { fontFamily: fonts.bold, fontSize: 12 },
});

import { ScrollView, Pressable, Text, StyleSheet } from "react-native";
import { colors } from "../theme/colors";
import { radius } from "../theme/radius";
import { spacing } from "../theme/spacing";
import { fonts } from "../theme/typography";

interface Props<K extends string> {
    options: { key: K; label: string }[];
    selected: K;
    onSelect: (key: K) => void;
    accessibilityLabel: string;     // what the group filters, e.g. "Order filter"
}

// A row of pill buttons where exactly one is on. Scrolls sideways on narrow phones.
// Generic over the key type, so onSelect hands back the exact union (e.g. OrderFilter).
export function FilterChips<K extends string>({ options, selected, onSelect, accessibilityLabel }: Props<K>) {
    return (
        <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.row}
            accessibilityRole="tablist"
            accessibilityLabel={accessibilityLabel}
        >
            {options.map((option) => {
                const on = option.key === selected;
                return (
                    <Pressable
                        key={option.key}
                        onPress={() => onSelect(option.key)}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: on }}
                        accessibilityLabel={option.label}
                        style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && !on && styles.chipPressed]}
                    >
                        <Text style={[styles.text, on && styles.textOn]}>{option.label}</Text>
                    </Pressable>
                );
            })}
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    row: { gap: spacing[2], paddingHorizontal: spacing[5], paddingBottom: spacing[3] },
    chip: {
        minHeight: 40,
        justifyContent: "center",
        paddingHorizontal: spacing[4],
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: colors.borderLight,
        backgroundColor: colors.white,
    },
    chipOn: { backgroundColor: colors.black, borderColor: colors.black },
    chipPressed: { backgroundColor: colors.whiteSoft },
    text: { fontFamily: fonts.semiBold, fontSize: 14, color: colors.textPrimary },
    textOn: { color: colors.white },
});

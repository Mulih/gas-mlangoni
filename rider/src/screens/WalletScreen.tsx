import { View, Text, StyleSheet, ScrollView } from "react-native";   // View = box, Text = words, ScrollView = scrolls when content is tall
import { SafeAreaView } from "react-native-safe-area-context";       // keeps content below the status bar
import { Ionicons } from "@expo/vector-icons";                       // icon set
import { Card } from "../components/Card";                           // the shared white bordered box
import { formatKsh } from "../utils/format";                         // 0 -> "KSh 0"
import { colors } from "../theme/colors";                            // brand colours
import { spacing } from "../theme/spacing";                          // spacing scale
import { radius } from "../theme/radius";                            // corner radii
import { type } from "../theme/typography";                          // ready-made text styles

export function WalletScreen() {
    // Placeholder balance. Later this comes from the backend once it has an earnings endpoint.
    const balance = 0;

    return (
        // top edge only: the tab bar already handles the bottom
        <SafeAreaView style={styles.safeArea} edges={["top"]}>
            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
                {/* Screen title, same style as Profile */}
                <Text style={styles.title}>Wallet</Text>

                {/* Balance card: black like the Home card. accessible + label make a screen reader read it as one sentence. */}
                <View style={styles.balanceCard} accessible accessibilityLabel={`Earnings, ${formatKsh(balance)}`}>
                    <Text style={styles.balanceLabel}>Earnings</Text>
                    <Text style={styles.balanceValue}>{formatKsh(balance)}</Text>
                </View>

                {/* Payouts: empty state for now */}
                <Text style={styles.sectionTitle}>Recent payouts</Text>
                <Card style={styles.emptyCard}>
                    <Ionicons name="receipt-outline" size={32} color={colors.textMuted} />
                    <Text style={styles.emptyTitle}>No payouts yet</Text>
                    <Text style={styles.emptyText}>Your delivery earnings will show up here.</Text>
                </Card>
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.white },                                  // fill the screen, white page
    content: { padding: spacing[5], paddingBottom: spacing[10] },                          // 20 padding, extra room above the tab bar
    title: { ...type.display, color: colors.textPrimary, marginBottom: spacing[5] },       // big screen title

    balanceCard: { backgroundColor: colors.black, borderRadius: radius.xl, padding: spacing[6], marginBottom: spacing[6] }, // black card, 24 radius
    balanceLabel: { ...type.label, color: colors.textOnDark },                             // small label, readable grey on black
    balanceValue: { ...type.display, fontSize: 40, lineHeight: 48, color: colors.white, marginTop: spacing[1] }, // the big number

    sectionTitle: { ...type.heading, color: colors.textPrimary, marginBottom: spacing[3] }, // "Recent payouts"
    emptyCard: { alignItems: "center", gap: spacing[2], paddingVertical: spacing[8] },     // centred empty state
    emptyTitle: { ...type.heading, color: colors.textPrimary },                            // empty-state headline
    emptyText: { ...type.body, color: colors.textSecondary, textAlign: "center" },         // empty-state hint
});
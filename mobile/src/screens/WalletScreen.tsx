import { View, Text, StyleSheet, ScrollView, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";   // keeps content below the status bar
import { Ionicons } from "@expo/vector-icons";
import { PrimaryButton } from "../components/PrimaryButton";
import { Card } from "../components/Card";
import { formatKsh } from "../utils/orders";                      // reuse the money formatter: 0 -> "KSh 0"
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { type } from "../theme/typography";

export function WalletScreen() {
    // Placeholder balance. Later this comes from the backend (api.get("/customers/:id/wallet")).
    const balance = "0";

    return (
        // top edge only: the tab bar handles the bottom
        <SafeAreaView style={styles.safeArea} edges={["top"]}>
            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
                <Text style={styles.title}>Wallet</Text>

                {/* Balance card: black, like the hero and offers, so the brand feels consistent. */}
                <View style={styles.balanceCard}>
                    <Text style={styles.balanceLabel}>Available balance</Text>
                    <Text style={styles.balanceValue}>{formatKsh(balance)}</Text>
                    {/* The button is a placeholder until the payment gateway is verified. */}
                    <View style={styles.topUpWrap}>
                        <PrimaryButton
                            title="Top up"
                            onPress={() => Alert.alert("Top up", "Wallet top-ups are coming soon.")}
                        />
                    </View>
                </View>

                {/* Transactions: empty state for now. */}
                <Text style={styles.sectionTitle}>Recent transactions</Text>
                <Card style={styles.emptyCard}>
                    <Ionicons name="receipt-outline" size={32} color={colors.textMuted} />
                    <Text style={styles.emptyTitle}>No transactions yet</Text>
                    <Text style={styles.emptyText}>Payments and top-ups will show up here.</Text>
                </Card>
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.white },
    content: { padding: spacing[5], paddingBottom: spacing[10] },
    title: { ...type.display, color: colors.textPrimary, marginBottom: spacing[5] },   // same title style as Profile and Orders

    balanceCard: { backgroundColor: colors.black, borderRadius: radius.xl, padding: spacing[6], marginBottom: spacing[6] },
    balanceLabel: { ...type.label, color: colors.textMuted },
    balanceValue: { ...type.display, fontSize: 40, lineHeight: 48, color: colors.white, marginTop: spacing[1], marginBottom: spacing[5] },
    topUpWrap: { alignSelf: "flex-start" },                                              // button hugs its text, not full width

    sectionTitle: { ...type.heading, color: colors.textPrimary, marginBottom: spacing[3] },
    emptyCard: { alignItems: "center", gap: spacing[2], paddingVertical: spacing[8] },
    emptyTitle: { ...type.heading, color: colors.textPrimary },
    emptyText: { ...type.body, color: colors.textSecondary, textAlign: "center" },
});
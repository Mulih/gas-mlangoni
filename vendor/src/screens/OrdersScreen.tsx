import { useState } from "react";
import { View, Text, StyleSheet, FlatList, RefreshControl, Alert, Linking, Pressable, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch, ApiError } from "../api/client";
import { errorCode } from "../auth/errors";
import { useOrders, type VendorOrder } from "../hooks/useOrders";
import { Card } from "../components/Card";
import { StatusPill } from "../components/StatusPill";
import { PrimaryButton } from "../components/PrimaryButton";
import { formatKsh } from "../utils/format";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { type } from "../theme/typography";

// Backend status -> what it means for the shop
const STATUS_LABELS: Record<string, string> = {
    DISPATCHING: "Finding a rider",
    DISPATCH_TIMEOUT: "No rider yet",
    ASSIGNED: "Rider coming",
    EN_ROUTE: "With the rider",
    AUDIT_IN_PROGRESS: "At the customer",
    DELIVERED: "Delivered",
    PAYOUT_RELEASED: "Paid",
    COMPLETED: "Paid",
};

// What the shop should do while the order is at each step
const STATUS_HINTS: Record<string, string> = {
    DISPATCHING: "Keep the cylinder ready. We're asking riders nearby.",
    DISPATCH_TIMEOUT: "No rider took it yet. Keep it ready; we'll assign one.",
    ASSIGNED: "Give the cylinder to this rider, then tap \"Handed to rider\".",
};

// "2026-12-10T14:05:00Z" -> "14:05" (the phone's time zone)
function timeOf(iso: string): string {
    const d = new Date(iso);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function OrderRow({ order, onHandedOver }: { order: VendorOrder; onHandedOver: () => void }) {
    const [sending, setSending] = useState(false);

    function confirmHandover() {
        Alert.alert(
            "Handed to rider?",
            `Only tap this once ${order.rider?.name ?? "the rider"} has the ${order.size} ${order.brand}.`,
            [
                { text: "Not yet", style: "cancel" },
                { text: "Yes, handed over", onPress: () => void handover() },
            ],
        );
    }

    async function handover() {
        setSending(true);
        try {
            await apiFetch(`/vendors/me/orders/${order.id}/handover`, { method: "POST" });
        } catch (err) {
            const code = errorCode(err);
            if (code === "no_rider_yet") Alert.alert("No rider yet", "Wait until a rider accepts, then hand it over.");
            else if (code === "already_handed_over") Alert.alert("Already done", "This order was already handed over.");
            else if (err instanceof ApiError) Alert.alert("Couldn't save", "Something went wrong. Try again.");
            else Alert.alert("No connection", "Couldn't reach the server. Try again.");
        } finally {
            setSending(false);
            onHandedOver();   // reload either way: the list shows what the server has
        }
    }

    function callRider() {
        if (!order.rider) return;
        Linking.openURL(`tel:${order.rider.phone}`).catch(() => Alert.alert("Call rider", order.rider!.phone));
    }

    return (
        <Card style={styles.row}>
            <View style={styles.rowTop}>
                <Text style={styles.product}>{order.size} - {order.brand}</Text>
                <StatusPill label={STATUS_LABELS[order.status] ?? order.status} status={order.status} />
            </View>
            <Text style={styles.meta}>
                {order.orderType === "REFILL" ? "Refill" : "New cylinder"} · {timeOf(order.createdAt)} · You earn {formatKsh(order.earnings)}
            </Text>

            {order.rider ? (
                <Pressable onPress={callRider} style={styles.rider} accessibilityRole="button" accessibilityLabel={`Call rider ${order.rider.name}`}>
                    <View style={styles.riderIcon}>
                        <Ionicons name="bicycle-outline" size={20} color={colors.primary} />
                    </View>
                    <View style={styles.riderText}>
                        <Text style={styles.riderName}>{order.rider.name}</Text>
                        <Text style={styles.meta}>{order.rider.phone}</Text>
                    </View>
                    <Ionicons name="call-outline" size={20} color={colors.primaryDark} />
                </Pressable>
            ) : null}

            {STATUS_HINTS[order.status] ? <Text style={styles.hint}>{STATUS_HINTS[order.status]}</Text> : null}

            {order.status === "ASSIGNED" ? (
                <View style={styles.button}>
                    {sending ? (
                        <ActivityIndicator color={colors.primaryDark} />
                    ) : (
                        <PrimaryButton title="Handed to rider" onPress={confirmHandover} />
                    )}
                </View>
            ) : null}
        </Card>
    );
}

export function OrdersScreen() {
    const { orders, offline, refreshing, reload, pullToRefresh } = useOrders();

    return (
        <SafeAreaView style={styles.safeArea} edges={["top"]}>
            <FlatList
                data={orders ?? []}
                keyExtractor={(o) => o.id}
                contentContainerStyle={styles.content}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pullToRefresh} tintColor={colors.primaryDark} />}
                ListHeaderComponent={
                    <>
                        <Text style={styles.header}>Orders</Text>
                        {offline ? <Text style={styles.offline}>Can't reach the server. Pull down to try again.</Text> : null}
                    </>
                }
                ListEmptyComponent={
                    orders === null ? (
                        offline ? null : <ActivityIndicator color={colors.primaryDark} style={styles.loading} />
                    ) : (
                        <View style={styles.empty}>
                            <Ionicons name="receipt-outline" size={40} color={colors.textMuted} />
                            <Text style={styles.emptyTitle}>No orders yet</Text>
                            <Text style={styles.emptyText}>Orders you accept show here until the rider has them, and for a day after.</Text>
                        </View>
                    )
                }
                renderItem={({ item }) => <OrderRow order={item} onHandedOver={() => void reload()} />}
                ItemSeparatorComponent={() => <View style={styles.separator} />}
            />
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.white },
    content: { padding: spacing[5], paddingBottom: spacing[10], flexGrow: 1 },
    header: { ...type.display, color: colors.textPrimary, marginBottom: spacing[5] },
    offline: { ...type.body, color: colors.error, marginBottom: spacing[4] },
    loading: { marginTop: spacing[10] },
    separator: { height: spacing[4] },
    row: { gap: spacing[2] },
    rowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing[2] },
    product: { ...type.heading, color: colors.textPrimary, flex: 1 },
    meta: { ...type.body, color: colors.textSecondary },
    rider: { flexDirection: "row", alignItems: "center", gap: spacing[3], marginTop: spacing[2], minHeight: 44 },
    riderIcon: { width: 36, height: 36, borderRadius: radius.sm, backgroundColor: colors.primaryTint, alignItems: "center", justifyContent: "center" },
    riderText: { flex: 1 },
    riderName: { ...type.label, color: colors.textPrimary },
    hint: { ...type.body, color: colors.textPrimary, marginTop: spacing[2] },
    button: { marginTop: spacing[3] },
    empty: { alignItems: "center", gap: spacing[2], marginTop: spacing[10], paddingHorizontal: spacing[6] },
    emptyTitle: { ...type.heading, color: colors.textPrimary },
    emptyText: { ...type.body, color: colors.textSecondary, textAlign: "center" },
});

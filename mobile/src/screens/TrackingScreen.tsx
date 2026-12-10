import { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, ActivityIndicator, TextInput, Image, Pressable, Linking } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { api, ApiError } from "../api/client";
import { useLiveEvents } from "../live/liveSocket";
import { Card } from "../components/Card";
import { StatusPill } from "../components/StatusPill";
import { PrimaryButton } from "../components/PrimaryButton";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";


type Props = NativeStackScreenProps<RootStackParamList, "Tracking">;

interface OrderWithRider {
    status: string;
    // Set once the weight is confirmed: the customer reads it out to the rider
    deliveryCode: string | null;
    rider: { name: string; phone: string; photoUrl: string } | null;
    address: { estateName: string; gpsLat: number; gpsLng: number };
}

const STATUS_LABELS: Record<string, string> = {
    ESCROW_HELD: "Payment Confirmed", AWAITING_VENDOR: "Confirming with Shop", NO_VENDOR: "No Shop Available - Refund Coming",
    DISPATCHING: "Finding Rider", DISPATCH_TIMEOUT: "Delayed - Reassigning",
    ASSIGNED: "Rider Assigned", EN_ROUTE: "Out for Delivery", AUDIT_IN_PROGRESS: "Give Rider the Code",
    DELIVERED: "Delivered", PAYOUT_RELEASED: "Delivered", COMPLETED: "Completed",
};

export function TrackingScreen({ route }: Props) {
    const { orderId } = route.params;
    const [order, setOrder] = useState<OrderWithRider | null>(null);
    const [weightInput, setWeightInput] = useState("");
    const [confirming, setConfirming] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // While waiting for the rider, the weight form is hidden behind "Get a new code"
    const [showWeightForm, setShowWeightForm] = useState(false);

    // Numbers each fetch, so an older answer arriving late can't
    // overwrite a newer one
    const latestFetch = useRef(0);

    const fetchOrder = useCallback(async () => {
        const fetchId = ++latestFetch.current;
        try {
            const fresh = await api.get<OrderWithRider>(`/orders/${orderId}`);
            if (fetchId === latestFetch.current) setOrder(fresh);
        } catch {
            // No connection: the next live event (or reconnect) fetches again
        }
    }, [orderId]);

    // Once when the screen opens, then only when the server says this
    // order changed (live updates), or after a reconnect to catch up
    useEffect(() => {
        void fetchOrder();
        return () => {
            latestFetch.current++;   // drop answers still on the way
        };
    }, [fetchOrder]);

    useLiveEvents((event) => {
        if (event.type === "connected") void fetchOrder();
        if (event.type === "order_updated" && event.orderId === orderId) void fetchOrder();
    });

    async function handleConfirmDelivery() {
        const measuredWeight = Number(weightInput);
        if (!measuredWeight || measuredWeight <= 0) {
            setError("Enter the weight shown on the rider's scale");
            return;
        }
        setConfirming(true);
        setError(null);
        try {
            // The answer carries the new code, so it shows straight away
            setOrder(await api.patch<OrderWithRider>(`/orders/${orderId}/confirm-delivery`, { measuredWeight }));
            setShowWeightForm(false);
        } catch (err) {
            setError (err instanceof ApiError ? err.message : "Failed to confirm delivery");
        } finally {
            setConfirming(false);
        }
    }

    if (!order) return <View style={styles.centered}><ActivityIndicator color={colors.primary} size="large" /></View>;

    // The customer has confirmed the weight; the rider still has to type the code
    const waitingForRider = order.status === "AUDIT_IN_PROGRESS";

    return (
        <View style={styles.container}>
            <Card style={styles.statusCard}>
                <Text style={styles.statusLabel}>Order Status</Text>
                <StatusPill label={STATUS_LABELS[order.status] ?? order.status} status={order.status} />
            </Card>

            {order.rider ? (
                <Card>
                    {order.rider.photoUrl ? (
                        <Image source={{ uri: order.rider.photoUrl }} style={styles.riderPhoto} />
                    ) : (
                        <View style={[styles.riderPhoto, styles.riderPhotoPlaceholder]} />
                    )}
                    <View style={{ flex: 1 }}>
                        <Text style={styles.sectionLabel}>Your Rider</Text>
                        <Text style={styles.riderName}>{order.rider.name}</Text>
                    </View>
                    <Pressable>
                        <Text style={styles.contactButtonText}>📞</Text>
                    </Pressable>
                </Card>
            ) : (
                <Card style={styles.riderCard}><Text style={styles.waitingText}>Waiting for a rider to be assigned...</Text></Card>
            )}

            {waitingForRider && order.deliveryCode && (
                <Card style={styles.codeCard}>
                    <Text style={styles.sectionLabel}>Give this code to your rider</Text>
                    {/* Spaced digits are easier to read out; screen readers get them one by one */}
                    <Text style={styles.code} accessibilityLabel={`Delivery code ${order.deliveryCode.split("").join(" ")}`}>
                        {order.deliveryCode}
                    </Text>
                    <Text style={styles.helperText}>Only share it once the cylinder is in front of you. The rider enters it to complete your delivery.</Text>
                    {!showWeightForm && (
                        <Pressable onPress={() => setShowWeightForm(true)} accessibilityRole="button">
                            <Text style={styles.link}>Wrong weight, or the rider says the code is locked? Get a new code</Text>
                        </Pressable>
                    )}
                </Card>
            )}

            {(order.status === "EN_ROUTE" || (waitingForRider && showWeightForm)) && (
                <Card>
                    <Text style={styles.sectionLabel}>{waitingForRider ? "New Code" : "Confirm Delivery"}</Text>
                    <Text style={styles.helperText}>Enter the weight shown on the rider's scale to confirm your delivery.</Text>
                    <TextInput
                      style={styles.weightInput}
                      placeholder="e.g. 24.8"
                      placeholderTextColor={colors.textMuted}
                      keyboardType="decimal-pad"
                      value={weightInput}
                      onChangeText={setWeightInput}
                    />
                    {error ? <Text style={styles.error}>{error}</Text> : null}
                    {confirming ? <ActivityIndicator color={colors.primary} /> : <PrimaryButton title={waitingForRider ? "Get New Code" : "Confirm Delivery"} onPress={handleConfirmDelivery} />}
                </Card>
            )}

            {["DELIVERED", "PAYOUT_RELEASED", "COMPLETED"].includes(order.status) && (
                <Card style={styles.successCard}><Text style={styles.successText}>Delivered ✓</Text></Card>
            )}
            <Card style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <View>
                    <Text style={styles.sectionLabel}>Delivering to</Text>
                    <Text style={styles.sectionLabel}>{order.address.estateName}</Text>
                </View>
                <Pressable onPress={() => Linking.openURL(`geo:${order.address.gpsLat},${order.address.gpsLng}?q=${order.address.gpsLat},${order.address.gpsLng}`)}>
                    <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 13 }}>View on Map</Text>
                </Pressable>
            </Card>

        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.whiteSoft, padding: spacing[5], gap: spacing[4] },
    centered: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.white },
    statusCard: { alignItems: "flex-start", gap: spacing[2] },
    statusLabel: { fontSize: 12, color: colors.textSecondary },
    riderCard: { flexDirection: "row", alignItems: "center", gap: spacing[3] },
    riderPhoto: { width: 48, height: 48, borderRadius: 24 },
    riderPhotoPlaceholder: { backgroundColor: colors.borderLight },
    sectionLabel: { fontSize: 12, color: colors.textSecondary, marginBottom: 2 },
    riderName: { fontSize: 16, fontWeight: "700",color: colors.textPrimary },
    contactButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: `${colors.success}15`, alignItems: "center", justifyContent: "center" },
    contactButtonText: { fontSize: 16 },
    waitingText: { color: colors.textSecondary, fontSize: 13 },
    helperText: { fontSize: 12, color: colors.textSecondary, marginBottom: spacing[3] },
    weightInput: { borderWidth: 1, borderColor: colors.borderLight, borderRadius: radius.md, padding: spacing[3], fontSize: 16, color: colors.textPrimary, marginBottom: spacing[3] },
    error: { color: colors.error, marginBottom: spacing[3], fontSize: 13 },
    successCard: { alignItems: "center" },
    codeCard: { alignItems: "center", gap: spacing[2] },
    code: { fontSize: 44, fontWeight: "800", letterSpacing: 12, color: colors.textPrimary },
    link: { color: colors.primary, fontWeight: "700", fontSize: 13, textAlign: "center" },
    successText: { fontSize: 18, fontWeight: "700", color: colors.success },
});
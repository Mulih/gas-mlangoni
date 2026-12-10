import { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, ActivityIndicator } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { api, ApiError } from "../api/client";
import { useLiveEvents } from "../live/liveSocket";
import { PrimaryButton } from "../components/PrimaryButton";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { Card } from "../components/Card";

type Props = NativeStackScreenProps<RootStackParamList, "Payment">;
type PaymentState = "idle" | "initiating" | "waiting" | "success" | "failed" | "error";

// How long to wait for M-Pesa before offering "Try again"
const PAYMENT_TIMEOUT_MS = 60 * 1000;

export function PaymentScreen({ route, navigation }: Props) {
    const { orderId, totalAmount } = route.params;
    const [state, setState] = useState<PaymentState>("idle");
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    // a ref, not state - this value never needs to trigger a re-render
    // itself, it just needs to survive across renders so cleanup can find it.
    const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    function stopWaiting() {
        if (timeoutRef.current) clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
    }

    useEffect(() => {
        // if this screen is ever left mid-wait, stop the timer - otherwise
        // it fires for a screen nobody's looking at.
        return stopWaiting;
    }, []);

    async function handlePay() {
        setState("initiating");
        setErrorMessage(null);
        try {
            await api.post(`/orders/${orderId}/pay`, {});
            setState("waiting");
            // Daraja's confirmation arrives seconds to tens of seconds later,
            // never instantly, and the sandbox sometimes never sends it. One
            // minute without an answer counts as failed.
            timeoutRef.current = setTimeout(() => {
                timeoutRef.current = null;
                setState("failed");
            }, PAYMENT_TIMEOUT_MS);
            // A payment confirmed before this screen started waiting (fake
            // mode answers at once) sent its message too early: check once
            void checkOrder();
        } catch (err) {
            setState("error");
            setErrorMessage(err instanceof ApiError ? err.message : "Failed to start payment");
        }
    }

    // Asks for the order once and settles the screen if the payment landed
    async function checkOrder() {
        try {
            const order = await api.get<{ status: string }>(`/orders/${orderId}`);
            // The backend asks a shop the moment payment lands, so the order is
            // usually already past ESCROW_HELD. Anything after PLACED means paid.
            const PAID = ["ESCROW_HELD", "AWAITING_VENDOR", "NO_VENDOR", "DISPATCHING", "DISPATCH_TIMEOUT", "ASSIGNED", "EN_ROUTE"];
            if (PAID.includes(order.status)) {
                stopWaiting();
                setState("success");
            } else if (order.status === "CANCELLED" || order.status === "REFUNDED") {
                stopWaiting();
                setState("failed");
            }
            // Still PLACED: keep waiting for the next live message
        } catch {
            // No connection: the reconnect fetches again
        }
    }

    // The server says when the payment lands (order_updated) or fails
    // (payment_failed); after a reconnect we check in case we missed it
    useLiveEvents((event) => {
        if (state !== "waiting") return;
        if (event.type === "payment_failed" && event.orderId === orderId) {
            stopWaiting();
            setState("failed");
            setErrorMessage("The M-Pesa payment was cancelled or didn't go through. You can try again.");
            return;
        }
        if (event.type === "connected" || (event.type === "order_updated" && event.orderId === orderId)) {
            void checkOrder();
        }
    });

    return (
        <View style={styles.container}>
            <Card style={{ alignItems: "center", marginBottom: spacing[8] }}>
              <Text style={styles.amount}>Ksh {totalAmount}</Text>
              <Text style={styles.subtitle}>Total amount due</Text>
            </Card>

            {state === "idle" && <PrimaryButton title="Pay with M-Pesa" onPress={handlePay} />}

            {(state === "initiating" || state === "waiting") && (
                <View style={styles.statusBox}>
                    <ActivityIndicator color={colors.primary} size="large" />
                    <Text style={styles.statusText}>{state === "initiating" ? "sending payment request..." : "Check your phone and enter your M-Pesa PIN"}</Text>
                </View>
            )}

            {state === "success" && (
                <View style={styles.statusBox}>
                    <Text style={styles.successText}>Payment confirmed ✓</Text>
                    <PrimaryButton title="Done" onPress={() => navigation.navigate("Main")} />
                </View>
            )}

            {(state === "failed" || state === "error") && (
                <View style={styles.statusBox}>
                    <Text style={styles.error}>{errorMessage ?? "Payment wasn't confirmed. This can happen with real network delays - you can try again."}</Text>
                    <PrimaryButton title="Try Again" onPress={() => setState("idle")} />
                </View>
            )}
        </View>
    );
}


const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.white, alignItems: "center", justifyContent: "center", padding: spacing[6] },
    amount: { fontSize: 36, fontWeight: "900", "color": colors.textPrimary },
    subtitle: { fontSize: 13, color: colors.textSecondary, marginBottom: spacing[8] },
    statusBox: { alignItems: "center", gap: spacing[4], marginTop: spacing[6] },
    statusText: { fontSize: 14, color: colors.textSecondary, textAlign: "center" },
    successText: { fontSize: 18, fontWeight: "700", color: colors.success },
    error: { fontSize: 14, color: colors.error, textAlign: "center" },
});
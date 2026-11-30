import { useState } from "react";
import { View, Text, TextInput, StyleSheet, Alert, ActivityIndicator } from "react-native";
import { apiFetch, ApiError } from "../api/client";
import { formatKsh } from "../utils/format";
import { PrimaryButton } from "./PrimaryButton";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { fonts, type } from "../theme/typography";

// What POST /riders/me/current-order/complete answers on success
interface CompleteResult {
    orderId: string;
    status: "DELIVERED";
    earnings: number;   // whole shillings, after commission
}

interface Props {
    onCompleted: () => void;   // the screen reloads the current order (it becomes null)
}

// The server's error code -> what the rider should do next
function messageFor(err: unknown): string {
    if (!(err instanceof ApiError)) return "Can't reach the server. Check your connection and try again.";
    const body = (err.body ?? {}) as { error?: string; attemptsLeft?: number };
    switch (body.error) {
        case "invalid_code":
            return `Wrong code. ${body.attemptsLeft ?? 0} ${body.attemptsLeft === 1 ? "try" : "tries"} left.`;
        case "code_locked":
            return "Too many wrong codes. Ask the customer to confirm the weight again for a new code.";
        case "no_code_yet":
            return "The customer hasn't confirmed the weight yet.";
        default:
            return "Couldn't complete the delivery. Try again.";
    }
}

// Shown on the job card once the customer has confirmed the weight:
// the rider types the 4-digit code the customer reads out.
export function DeliveryCodeForm({ onCompleted }: Props) {
    const [code, setCode] = useState("");
    const [sending, setSending] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function submit() {
        setSending(true);
        setError(null);
        try {
            const result = await apiFetch<CompleteResult>("/riders/me/current-order/complete", {
                method: "POST",
                body: { code },
            });
            Alert.alert("Delivered", `Well done. You earned ${formatKsh(result.earnings)} on this job.`);
            onCompleted();
        } catch (err) {
            setError(messageFor(err));
            setCode("");   // a fresh start for the next try
        } finally {
            setSending(false);
        }
    }

    return (
        <View style={styles.wrap}>
            <Text style={styles.label}>Delivery code</Text>
            <Text style={styles.hint}>Ask the customer for the 4-digit code in their app.</Text>
            <TextInput
                style={styles.input}
                value={code}
                // Digits only, at most 4, whatever the keyboard lets through
                onChangeText={(text) => setCode(text.replace(/\D/g, "").slice(0, 4))}
                keyboardType="number-pad"
                maxLength={4}
                placeholder="0000"
                placeholderTextColor={colors.textMuted}
                accessibilityLabel="Delivery code"
                editable={!sending}
            />
            {error ? <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text> : null}
            {sending ? (
                <ActivityIndicator color={colors.white} />
            ) : (
                <PrimaryButton title="Complete delivery" onPress={submit} disabled={code.length !== 4} />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    wrap: { marginTop: spacing[6], gap: spacing[2] },
    label: { ...type.caption, color: colors.textOnDark },
    hint: { ...type.body, color: colors.white },
    // Large, spaced digits: easy to check against what the customer said
    input: {
        backgroundColor: colors.white, borderRadius: radius.md, paddingVertical: spacing[3],
        fontFamily: fonts.bold, fontSize: 28, letterSpacing: 12, textAlign: "center", color: colors.textPrimary,
    },
    // Light red on black: the app's error red is too dark to read on the card
    error: { ...type.body, color: colors.primaryTint },
});

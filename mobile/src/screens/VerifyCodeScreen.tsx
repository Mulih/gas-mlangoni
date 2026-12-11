import { useEffect, useState } from "react";
import { View, Text, StyleSheet, ActivityIndicator, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { useCustomer } from "../context/CustomerContext";
import { authErrorMessage } from "../auth/errors";
import { OtpInput, OTP_LENGTH } from "../components/OtpInput";
import { dark } from "../theme/dark";
import { spacing } from "../theme/spacing";
import { fonts, type } from "../theme/typography";

type Props = NativeStackScreenProps<RootStackParamList, "VerifyCode">;

// "+254712345678" -> "+254 712 345 678", easier to check at a glance
function formatPhone(phone: string): string {
    return phone.replace(/^(\+254)(\d{3})(\d{3})(\d{3})$/, "$1 $2 $3 $4");
}

export function VerifyCodeScreen({ route, navigation }: Props) {
    const { phone, google } = route.params;   // google: set when the customer came through "Continue with Google"
    const { verifyCode, requestCode } = useCustomer();
    const [code, setCode] = useState("");
    const [busy, setBusy] = useState(false);                       // true while the code is being checked
    const [error, setError] = useState<string | null>(null);
    const [secondsLeft, setSecondsLeft] = useState(route.params.retryAfterSec);   // until "Resend" is allowed

    // Count down one second at a time. The effect re-runs each time secondsLeft changes
    // and stops scheduling at zero; the cleanup cancels the timer if the screen closes first.
    useEffect(() => {
        if (secondsLeft <= 0) return;
        const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
        return () => clearTimeout(timer);
    }, [secondsLeft]);

    async function submit(fullCode: string) {
        setBusy(true);
        setError(null);
        try {
            // Success swaps the whole navigator to the signed-in app, so there's nothing to do after this.
            await verifyCode(phone, fullCode, google);
        } catch (err) {
            setError(authErrorMessage(err));
            setCode("");       // start again with empty boxes
            setBusy(false);    // only on failure: on success this screen is already gone
        }
    }

    function handleChange(next: string) {
        setCode(next);
        if (error) setError(null);                       // typing again clears the old message
        if (next.length === OTP_LENGTH) submit(next);    // no button: the 6th digit submits
    }

    async function handleResend() {
        setError(null);
        setCode("");
        try {
            setSecondsLeft(await requestCode(phone));    // a new code makes the old one useless
        } catch (err) {
            setError(authErrorMessage(err));
        }
    }

    return (
        <SafeAreaView style={styles.safeArea}>
            <StatusBar style="light" />
            <View style={styles.content}>
                {/* Back to the phone screen, which still has the number typed */}
                <Pressable onPress={() => navigation.goBack()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back" style={styles.back}>
                    <Ionicons name="arrow-back" size={24} color={dark.text} />
                </Pressable>

                <Text style={styles.title} accessibilityRole="header">Enter the code we sent you.</Text>
                <View style={styles.numberRow}>
                    <Text style={styles.body}>
                        Sent by SMS to <Text style={styles.phone}>{formatPhone(phone)}</Text>
                    </Text>
                    <Text style={styles.link} accessibilityRole="link" onPress={() => navigation.goBack()}>
                        Change
                    </Text>
                </View>

                <OtpInput value={code} onChange={handleChange} disabled={busy} hasError={!!error} />

                {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}

                {busy ? (
                    <ActivityIndicator color={dark.text} style={styles.footer} />
                ) : secondsLeft > 0 ? (
                    <Text style={[styles.footer, styles.muted]}>Resend code in {secondsLeft}s</Text>
                ) : (
                    <Text style={[styles.footer, styles.link]} accessibilityRole="button" onPress={handleResend}>
                        Resend code
                    </Text>
                )}
            </View>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: dark.page },
    content: { flex: 1, paddingHorizontal: spacing[6], paddingTop: spacing[3] },
    back: { width: 44, height: 44, justifyContent: "center", marginLeft: -spacing[1], marginBottom: spacing[6] },
    title: { fontFamily: fonts.extraBold, fontSize: 32, lineHeight: 36, letterSpacing: -0.8, color: dark.text },
    numberRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing[3], marginTop: spacing[3], marginBottom: spacing[7] },
    body: { ...type.body, fontSize: 16, lineHeight: 24, color: dark.textDim, flex: 1 },
    phone: { fontFamily: fonts.semiBold, color: dark.text },
    link: { fontFamily: fonts.bold, fontSize: 15, color: dark.text, textDecorationLine: "underline" },
    error: { ...type.label, color: dark.error, marginTop: spacing[4] },
    footer: { marginTop: spacing[6], alignSelf: "flex-start" },
    muted: { ...type.body, fontSize: 15, color: dark.textDim },
});

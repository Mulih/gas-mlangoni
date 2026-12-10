import { useEffect, useState } from "react";
import { View, Text, StyleSheet, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth, type ShopDetails } from "../auth/AuthContext";
import { authErrorMessage } from "../auth/errors";
import { OtpInput, OTP_LENGTH } from "../components/OtpInput";
import { StepHeader } from "../components/StepHeader";
import { formatPhone } from "../utils/phone";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { fonts, type } from "../theme/typography";

interface Props {
    details: ShopDetails;    // already checked by the form
    retryAfterSec: number;   // seconds until another code may be sent
    onBack: () => void;      // "Change": back to the form, which still has what was typed
}

// Sign-up, step 2: prove the payout number is really the shop's, since money goes to it.
// Not a navigation screen; RegisterShopScreen shows it once the SMS has been sent.
export function ConfirmPhoneScreen({ details, retryAfterSec, onBack }: Props) {
    const { completeProfile, requestPhoneCode } = useAuth();
    const [code, setCode] = useState("");
    const [busy, setBusy] = useState(false);                       // true while the code is being checked
    const [error, setError] = useState<string | null>(null);
    const [secondsLeft, setSecondsLeft] = useState(retryAfterSec); // until "Resend" is allowed

    // Count down one second at a time; the cleanup cancels the timer if the screen closes first
    useEffect(() => {
        if (secondsLeft <= 0) return;
        const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
        return () => clearTimeout(timer);
    }, [secondsLeft]);

    async function submit(fullCode: string) {
        setBusy(true);
        setError(null);
        try {
            // Success creates the shop and moves the whole app to Waiting
            await completeProfile(details, fullCode);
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
            setSecondsLeft(await requestPhoneCode(details.payoutPhone));   // a new code makes the old one useless
        } catch (err) {
            setError(authErrorMessage(err));
        }
    }

    return (
        <SafeAreaView style={styles.safeArea}>
            <View style={styles.content}>
                <StepHeader
                    step={2}
                    total={2}
                    title="Confirm your M-Pesa number"
                    subtitle="Payouts only go to a number we've checked is yours."
                />

                {/* The number, with a way back to fix a typo */}
                <View style={styles.numberRow}>
                    <Text style={styles.body}>
                        Code sent to <Text style={styles.phone}>{formatPhone(details.payoutPhone)}</Text>
                    </Text>
                    <Text style={styles.link} accessibilityRole="link" onPress={busy ? undefined : onBack}>
                        Change
                    </Text>
                </View>

                <OtpInput value={code} onChange={handleChange} disabled={busy} hasError={!!error} />

                {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}

                {busy ? (
                    <ActivityIndicator color={colors.primary} style={styles.footer} />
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
    safeArea: { flex: 1, backgroundColor: colors.white },
    content: { flex: 1, padding: spacing[5], paddingTop: spacing[6] },
    numberRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing[7], marginBottom: spacing[4] },
    body: { ...type.body, fontSize: 15, color: colors.textSecondary, flex: 1 },
    phone: { fontFamily: fonts.semiBold, color: colors.textPrimary },
    link: { fontFamily: fonts.bold, color: colors.primaryDark },
    error: { ...type.label, color: colors.error, marginTop: spacing[4] },
    footer: { marginTop: spacing[6], alignSelf: "flex-start" },
    muted: { ...type.body, color: colors.textSecondary },
});

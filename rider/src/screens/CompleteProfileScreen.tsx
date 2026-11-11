import { useState } from "react";
import { View, Text, TextInput, Pressable, StyleSheet, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../auth/AuthContext";
import { authErrorMessage, errorCode } from "../auth/errors";
import { ConfirmPhoneScreen } from "./ConfirmPhoneScreen";
import { PrimaryButton } from "../components/PrimaryButton";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { type } from "../theme/typography";

const PHONE_HINT = "Enter a valid Safaricom or Airtel number, like 0712 345 678.";

// Accepts the ways people really type a Kenyan number ("0712 345 678", "712345678",
// "+254 712 345 678") and returns +254XXXXXXXXX, or null if it can't be one.
// The backend checks again; this just saves a round trip and gives one form to display.
function toKenyanPhone(input: string): string | null {
    const digits = input.replace(/\D/g, "").replace(/^(254|0)/, "");
    return /^[17]\d{8}$/.test(digits) ? `+254${digits}` : null;
}

export function CompleteProfileScreen() {
    const { requestPhoneCode, googleName, signOut } = useAuth();
    const [name, setName] = useState(googleName ?? "");                 // from the Google account; still editable
    const [phone, setPhone] = useState("+254");                          // pre-filled country code
    const [nameError, setNameError] = useState<string | null>(null);    // shown under the name field
    const [phoneError, setPhoneError] = useState<string | null>(null);  // shown under the phone field
    const [formError, setFormError] = useState<string | null>(null);    // shown above the button
    const [busy, setBusy] = useState(false);
    // Set once the SMS has gone out: what the code step needs. null = still on the form.
    const [pending, setPending] = useState<{ name: string; phone: string; retryAfterSec: number } | null>(null);

    async function handleSubmit() {
        const cleanName = name.trim();                                   // "  Peter " -> "Peter"
        const fullPhone = toKenyanPhone(phone);
        setNameError(cleanName ? null : "Enter your name");              // check both fields before sending
        setPhoneError(fullPhone ? null : PHONE_HINT);
        setFormError(null);
        if (!cleanName || !fullPhone) return;                            // don't send a form we know is wrong

        setBusy(true);
        try {
            const retryAfterSec = await requestPhoneCode(fullPhone);     // texts the code
            setPending({ name: cleanName, phone: fullPhone, retryAfterSec });
        } catch (err) {
            // A problem with the number belongs under the phone field; anything else above the button
            if (errorCode(err) === "invalid_phone") setPhoneError(PHONE_HINT);
            else setFormError(authErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    // The form stays mounted in memory (this component), so "Change" comes back to what was typed
    if (pending) {
        return <ConfirmPhoneScreen {...pending} onBack={() => setPending(null)} />;
    }

    return (
        <SafeAreaView style={styles.safeArea}>
            {/* handled: tapping the button while the keyboard is open still works */}
            <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
                <Text style={styles.title} accessibilityRole="header">Complete your profile</Text>
                <Text style={styles.body}>Customers see your name, and we pay you on this M-Pesa number.</Text>

                <Text style={styles.label}>Full name</Text>
                <TextInput
                    value={name}
                    onChangeText={setName}
                    style={[styles.input, nameError && styles.inputError]}
                    autoComplete="name"
                    textContentType="name"
                    maxLength={60}                       // same limit as the backend
                    accessibilityLabel="Full name"
                    editable={!busy}
                />
                {nameError ? <Text style={styles.fieldError}>{nameError}</Text> : null}

                <Text style={styles.label}>M-Pesa phone number</Text>
                <TextInput
                    value={phone}
                    onChangeText={setPhone}
                    style={[styles.input, phoneError && styles.inputError]}
                    keyboardType="phone-pad"
                    autoComplete="tel"
                    textContentType="telephoneNumber"
                    accessibilityLabel="M-Pesa phone number"
                    editable={!busy}
                />
                {phoneError ? (
                    <Text style={styles.fieldError}>{phoneError}</Text>
                ) : (
                    <Text style={styles.fieldHint}>We'll text a code to confirm it's yours.</Text>
                )}

                {formError ? (
                    <Text style={styles.formError} accessibilityRole="alert">{formError}</Text>
                ) : null}

                <View style={styles.button}>
                    <PrimaryButton title={busy ? "Sending…" : "Send code"} onPress={handleSubmit} disabled={busy} />
                </View>

                {/* escape hatch if they picked the wrong Google account */}
                <Pressable onPress={() => void signOut()} accessibilityRole="button" style={styles.link} hitSlop={8}>
                    <Text style={styles.linkText}>Use a different Google account</Text>
                </Pressable>
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.white },
    content: { padding: spacing[6], paddingTop: spacing[10] },
    title: { ...type.title, color: colors.textPrimary, marginBottom: spacing[2] },
    body: { ...type.body, color: colors.textSecondary, marginBottom: spacing[6] },
    label: { ...type.label, color: colors.textPrimary, marginBottom: spacing[2], marginTop: spacing[4] },
    input: {
        ...type.body,
        fontSize: 16,                        // 16+ also stops iOS zooming in on focus
        minHeight: 48,                       // comfortable tap target
        borderWidth: 1,
        borderColor: colors.borderLight,
        borderRadius: radius.md,
        paddingHorizontal: spacing[4],
        color: colors.textPrimary,
    },
    inputError: { borderColor: colors.error },                                  // red border on a field with an error
    fieldError: { ...type.caption, color: colors.error, marginTop: spacing[1] },
    fieldHint: { ...type.caption, color: colors.textMuted, marginTop: spacing[1] },
    formError: { ...type.label, color: colors.error, marginTop: spacing[5] },
    button: { marginTop: spacing[6] },
    link: { alignSelf: "center", marginTop: spacing[5], minHeight: 44, justifyContent: "center" },
    linkText: { ...type.label, color: colors.primaryDark },                    // darker red passes contrast
});

import { useState } from "react";
import { View, Text, TextInput, Pressable, StyleSheet, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../auth/AuthContext";
import { ApiError } from "../api/client";
import { PrimaryButton } from "../components/PrimaryButton";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { type } from "../theme/typography";

const PHONE_PATTERN = /^\+254\d{9}$/;                          // same rule as the backend, checked here first
const PHONE_HINT = "Enter your number as +2547XXXXXXXX";      // exact copy from the spec
const PHONE_TAKEN = "This phone number is already registered.";
const NO_CONNECTION = "No connection. Check your internet and try again.";

export function CompleteProfileScreen() {
    const { completeProfile, signOut } = useAuth();
    const [name, setName] = useState("");
    const [phone, setPhone] = useState("+254");                          // pre-filled country code
    const [nameError, setNameError] = useState<string | null>(null);    // shown under the name field
    const [phoneError, setPhoneError] = useState<string | null>(null);  // shown under the phone field
    const [formError, setFormError] = useState<string | null>(null);    // shown above the button
    const [busy, setBusy] = useState(false);

    async function handleSubmit() {
        const cleanName = name.trim();                                   // "  Peter " -> "Peter"
        const cleanPhone = phone.replace(/\s/g, "");                     // allow "+254 712 345 678" while typing
        setNameError(cleanName ? null : "Enter your name");              // check both fields before sending
        setPhoneError(PHONE_PATTERN.test(cleanPhone) ? null : PHONE_HINT);
        setFormError(null);
        if (!cleanName || !PHONE_PATTERN.test(cleanPhone)) return;       // don't send a form we know is wrong

        setBusy(true);
        try {
            await completeProfile(cleanName, cleanPhone);                // success moves the app to Waiting
        } catch (err) {
            if (err instanceof ApiError) {
                const code = (err.body as { error?: string } | null)?.error;     // the backend's error word
                if (err.status === 409 && code === "phone already registered") setPhoneError(PHONE_TAKEN);
                else if (err.status === 400) setPhoneError(PHONE_HINT);
                else setFormError("Something went wrong. Try again.");          // e.g. already signed up
            } else {
                setFormError(NO_CONNECTION);                             // no answer at all: the network
            }
        } finally {
            setBusy(false);
        }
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
                {phoneError ? <Text style={styles.fieldError}>{phoneError}</Text> : null}

                {formError ? (
                    <Text style={styles.formError} accessibilityRole="alert">{formError}</Text>
                ) : null}

                <View style={styles.button}>
                    <PrimaryButton title={busy ? "Sending…" : "Send for approval"} onPress={handleSubmit} disabled={busy} />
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
    formError: { ...type.label, color: colors.error, marginTop: spacing[5] },
    button: { marginTop: spacing[6] },
    link: { alignSelf: "center", marginTop: spacing[5], minHeight: 44, justifyContent: "center" },
    linkText: { ...type.label, color: colors.primaryDark },                    // darker red passes contrast
});
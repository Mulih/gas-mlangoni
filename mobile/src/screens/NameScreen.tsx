import { useState } from "react";
import { View, Text, TextInput, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useCustomer } from "../context/CustomerContext";
import { ApiError } from "../api/client";
import { PrimaryButton } from "../components/PrimaryButton";
import { colors } from "../theme/colors";
import { radius } from "../theme/radius";
import { spacing } from "../theme/spacing";
import { fonts, type } from "../theme/typography";

// Shown once, right after a new customer's first sign-in (their name is still null).
// Saving the name updates the customer in context, and App.tsx then shows the main app.
export function NameScreen() {
    const { saveName } = useCustomer();
    const [name, setName] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function handleContinue() {
        const trimmed = name.trim();
        if (!trimmed) {
            setError("Please enter your name.");
            return;
        }
        setBusy(true);
        setError(null);
        try {
            await saveName(trimmed);
        } catch (err) {
            setError(err instanceof ApiError ? "Couldn't save your name. Please try again." : "No connection. Check your internet and try again.");
            setBusy(false);   // only on failure: on success this screen is already gone
        }
    }

    return (
        <SafeAreaView style={styles.safeArea}>
            <View style={styles.content}>
                <Text style={styles.title} accessibilityRole="header">What should we call you?</Text>
                <Text style={styles.body}>Your rider will see this name on your orders.</Text>

                <TextInput
                    style={styles.input}
                    placeholder="Your name"
                    placeholderTextColor={colors.textMuted}
                    value={name}
                    onChangeText={setName}
                    onSubmitEditing={handleContinue}
                    autoFocus
                    autoCapitalize="words"
                    autoComplete="name"
                    textContentType="name"
                    maxLength={60}
                    editable={!busy}
                    accessibilityLabel="Your name"
                />

                {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}

                <PrimaryButton title={busy ? "Saving…" : "Continue"} onPress={handleContinue} disabled={busy} />
            </View>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.white },
    content: { flex: 1, paddingHorizontal: spacing[6], paddingTop: spacing[10] },
    title: { ...type.title, color: colors.textPrimary, marginBottom: spacing[2] },
    body: { ...type.body, color: colors.textSecondary, marginBottom: spacing[6] },
    input: {
        minHeight: 52,
        borderWidth: 1,
        borderColor: colors.borderLight,
        borderRadius: radius.md,
        paddingHorizontal: spacing[4],
        marginBottom: spacing[4],
        fontFamily: fonts.medium,
        fontSize: 16,
        color: colors.textPrimary,
    },
    error: { ...type.label, color: colors.error, marginBottom: spacing[4] },
});

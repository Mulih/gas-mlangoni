import { useState } from "react";
import { View, Text, TextInput, StyleSheet, Pressable, ActivityIndicator, KeyboardAvoidingView, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useCustomer } from "../context/CustomerContext";
import { ApiError } from "../api/client";
import { dark } from "../theme/dark";
import { colors } from "../theme/colors";
import { radius } from "../theme/radius";
import { spacing } from "../theme/spacing";
import { fonts, type } from "../theme/typography";

// Shown once, right after a new customer's first sign-in (their name is still null).
// Saving the name updates the customer in context, and App.tsx then shows the main app.
export function NameScreen() {
    const { saveName } = useCustomer();
    const [name, setName] = useState("");
    const [focused, setFocused] = useState(false);   // brightens the field's border while typing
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
            <StatusBar style="light" />
            {/* Keeps the button above the keyboard on iOS; Android resizes by itself */}
            <KeyboardAvoidingView style={styles.content} behavior={Platform.OS === "ios" ? "padding" : undefined}>
                <Text style={styles.title} accessibilityRole="header">What should we call you?</Text>
                <Text style={styles.body}>Your rider sees this name on your orders.</Text>

                <TextInput
                    style={[styles.input, focused && styles.inputFocused, !!error && styles.inputError]}
                    placeholder="Your name"
                    placeholderTextColor={dark.placeholder}
                    value={name}
                    onChangeText={(text) => {
                        setName(text);
                        if (error) setError(null);
                    }}
                    onFocus={() => setFocused(true)}
                    onBlur={() => setFocused(false)}
                    onSubmitEditing={handleContinue}
                    autoFocus
                    autoCapitalize="words"
                    autoComplete="name"
                    textContentType="name"
                    maxLength={60}
                    editable={!busy}
                    accessibilityLabel="Your name"
                    selectionColor={dark.text}
                />

                {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}

                {/* Pushed to the bottom, where the thumb is; white like every main button in the sign-in flow */}
                <Pressable
                    onPress={handleContinue}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityLabel="Continue"
                    accessibilityState={{ disabled: busy }}
                    style={({ pressed }) => [styles.primary, pressed && styles.pressed, busy && styles.dimmed]}
                >
                    {busy ? <ActivityIndicator color={colors.black} /> : <Text style={styles.primaryText}>Continue</Text>}
                </Pressable>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: dark.page },
    content: { flex: 1, paddingHorizontal: spacing[6], paddingTop: spacing[12], paddingBottom: spacing[5] },
    title: { fontFamily: fonts.extraBold, fontSize: 32, lineHeight: 36, letterSpacing: -0.8, color: dark.text },
    body: { ...type.body, fontSize: 16, lineHeight: 24, color: dark.textDim, marginTop: spacing[3], marginBottom: spacing[7] },
    // 16+ also stops iOS zooming in on focus
    input: {
        minHeight: 56,
        borderWidth: 1,
        borderColor: dark.fieldLine,
        borderRadius: radius.md,
        backgroundColor: dark.field,
        paddingHorizontal: spacing[4],
        fontFamily: fonts.semiBold,
        fontSize: 17,
        color: dark.text,
    },
    inputFocused: { borderColor: dark.text },
    inputError: { borderColor: dark.error },
    error: { ...type.label, color: dark.error, marginTop: spacing[2] },
    primary: { minHeight: 56, borderRadius: radius.md, backgroundColor: colors.white, alignItems: "center", justifyContent: "center", marginTop: "auto" },
    primaryText: { fontFamily: fonts.bold, fontSize: 16, color: colors.black },
    pressed: { opacity: 0.85 },
    dimmed: { opacity: 0.6 },
});

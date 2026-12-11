import { useState } from "react";
import { View, Text, StyleSheet, Pressable, ActivityIndicator, KeyboardAvoidingView, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { useCustomer } from "../context/CustomerContext";
import { authErrorMessage } from "../auth/errors";
import { PhoneField, toKenyanPhone, PHONE_HINT } from "../components/PhoneField";
import { dark } from "../theme/dark";
import { colors } from "../theme/colors";
import { radius } from "../theme/radius";
import { spacing } from "../theme/spacing";
import { fonts, type } from "../theme/typography";

type Props = NativeStackScreenProps<RootStackParamList, "AddPhone">;

// A new customer who chose Google: before an account exists, they add and
// verify a phone number, because orders and M-Pesa payments run on it. If
// the number already has an account, the Google account is linked to it.
export function AddPhoneScreen({ route, navigation }: Props) {
    const { google } = route.params;
    const { requestCode } = useCustomer();
    const [phone, setPhone] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function handleContinue() {
        const fullPhone = toKenyanPhone(phone);
        if (!fullPhone) {
            setError(PHONE_HINT);
            return;
        }
        setBusy(true);
        setError(null);
        try {
            const retryAfterSec = await requestCode(fullPhone);
            navigation.navigate("VerifyCode", { phone: fullPhone, retryAfterSec, google });
        } catch (err) {
            setError(authErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <SafeAreaView style={styles.safeArea}>
            <StatusBar style="light" />
            {/* Keeps the button above the keyboard on iOS; Android resizes by itself */}
            <KeyboardAvoidingView style={styles.content} behavior={Platform.OS === "ios" ? "padding" : undefined}>
                <Pressable onPress={() => navigation.goBack()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back" style={styles.back}>
                    <Ionicons name="arrow-back" size={24} color={dark.text} />
                </Pressable>

                {/* Which Google account they chose, so a wrong pick is easy to spot */}
                <View style={styles.account}>
                    <Ionicons name="logo-google" size={14} color={dark.text} />
                    <Text style={styles.accountText} numberOfLines={1}>{google.email}</Text>
                </View>

                <Text style={styles.title} accessibilityRole="header">Add your phone number.</Text>
                <Text style={styles.body}>Your orders and M-Pesa payments use it. We'll text you a code to confirm it's yours.</Text>

                <PhoneField
                    value={phone}
                    onChange={(text) => {
                        setPhone(text);
                        if (error) setError(null);
                    }}
                    onSubmit={handleContinue}
                    disabled={busy}
                    hasError={!!error}
                    autoFocus
                />
                {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}

                <Pressable
                    onPress={handleContinue}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityLabel="Send code"
                    accessibilityState={{ disabled: busy }}
                    style={({ pressed }) => [styles.primary, pressed && styles.pressed, busy && styles.dimmed]}
                >
                    {busy ? <ActivityIndicator color={colors.black} /> : <Text style={styles.primaryText}>Send code</Text>}
                </Pressable>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: dark.page },
    content: { flex: 1, paddingHorizontal: spacing[6], paddingTop: spacing[3], paddingBottom: spacing[5] },
    back: { width: 44, height: 44, justifyContent: "center", marginLeft: -spacing[1], marginBottom: spacing[5] },
    account: { flexDirection: "row", alignItems: "center", gap: spacing[2], alignSelf: "flex-start", maxWidth: "100%", paddingHorizontal: spacing[3], paddingVertical: 6, borderRadius: radius.pill, borderWidth: 1, borderColor: dark.fieldLine, marginBottom: spacing[4] },
    accountText: { ...type.caption, fontSize: 13, color: dark.text, flexShrink: 1 },
    title: { fontFamily: fonts.extraBold, fontSize: 32, lineHeight: 36, letterSpacing: -0.8, color: dark.text },
    body: { ...type.body, fontSize: 16, lineHeight: 24, color: dark.textDim, marginTop: spacing[3], marginBottom: spacing[7] },
    error: { ...type.label, color: dark.error, marginTop: spacing[2] },
    primary: { minHeight: 56, borderRadius: radius.md, backgroundColor: colors.white, alignItems: "center", justifyContent: "center", marginTop: "auto" },
    primaryText: { fontFamily: fonts.bold, fontSize: 16, color: colors.black },
    pressed: { opacity: 0.85 },
    dimmed: { opacity: 0.6 },
});

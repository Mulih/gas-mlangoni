import { useState } from "react";
import { View, Text, TextInput, Image, StyleSheet, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";   // keeps content below the status bar
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { useCustomer } from "../context/CustomerContext";
import { authErrorMessage } from "../auth/errors";
import { PrimaryButton } from "../components/PrimaryButton";
import { GoogleButton } from "../components/GoogleButton";
import { colors } from "../theme/colors";
import { radius } from "../theme/radius";
import { spacing } from "../theme/spacing";
import { fonts, type } from "../theme/typography";

type Props = NativeStackScreenProps<RootStackParamList, "SignIn">;

// Stand-in for the parts that aren't built yet.
function comingSoon(title: string) {
    Alert.alert(title, "This is coming soon.");
}

// Turns whatever was typed ("0712 345 678", "712345678", "+254712345678") into +254XXXXXXXXX,
// or null if it isn't a Kenyan mobile number. The server checks again; this just saves a round trip.
function toKenyanPhone(input: string): string | null {
    const digits = input.replace(/\D/g, "").replace(/^(254|0)/, "");
    return /^[17]\d{8}$/.test(digits) ? `+254${digits}` : null;
}

export function SignInScreen({ navigation }: Props) {
    const { requestCode } = useCustomer();
    const [phone, setPhone] = useState("");
    const [busy, setBusy] = useState(false);                // true while the SMS is being requested
    const [error, setError] = useState<string | null>(null);

    async function handleContinue() {
        const fullPhone = toKenyanPhone(phone);
        if (!fullPhone) {
            setError("Enter a valid Safaricom or Airtel number, like 712 345 678.");
            return;
        }
        setBusy(true);
        setError(null);
        try {
            const retryAfterSec = await requestCode(fullPhone);
            navigation.navigate("VerifyCode", { phone: fullPhone, retryAfterSec });
        } catch (err) {
            setError(authErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <SafeAreaView style={styles.safeArea}>
            <View style={styles.content}>
                <Image
                    source={require("../../assets/brand/logo.jpeg")}
                    style={styles.logo}
                    resizeMode="contain"
                    accessibilityLabel="Gas Mlangoni"
                />

                <Text style={styles.title} accessibilityRole="header">Enter your phone number</Text>
                <Text style={styles.body}>We'll text you a code to sign in.</Text>

                <View style={styles.phoneRow}>
                    <View style={styles.prefix}>
                        <Text style={styles.prefixText}>+254</Text>
                    </View>
                    <TextInput
                        style={styles.input}
                        placeholder="712 345 678"
                        placeholderTextColor={colors.textMuted}
                        keyboardType="phone-pad"
                        textContentType="telephoneNumber"
                        autoComplete="tel"
                        value={phone}
                        onChangeText={setPhone}
                        onSubmitEditing={handleContinue}
                        editable={!busy}
                        accessibilityLabel="Phone number"
                    />
                </View>

                {/* announced by screen readers when it appears */}
                {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}

                <PrimaryButton title={busy ? "Sending code…" : "Continue"} onPress={handleContinue} disabled={busy} />

                <View style={styles.dividerRow}>
                    <View style={styles.dividerLine} />
                    <Text style={styles.dividerText}>or</Text>
                    <View style={styles.dividerLine} />
                </View>

                {/* Google sign-in for customers needs a development build and its backend route; stubbed until then. */}
                <GoogleButton onPress={() => comingSoon("Continue with Google")} disabled={busy} />
            </View>

            {/* Pinned to the bottom, outside content. The links are placeholders for now. */}
            <Text style={styles.terms}>
                By continuing you agree to our{" "}
                <Text style={styles.termsLink} accessibilityRole="link" onPress={() => comingSoon("Terms of Service")}>
                    Terms
                </Text>
                {" "}and{" "}
                <Text style={styles.termsLink} accessibilityRole="link" onPress={() => comingSoon("Privacy Policy")}>
                    Privacy{" "}Policy
                </Text>
            </Text>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.white },

    // Top-aligned, so the keyboard never covers the field or the button.
    // flex: 1 fills the space, which pushes the terms line to the bottom.
    content: { flex: 1, paddingHorizontal: spacing[6], paddingTop: spacing[4] },

    // Compact logo at the top, in logo.jpeg's 2:1 shape (1280 x 640).
    logo: { width: 200, height: 100, alignSelf: "center" },

    title: { ...type.title, color: colors.textPrimary, marginTop: spacing[4], marginBottom: spacing[2] },
    body: { ...type.body, color: colors.textSecondary, marginBottom: spacing[6] },

    phoneRow: { flexDirection: "row", gap: spacing[2], marginBottom: spacing[4] },
    prefix: {
        minHeight: 52,
        paddingHorizontal: spacing[4],
        borderRadius: radius.md,
        backgroundColor: colors.whiteSoft,
        justifyContent: "center",
    },
    prefixText: { fontFamily: fonts.semiBold, fontSize: 16, color: colors.textPrimary },
    input: {
        flex: 1,
        minHeight: 52,
        borderWidth: 1,
        borderColor: colors.borderLight,
        borderRadius: radius.md,
        paddingHorizontal: spacing[4],
        fontFamily: fonts.medium,
        fontSize: 16,
        color: colors.textPrimary,
    },
    error: { ...type.label, color: colors.error, marginBottom: spacing[4] },

    dividerRow: { flexDirection: "row", alignItems: "center", gap: spacing[3], marginVertical: spacing[5] },
    dividerLine: { flex: 1, height: 1, backgroundColor: colors.borderLight },
    dividerText: { ...type.body, color: colors.textSecondary },

    // Grey #666, not the lighter #999: #999 on white is too faint to pass contrast rules
    terms: {
        ...type.caption,
        color: colors.textSecondary,
        textAlign: "center",
        paddingHorizontal: spacing[6],
        paddingBottom: spacing[4],
    },
    termsLink: { fontFamily: fonts.semiBold, color: colors.textPrimary },
});

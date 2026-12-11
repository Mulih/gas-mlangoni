import { useState } from "react";
import {
    View, Text, TextInput, Image, Pressable, StyleSheet, Alert, ScrollView,
    KeyboardAvoidingView, Platform, ActivityIndicator, useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";   // room for the status bar and home bar
import { StatusBar } from "expo-status-bar";                           // light icons on the dark page
import { LinearGradient } from "expo-linear-gradient";                 // fades the photo into the page
import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { useCustomer } from "../context/CustomerContext";
import { authErrorMessage } from "../auth/errors";
import { colors } from "../theme/colors";
import { dark } from "../theme/dark";
import { radius } from "../theme/radius";
import { spacing } from "../theme/spacing";
import { fonts, type } from "../theme/typography";

type Props = NativeStackScreenProps<RootStackParamList, "SignIn">;

// The shared dark sign-in colours (the same as the rider and vendor sign-in)
const PAGE = dark.page;
const TEXT_DIM = dark.textDim;
const FIELD = dark.field;
const FIELD_LINE = dark.fieldLine;
const ERROR_ON_DARK = dark.error;

// Stand-in for the parts that aren't built yet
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
    const { width } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const [phone, setPhone] = useState("");
    const [focused, setFocused] = useState(false);              // brightens the field's border while typing
    const [busy, setBusy] = useState(false);                    // true while the SMS is being requested
    const [error, setError] = useState<string | null>(null);
    const photoHeight = width * 0.86;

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
        <View style={styles.root}>
            <StatusBar style="light" />
            {/* Keeps the field and button above the keyboard on iOS; Android resizes by itself */}
            <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
                <ScrollView
                    contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + spacing[5] }]}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                    bounces={false}
                >
                    {/* The doorstep photo from the first onboarding slide, faded into the
                        page at the bottom. Decorative, so screen readers skip it. */}
                    <View style={{ width, height: photoHeight }}>
                        <Image source={require("../../assets/onboarding/welcome.jpeg")} style={{ width, height: photoHeight }} resizeMode="cover" accessible={false} />
                        <LinearGradient colors={["rgba(0,0,0,0.7)", "rgba(0,0,0,0)"]} style={[styles.fadeTop, { width }]} pointerEvents="none" />
                        <LinearGradient
                            colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.85)", PAGE]}
                            locations={[0, 0.6, 1]}
                            style={[styles.fadeBottom, { width, top: photoHeight * 0.45, height: photoHeight * 0.55 + 1 }]}
                            pointerEvents="none"
                        />
                        <Image
                            source={require("../../assets/brand/logo-on-dark.png")}
                            style={[styles.logo, { top: insets.top + spacing[3] }]}
                            resizeMode="contain"
                            accessibilityLabel="Gas Mlangoni"
                        />
                    </View>

                    {/* Pulled up into the photo's black bottom, so the two read as one */}
                    <View style={[styles.body, { marginTop: -photoHeight * 0.16 }]}>
                        <Text style={styles.title} accessibilityRole="header">Gas at your door, weighed in front of you.</Text>
                        <Text style={styles.lead}>Enter your phone number. We'll text you a code to sign in.</Text>

                        <View style={[styles.phoneRow, focused && styles.phoneRowFocused, !!error && styles.phoneRowError]}>
                            <Text style={styles.prefix}>+254</Text>
                            <TextInput
                                style={styles.input}
                                placeholder="712 345 678"
                                placeholderTextColor={dark.placeholder}
                                keyboardType="phone-pad"
                                textContentType="telephoneNumber"
                                autoComplete="tel"
                                value={phone}
                                onChangeText={(text) => {
                                    setPhone(text);
                                    if (error) setError(null);          // typing again clears the old message
                                }}
                                onFocus={() => setFocused(true)}
                                onBlur={() => setFocused(false)}
                                onSubmitEditing={handleContinue}
                                editable={!busy}
                                accessibilityLabel="Phone number"
                                selectionColor={colors.white}
                            />
                        </View>

                        {/* announced by screen readers when it appears */}
                        {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}

                        {/* White, like the Google button on the rider and vendor sign-in:
                            the one bright thing on the page */}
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

                        <View style={styles.dividerRow}>
                            <View style={styles.dividerLine} />
                            <Text style={styles.dividerText}>or</Text>
                            <View style={styles.dividerLine} />
                        </View>

                        {/* Google's dark button style (dark fill, grey border, white text), so it
                            doesn't compete with Continue. Stubbed until customer Google sign-in is built. */}
                        <Pressable
                            onPress={() => comingSoon("Continue with Google")}
                            disabled={busy}
                            accessibilityRole="button"
                            accessibilityLabel="Continue with Google"
                            style={({ pressed }) => [styles.google, pressed && styles.pressed]}
                        >
                            <Ionicons name="logo-google" size={20} color={colors.white} />
                            <Text style={styles.googleText}>Continue with Google</Text>
                        </Pressable>

                        <Text style={styles.terms}>
                            By continuing you agree to our{" "}
                            <Text style={styles.termsLink} accessibilityRole="link" onPress={() => comingSoon("Terms of Service")}>Terms</Text>
                            {" "}and{" "}
                            <Text style={styles.termsLink} accessibilityRole="link" onPress={() => comingSoon("Privacy Policy")}>Privacy{" "}Policy</Text>.
                        </Text>
                    </View>
                </ScrollView>
            </KeyboardAvoidingView>
        </View>
    );
}

const styles = StyleSheet.create({
    root: { flex: 1, backgroundColor: PAGE },
    flex: { flex: 1 },
    scroll: { flexGrow: 1 },
    logo: { position: "absolute", left: spacing[6], width: 140, height: 56 },   // the logo file is 900 x 361
    fadeTop: { position: "absolute", top: 0, left: 0, height: 140 },
    fadeBottom: { position: "absolute", left: 0 },

    body: { flex: 1, paddingHorizontal: spacing[6] },
    title: { fontFamily: fonts.extraBold, fontSize: 32, lineHeight: 36, letterSpacing: -0.8, color: colors.white },
    lead: { ...type.body, fontSize: 16, lineHeight: 24, color: TEXT_DIM, marginTop: spacing[3], marginBottom: spacing[6] },

    phoneRow: { flexDirection: "row", alignItems: "center", minHeight: 56, borderRadius: radius.md, borderWidth: 1, borderColor: FIELD_LINE, backgroundColor: FIELD, overflow: "hidden" },
    phoneRowFocused: { borderColor: colors.white },
    phoneRowError: { borderColor: ERROR_ON_DARK },
    prefix: { fontFamily: fonts.semiBold, fontSize: 17, color: colors.white, paddingLeft: spacing[4], paddingRight: spacing[3], borderRightWidth: 1, borderRightColor: FIELD_LINE, alignSelf: "stretch", textAlignVertical: "center", lineHeight: 56 },
    // 16+ also stops iOS zooming in on focus
    input: { flex: 1, minHeight: 56, paddingHorizontal: spacing[3], fontFamily: fonts.semiBold, fontSize: 17, letterSpacing: 0.5, color: colors.white },
    error: { ...type.label, color: ERROR_ON_DARK, marginTop: spacing[2] },

    primary: { minHeight: 56, borderRadius: radius.md, backgroundColor: colors.white, alignItems: "center", justifyContent: "center", marginTop: spacing[4] },
    primaryText: { fontFamily: fonts.bold, fontSize: 16, color: colors.black },
    pressed: { opacity: 0.85 },
    dimmed: { opacity: 0.6 },

    dividerRow: { flexDirection: "row", alignItems: "center", gap: spacing[3], marginVertical: spacing[5] },
    dividerLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: dark.rule },
    dividerText: { ...type.body, color: TEXT_DIM },

    google: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing[3], minHeight: 56, borderRadius: radius.md, borderWidth: 1, borderColor: "#8E918F", backgroundColor: "#131314" },
    googleText: { fontFamily: fonts.bold, fontSize: 16, color: colors.white },

    terms: { ...type.caption, lineHeight: 18, color: TEXT_DIM, marginTop: spacing[6] },
    termsLink: { fontFamily: fonts.semiBold, color: colors.white },
});

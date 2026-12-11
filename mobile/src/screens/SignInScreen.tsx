import { useState } from "react";
import {
    View, Text, Image, Pressable, StyleSheet, Alert, ScrollView,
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
import { ApiError } from "../api/client";
import { isErrorWithCode } from "@react-native-google-signin/google-signin";   // tells Google's errors apart from ours
import { PhoneField, toKenyanPhone, PHONE_HINT } from "../components/PhoneField";
import { colors } from "../theme/colors";
import { dark } from "../theme/dark";
import { radius } from "../theme/radius";
import { spacing } from "../theme/spacing";
import { fonts, type } from "../theme/typography";

type Props = NativeStackScreenProps<RootStackParamList, "SignIn">;

// The shared dark sign-in colours (the same as the rider and vendor sign-in)
const PAGE = dark.page;
const TEXT_DIM = dark.textDim;
const ERROR_ON_DARK = dark.error;

const GOOGLE_FAILED = "Couldn't sign in with Google. Try again.";
const NO_CONNECTION = "No connection. Check your internet and try again.";

// Stand-in for the parts that aren't built yet
function comingSoon(title: string) {
    Alert.alert(title, "This is coming soon.");
}

export function SignInScreen({ navigation }: Props) {
    const { requestCode, signInWithGoogle } = useCustomer();
    const { width } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const [phone, setPhone] = useState("");
    const [busy, setBusy] = useState<"phone" | "google" | null>(null);   // which button is working, so neither can be tapped twice
    const [error, setError] = useState<string | null>(null);
    const photoHeight = width * 0.86;

    async function handleGoogle() {
        setBusy("google");
        setError(null);
        try {
            const result = await signInWithGoogle();
            // A returning customer is in: the app has already switched screens.
            // A new one adds a phone number first.
            if (result.kind === "needsPhone") navigation.navigate("AddPhone", { google: result.signup });
        } catch (err) {
            const googleProblem =
                isErrorWithCode(err) ||                                   // Google's sign-in failed (e.g. DEVELOPER_ERROR)
                err instanceof ApiError ||                                // our backend refused the token
                (err instanceof Error && err.message === "NO_ID_TOKEN");  // Google gave no token
            if (googleProblem) console.warn("Google sign-in failed:", err); // the details for you, in the Metro log
            setError(googleProblem ? GOOGLE_FAILED : NO_CONNECTION);
        } finally {
            setBusy(null);
        }
    }

    async function handleContinue() {
        const fullPhone = toKenyanPhone(phone);
        if (!fullPhone) {
            setError(PHONE_HINT);
            return;
        }
        setBusy("phone");
        setError(null);
        try {
            const retryAfterSec = await requestCode(fullPhone);
            navigation.navigate("VerifyCode", { phone: fullPhone, retryAfterSec });
        } catch (err) {
            setError(authErrorMessage(err));
        } finally {
            setBusy(null);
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

                        <PhoneField
                            value={phone}
                            onChange={(text) => {
                                setPhone(text);
                                if (error) setError(null);          // typing again clears the old message
                            }}
                            onSubmit={handleContinue}
                            disabled={busy !== null}
                            hasError={!!error}
                        />

                        {/* announced by screen readers when it appears */}
                        {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}

                        {/* White, like the Google button on the rider and vendor sign-in:
                            the one bright thing on the page */}
                        <Pressable
                            onPress={handleContinue}
                            disabled={busy !== null}
                            accessibilityRole="button"
                            accessibilityLabel="Continue"
                            accessibilityState={{ disabled: busy !== null }}
                            style={({ pressed }) => [styles.primary, pressed && styles.pressed, busy !== null && styles.dimmed]}
                        >
                            {busy === "phone" ? <ActivityIndicator color={colors.black} /> : <Text style={styles.primaryText}>Continue</Text>}
                        </Pressable>

                        <View style={styles.dividerRow}>
                            <View style={styles.dividerLine} />
                            <Text style={styles.dividerText}>or</Text>
                            <View style={styles.dividerLine} />
                        </View>

                        {/* Google's dark button style (dark fill, grey border, white text), so it
                            doesn't compete with Continue */}
                        <Pressable
                            onPress={handleGoogle}
                            disabled={busy !== null}
                            accessibilityRole="button"
                            accessibilityLabel="Continue with Google"
                            accessibilityState={{ disabled: busy !== null }}
                            style={({ pressed }) => [styles.google, pressed && styles.pressed, busy === "phone" && styles.dimmed]}
                        >
                            {busy === "google" ? (
                                <ActivityIndicator color={colors.white} />
                            ) : (
                                <>
                                    <Ionicons name="logo-google" size={20} color={colors.white} />
                                    <Text style={styles.googleText}>Continue with Google</Text>
                                </>
                            )}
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

import { useState } from "react";
import { View, Text, Image, StyleSheet, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";               // keeps content below the status bar
import { isErrorWithCode } from "@react-native-google-signin/google-signin"; // tells Google's errors apart from ours
import { useAuth } from "../auth/AuthContext";
import { ApiError } from "../api/client";
import { GoogleButton } from "../components/GoogleButton";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { fonts, type } from "../theme/typography";

// Exact wording from the spec
const GOOGLE_FAILED = "Couldn't sign in with Google. Try again.";
const NO_CONNECTION = "No connection. Check your internet and try again.";

// Stand-in until the real Terms and Privacy pages exist.
function comingSoon(page: string) {
    Alert.alert(page, "This page is coming soon.")
}

export function SignInScreen() {
    const { signIn } = useAuth();                        // opens Google, then asks our backend
    const [busy, setBusy] = useState(false);             // true while signing in, so the button can't be tapped twice
    const [error, setError] = useState<string | null>(null);

    async function handlePress() {
        setBusy(true);                                   // lock the button
        setError(null);                                  // clear an old message
        try {
            await signIn();                              // success changes the app state, so this screen goes away
        } catch (err) {
            const googleProblem =
                isErrorWithCode(err) ||                                   // Google's sign-in failed (e.g. DEVELOPER_ERROR)
                err instanceof ApiError ||                                // our backend refused the token
                (err instanceof Error && err.message === "NO_ID_TOKEN");  // Google gave no token
            if (googleProblem) console.warn("Google sign-in failed:", err); // the details for you, in the Metro log
            setError(googleProblem ? GOOGLE_FAILED : NO_CONNECTION);     // anything else was the network
        } finally {
            setBusy(false);                              // unlock the button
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

                <Text style={styles.title} accessibilityRole="header">
                    Sign in to your shop
                </Text>
                <Text style={styles.body}>
                    Use the Google account you want for your shop on Gas Mlangoni.
                </Text>

                {/* announced by screen readers when it appears */}
                {error ? (
                    <Text style={styles.error} accessibilityRole="alert">{error}</Text>
                ) : null}

                <GoogleButton
                    title={busy ? "Signing in…" : "Continue with Google"}
                    onPress={handlePress}
                    disabled={busy}
                />
            </View>

            {/* Pinned to the bottom, outside content. The links are placeholders for now. */}
            <Text style={styles.terms}>
                By continuing you agree to our{" "}
                <Text
                    style={styles.termsLink}
                    accessibilityRole="link"
                    onPress={() => comingSoon("Terms of Service")}
                >
                    Terms
                </Text>
                {" "}and{" "}
                <Text
                    style={styles.termsLink}
                    accessibilityRole="link"
                    onPress={() => comingSoon("Privacy Policy")}
                >
                    Privacy{"\u00A0"}Policy
                </Text>
            </Text>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.white },

    // Top-aligned like customer Option A.
    // flex: 1 fills the space, which pushes the terms line to the bottom.
    content: {
        flex: 1,
        paddingHorizontal: spacing[6],
        paddingTop: spacing[4],
    },

    // Compact logo at the top, in logo.jpeg's 2:1 shape (1280 x 640).
    // Set both sizes: <Image> with require() fills a missing one from the file.
    logo: { width: 200, height: 100, alignSelf: "center" },

    title: {
        ...type.title,
        color: colors.textPrimary,
        marginTop: spacing[4],
        marginBottom: spacing[2],
    },
    body: { ...type.body, color: colors.textSecondary, marginBottom: spacing[6] },
    error: { ...type.label, color: colors.error, marginBottom: spacing[4] },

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
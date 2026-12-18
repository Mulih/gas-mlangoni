import { useCallback, useState } from "react";
import { View, Text, Image, StyleSheet, ScrollView, ActivityIndicator } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useAuth } from "../auth/AuthContext";
import { errorMessage } from "../api/errors";
import { GoogleSignInButton } from "../components/GoogleSignInButton";   // native picker on Android, Google's button on the web
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { fonts, type } from "../theme/typography";

// The approved seamless black sign-in look from the vendor app, without the
// marketing: staff don't need selling to.
const PAGE = "#000000";
const TEXT_DIM = "#A3A3A3";      // supporting text on black, about 8:1
const ERROR_ON_DARK = "#FF8A8A"; // the app's error red is too dark to read on black

export function SignInScreen() {
    const { signIn, notice } = useAuth();
    const insets = useSafeAreaInsets();
    const [checking, setChecking] = useState(false);   // our backend is checking the Google token
    const [error, setError] = useState<string | null>(null);

    // Google confirmed an account; now ask our backend whether it's an admin
    const handleIdToken = useCallback(
        async (idToken: string) => {
            setChecking(true);
            setError(null);
            try {
                await signIn(idToken);   // success switches the app to the dashboard; this screen goes away
            } catch (err) {
                setError(errorMessage(err));   // not_admin, Google refused, or no connection
                setChecking(false);
            }
        },
        [signIn],
    );

    const handleGoogleError = useCallback((message: string) => setError(message), []);

    // What to show above the button: a fresh error beats the "session ended" notice
    const banner = error ?? notice;

    return (
        <View style={styles.root}>
            <StatusBar style="light" />
            <ScrollView
                contentContainerStyle={[
                    styles.scroll,
                    { paddingTop: insets.top + spacing[8], paddingBottom: insets.bottom + spacing[8] },
                ]}
                bounces={false}
            >
                <View style={styles.column}>
                    <Image
                        source={require("../../assets/brand/logo-on-dark.png")}
                        style={styles.logo}
                        resizeMode="contain"
                        accessibilityLabel="Gas Mlangoni"
                    />
                    <Text style={styles.kicker}>Admin</Text>
                    <Text style={styles.title} accessibilityRole="header">
                        Run today's deliveries.
                    </Text>
                    <Text style={styles.body}>
                        For Gas Mlangoni staff only. Sign in with the Google account on the admin list.
                    </Text>

                    {banner ? (
                        <Text style={styles.error} accessibilityRole="alert">
                            {banner}
                        </Text>
                    ) : null}

                    <View style={styles.button}>
                        <GoogleSignInButton
                            onIdToken={(idToken) => void handleIdToken(idToken)}   // void: errors are handled inside
                            onError={handleGoogleError}
                            disabled={checking}
                        />
                    </View>

                    {checking ? (
                        <View style={styles.checking} accessibilityLiveRegion="polite">
                            <ActivityIndicator color={colors.white} />
                            <Text style={styles.checkingText}>Checking your account…</Text>
                        </View>
                    ) : null}

                    <Text style={styles.small}>
                        Sessions last one hour. On the web you'll sign in again after reloading the page; that keeps
                        customer details off this computer.
                    </Text>
                </View>
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    root: { flex: 1, backgroundColor: PAGE },
    scroll: { flexGrow: 1, justifyContent: "center", paddingHorizontal: spacing[6] },
    column: { width: "100%", maxWidth: 420, alignSelf: "center" },
    logo: { width: 160, height: 64 },   // the file is 900 x 361
    kicker: {
        fontFamily: fonts.extraBold,
        fontSize: 12,
        letterSpacing: 2,
        textTransform: "uppercase",
        color: colors.primary,
        marginTop: spacing[8],
    },
    title: { fontFamily: fonts.extraBold, fontSize: 34, lineHeight: 38, letterSpacing: -0.8, color: colors.white, marginTop: spacing[2] },
    body: { ...type.body, fontSize: 16, lineHeight: 24, color: TEXT_DIM, marginTop: spacing[3] },
    error: { ...type.label, color: ERROR_ON_DARK, marginTop: spacing[6] },
    button: { marginTop: spacing[6] },
    checking: { flexDirection: "row", alignItems: "center", gap: spacing[2], marginTop: spacing[4] },
    checkingText: { ...type.body, color: colors.white },
    small: { ...type.caption, lineHeight: 18, color: TEXT_DIM, marginTop: spacing[8] },
});

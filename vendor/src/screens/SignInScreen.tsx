import { useState } from "react";
import { View, Text, Image, StyleSheet, Alert, ScrollView, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";         // room for the status bar and home bar
import { StatusBar } from "expo-status-bar";                                 // light icons on the dark page
import { Ionicons } from "@expo/vector-icons";
import { isErrorWithCode } from "@react-native-google-signin/google-signin"; // tells Google's errors apart from ours
import { useAuth } from "../auth/AuthContext";
import { ApiError } from "../api/client";
import { GoogleButton } from "../components/GoogleButton";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { fonts, type } from "../theme/typography";

const GOOGLE_FAILED = "Couldn't sign in with Google. Try again.";
const NO_CONNECTION = "No connection. Check your internet and try again.";

// The page is the photo's own black, so photo and page are one surface
const PAGE = "#000000";
const TEXT_DIM = "#A3A3A3";      // supporting text on black, about 8:1
const RULE = "#262626";          // thin dividers between the benefit rows

type IconName = keyof typeof Ionicons.glyphMap;

// What a shop owner asks first: will I get orders, do I have to deliver, how am I paid
const BENEFITS: { icon: IconName; title: string; detail: string }[] = [
    { icon: "flash-outline", title: "Orders from homes near you", detail: "Each order comes to you first. Accept the ones you can supply." },
    { icon: "bicycle-outline", title: "A rider collects from your shop", detail: "You hand over the cylinder; we deliver it." },
    { icon: "phone-portrait-outline", title: "Paid to your M-Pesa", detail: "Your share of every delivered order." },
];

// Stand-in until the Terms and Privacy pages are on the website
function comingSoon(page: string) {
    Alert.alert(page, "This page is coming soon.");
}

export function SignInScreen() {
    const { signIn } = useAuth();
    const { width } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function handlePress() {
        setBusy(true);
        setError(null);
        try {
            await signIn();                              // success changes the app state, so this screen goes away
        } catch (err) {
            const googleProblem =
                isErrorWithCode(err) ||                                   // Google's sign-in failed (e.g. DEVELOPER_ERROR)
                err instanceof ApiError ||                                // our backend refused the token
                (err instanceof Error && err.message === "NO_ID_TOKEN");  // Google gave no token
            if (googleProblem) console.warn("Google sign-in failed:", err); // the details for you, in the Metro log
            setError(googleProblem ? GOOGLE_FAILED : NO_CONNECTION);
        } finally {
            setBusy(false);
        }
    }

    return (
        <View style={styles.root}>
            <StatusBar style="light" />
            <ScrollView
                contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + spacing[5] }]}
                showsVerticalScrollIndicator={false}
                bounces={false}
            >
                {/* The logo on its own strip of black, clear of the cylinder */}
                <Image
                    source={require("../../assets/brand/logo-on-dark.png")}
                    style={[styles.logo, { marginTop: insets.top + spacing[3] }]}
                    resizeMode="contain"
                    accessibilityLabel="Gas Mlangoni"
                />
                {/* The photo scrolls with the page. Decorative, so screen readers skip it. */}
                {/* Smaller than the screen and centred: its background is pure black, so it has no visible edge */}
                <Image
                    source={require("../../assets/brand/hero.jpg")}
                    style={{ width: width * 0.76, height: width * 0.76, alignSelf: "center" }}
                    resizeMode="cover"
                    accessible={false}
                />

                {/* Starts on the faded bottom of the photo, so the two read as one */}
                <View style={styles.body}>
                    <Text style={styles.title} accessibilityRole="header">Sell more gas without leaving your counter.</Text>

                    <View style={styles.benefits}>
                        {BENEFITS.map((b) => (
                            <View key={b.title} style={styles.benefit}>
                                <Ionicons name={b.icon} size={22} color={colors.primary} style={styles.benefitIcon} />
                                <View style={styles.benefitText}>
                                    <Text style={styles.benefitTitle}>{b.title}</Text>
                                    <Text style={styles.benefitDetail}>{b.detail}</Text>
                                </View>
                            </View>
                        ))}
                    </View>

                    {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}

                    <GoogleButton title={busy ? "Signing in…" : "Continue with Google"} onPress={handlePress} disabled={busy} />

                    <Text style={styles.terms}>
                        New shops and returning shops use the same button. By continuing you agree to our{" "}
                        <Text style={styles.termsLink} accessibilityRole="link" onPress={() => comingSoon("Terms of Service")}>Terms</Text>
                        {" "}and{" "}
                        <Text style={styles.termsLink} accessibilityRole="link" onPress={() => comingSoon("Privacy Policy")}>Privacy{" "}Policy</Text>.
                    </Text>
                </View>
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    root: { flex: 1, backgroundColor: PAGE },
    scroll: { flexGrow: 1 },
    logo: { marginLeft: spacing[6], width: 140, height: 56 },                   // the logo file is 900 x 361

    // Pulled up over the photo's fade
    body: { flex: 1, paddingHorizontal: spacing[6], marginTop: -spacing[10] },
    title: { fontFamily: fonts.extraBold, fontSize: 34, lineHeight: 38, letterSpacing: -0.8, color: colors.white },

    benefits: { marginTop: spacing[6], marginBottom: spacing[6], borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: RULE },
    benefit: { flexDirection: "row", gap: spacing[4], paddingVertical: spacing[4], borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: RULE },
    benefitIcon: { marginTop: 1 },
    benefitText: { flex: 1, gap: 2 },
    benefitTitle: { ...type.label, fontSize: 16, lineHeight: 22, color: colors.white },
    benefitDetail: { ...type.body, color: TEXT_DIM },

    error: { ...type.label, color: "#FF8A8A", marginBottom: spacing[4] },          // the app's error red is too dark on black
    terms: { ...type.caption, lineHeight: 18, color: TEXT_DIM, marginTop: spacing[4] },
    termsLink: { fontFamily: fonts.semiBold, color: colors.white },
});

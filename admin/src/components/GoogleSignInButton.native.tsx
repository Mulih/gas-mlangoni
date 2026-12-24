import { useState } from "react";
import { Pressable, Text, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { getGoogleIdToken } from "../auth/googleAccount";
import type { GoogleSignInButtonProps } from "./GoogleSignInButton.types";
import { colors } from "../theme/colors";
import { radius } from "../theme/radius";
import { spacing } from "../theme/spacing";
import { fonts } from "../theme/typography";

// Android: the vendor app's "Continue with Google" button (white, grey border,
// G mark, dark text, as Google's branding rules ask), opening the native
// account picker from @react-native-google-signin/google-signin.
export function GoogleSignInButton({ onIdToken, onError, disabled }: GoogleSignInButtonProps) {
    const [picking, setPicking] = useState(false);   // the account picker is open
    const blocked = disabled || picking;

    async function press() {
        setPicking(true);
        try {
            const result = await getGoogleIdToken();
            if (result.type === "token") onIdToken(result.idToken);
            else if (result.type === "error") onError(result.message);
            // cancelled: stay on Sign in, no message
        } finally {
            setPicking(false);
        }
    }

    return (
        <Pressable
            onPress={() => void press()}
            disabled={blocked}
            accessibilityRole="button"
            accessibilityLabel="Continue with Google"
            accessibilityState={{ disabled: blocked }}
            style={({ pressed }) => [styles.button, pressed && styles.pressed, blocked && styles.disabled]}
        >
            <Ionicons name="logo-google" size={20} color={colors.textPrimary} />
            <Text style={styles.text}>Continue with Google</Text>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    button: {
        minHeight: 48,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: spacing[3],
        paddingHorizontal: spacing[5],
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.borderLight,
        backgroundColor: colors.white,
    },
    pressed: { backgroundColor: colors.whiteSoft },
    disabled: { opacity: 0.45 },
    text: { fontFamily: fonts.bold, fontSize: 16, color: colors.textPrimary },
});

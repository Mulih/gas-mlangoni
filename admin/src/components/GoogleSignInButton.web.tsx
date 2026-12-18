import { useEffect, useRef, useState } from "react";
import { View, Text, ActivityIndicator, StyleSheet } from "react-native";
import { prepareGoogleIdentity } from "../auth/googleIdentityServices";
import type { GoogleSignInButtonProps } from "./GoogleSignInButton.types";
import { PrimaryButton } from "./PrimaryButton";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { type } from "../theme/typography";

// Browser: Google's own button from Google Identity Services. Google draws it
// inside our <div> (its rules don't allow a home-made copy on the web), opens
// the account popup, and calls back with the ID token as `credential`.
export function GoogleSignInButton({ onIdToken, onError, disabled }: GoogleSignInButtonProps) {
    const container = useRef<HTMLDivElement>(null);
    const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
    const [attempt, setAttempt] = useState(0);   // bumped by "Try again" to reload Google's script

    // GIS keeps the callback it was set up with, so it reads the newest props through refs
    const handlers = useRef({ onIdToken, onError });
    useEffect(() => {
        handlers.current = { onIdToken, onError };
    }, [onIdToken, onError]);

    useEffect(() => {
        let cancelled = false;
        setStatus("loading");
        prepareGoogleIdentity((response) => {
            if (response.credential) handlers.current.onIdToken(response.credential);
            else handlers.current.onError("Google didn't return a sign-in token. Please try again.");
        })
            .then((id) => {
                const el = container.current;
                if (cancelled || !el) return;
                el.replaceChildren();   // drop a button from an earlier render before drawing a new one
                id.renderButton(el, {
                    type: "standard",
                    theme: "outline",
                    size: "large",
                    text: "continue_with",
                    shape: "rectangular",
                    logo_alignment: "left",
                    width: 320,
                });
                setStatus("ready");
            })
            .catch(() => {
                if (!cancelled) setStatus("failed");
            });
        return () => {
            cancelled = true;
        };
    }, [attempt]);

    return (
        <View style={styles.wrap}>
            {status === "loading" ? <ActivityIndicator color={colors.primaryDark} accessibilityLabel="Loading Google sign-in" /> : null}
            {status === "failed" ? (
                <View style={styles.failed}>
                    <Text style={styles.failedText} accessibilityRole="alert">
                        Couldn't load Google sign-in. Check your connection, or allow accounts.google.com if a blocker is on.
                    </Text>
                    <PrimaryButton title="Try again" onPress={() => setAttempt((n) => n + 1)} variant="outline" compact />
                </View>
            ) : null}
            {/* Kept mounted (just hidden) so Google always has its element to draw into.
                While our backend checks the token, clicks are blocked and the button dims. */}
            <View
                pointerEvents={disabled ? "none" : "auto"}
                style={[status !== "ready" && styles.hidden, disabled && styles.dimmed]}
                aria-disabled={disabled}
            >
                <div ref={container} style={{ minHeight: 44 }} />
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    wrap: { alignItems: "center", gap: spacing[3], minHeight: 48, justifyContent: "center" },
    failed: { alignItems: "center", gap: spacing[3] },
    failedText: { ...type.body, color: "#B91C1C", textAlign: "center", maxWidth: 340 },
    hidden: { display: "none" },
    dimmed: { opacity: 0.45 },
});

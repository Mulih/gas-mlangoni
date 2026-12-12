import type { ReactNode } from "react";
import { View, Text, Image, Pressable, StyleSheet } from "react-native";
import { LinearGradient } from "expo-linear-gradient";   // draws the fade into black
import { colors } from "../theme/colors";
import { dark } from "../theme/dark";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { fonts } from "../theme/typography";

interface HeroCardProps {
    children: ReactNode;          // the text side: Home decides what goes there
    height?: number;              // how tall the card is (the parent chooses, default 220)
    onPress?: () => void;         // set = the whole card is one big button
    accessibilityLabel?: string;  // what a screen reader says for that button
}

// The one black block on Home: the cylinder photo fading out of black, with
// whatever text the screen passes in on top of it.
export function HeroCard({ children, height = 220, onPress, accessibilityLabel }: HeroCardProps) {
    return (
        <Pressable
            onPress={onPress}
            disabled={!onPress}
            accessibilityRole={onPress ? "button" : undefined}
            accessibilityLabel={accessibilityLabel}
            style={({ pressed }) => [styles.card, { height }, pressed && styles.pressed]}
        >
            {/* Layer 0: the cylinder render, a square as wide as the card is tall, pinned top-right. */}
            <Image
                source={require("../../assets/onboarding/slide-2.png")}
                style={[styles.image, { width: height, height }]}
                resizeMode="cover"
            />
            {/* Layer 1: solid black on the left fading to transparent, so the image emerges from the black. */}
            <LinearGradient
                colors={[colors.blackDeep, colors.blackDeep, `${colors.blackDeep}00`]}
                locations={[0, 0.4, 1]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.fade}
                pointerEvents="none"
            />
            {/* Layer 2: the content, always on top. */}
            <View style={styles.content}>{children}</View>
        </Pressable>
    );
}

// The white pill used inside the hero. Without onPress it is only a picture of a
// button, for when the whole card is already the button.
export function HeroPill({ label, onPress }: { label: string; onPress?: () => void }) {
    if (!onPress) {
        return <View style={styles.pill}><Text style={styles.pillText}>{label}</Text></View>;
    }
    return (
        <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.pill, pressed && styles.pressed]}>
            <Text style={styles.pillText}>{label}</Text>
        </Pressable>
    );
}

// Text styles for whatever Home puts in the hero, so both versions look the same
export const heroText = StyleSheet.create({
    // The big Plus Jakarta headline used on sign-in and Profile, a little smaller to fit beside the cylinder
    headline: { fontFamily: fonts.extraBold, fontSize: 24, lineHeight: 28, letterSpacing: -0.6, color: colors.white },
    label: { fontFamily: fonts.semiBold, fontSize: 14, color: dark.textDim },
    detail: { fontFamily: fonts.semiBold, fontSize: 15, lineHeight: 20, color: colors.white, marginTop: spacing[2] },
    dim: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: dark.textDim },
});

const styles = StyleSheet.create({
    card: {
        backgroundColor: colors.blackDeep,
        borderRadius: radius.lg,              // the same corners as every other card on Home
        overflow: "hidden",                   // clip image and fade to the rounded corners
        padding: spacing[5],                  // the same inner edge as the cards below
        justifyContent: "center",             // content sits in the middle of whatever height the parent gives
    },
    pressed: { opacity: 0.9 },
    // Nudged 16 past the right edge: more room for the text, only empty glow is cropped
    image: { position: "absolute", top: 0, right: -spacing[4], zIndex: 0 },
    fade: { position: "absolute", top: 0, bottom: 0, left: 0, width: "75%", zIndex: 1 },// above the image, below the text
    content: { maxWidth: "58%", zIndex: 2 },                                            // top layer, kept clear of the cylinder
    pill: { alignSelf: "flex-start", minHeight: 48, paddingHorizontal: spacing[6], borderRadius: radius.pill, backgroundColor: colors.white, justifyContent: "center" },
    pillText: { fontFamily: fonts.bold, fontSize: 15, color: colors.black },
});

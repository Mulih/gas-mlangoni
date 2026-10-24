import { View, Text, Image, StyleSheet } from "react-native";
import { LinearGradient } from "expo-linear-gradient";   // draws the fade into black
import { PrimaryButton } from "./PrimaryButton";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { type } from "../theme/typography";

// onOrderPress = what "Order now" does; height = how tall the card is (the parent chooses, default 220).
interface HeroCardProps {
    onOrderPress: () => void;
    height?: number;
}

export function HeroCard({ onOrderPress, height = 220 }: HeroCardProps) {
    return (
        <View style={[styles.card, { height }]}>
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
            {/* Layer 2: headline and button, always on top. */}
            <View style={styles.content}>
                {/* ONE headline, one size. The nested Text inherits everything from its parent and only changes the colour. */}
                <Text style={styles.title}>
                    {"Certified LPG.\nDelivered to\n"}
                    <Text style={styles.accent}>Your Door.</Text>
                </Text>
                <View style={styles.buttonWrap}>
                    <PrimaryButton title="Order now" onPress={onOrderPress} />
                </View>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    card: {
        backgroundColor: colors.blackDeep,
        borderRadius: radius.xl,
        overflow: "hidden",                  // clip image and fade to the rounded corners
        padding: spacing[6],
    },
    image: { position: "absolute", top: 0, right: 0, zIndex: 0 },                       // size comes from the height prop
    fade: { position: "absolute", top: 0, bottom: 0, left: 0, width: "75%", zIndex: 1 },// above the image, below the text
    content: { maxWidth: "62%", zIndex: 2 },                                            // top layer, kept clear of the cylinder
    title: { ...type.title, color: colors.white, marginBottom: spacing[5] },            // all three lines: same size, white
    accent: { color: colors.primary },                                                  // "Your Door." in brand red, as in the mockup
    buttonWrap: { alignSelf: "flex-start" },
});
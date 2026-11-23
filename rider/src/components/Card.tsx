import { View, StyleSheet, type ViewProps } from "react-native"; // View is the box; ViewProps lets Card accept any View prop
import { colors } from "../theme/colors";   // card background and border colours
import { radius } from "../theme/radius";   // rounded corners
import { shadows } from "../theme/shadows"; // soft lift
import { spacing } from "../theme/spacing"; // inner padding

// One white bordered box used everywhere, so a future look change happens in one place.
export function Card({ style, ...props }: ViewProps) {
    // our base style first, then the caller's style, so callers can override it
    return <View style={[styles.card, style]} {...props} />;
}

const styles = StyleSheet.create({
    card: {
        backgroundColor: colors.white,     // white surface
        borderWidth: 1,                    // thin outline...
        borderColor: colors.borderLight,   // ...in pale grey
        borderRadius: radius.lg,           // 18dp corners
        padding: spacing[5],               // 20dp inside
        ...shadows.sm,                     // subtle shadow (iOS) or elevation (Android)
    },
});
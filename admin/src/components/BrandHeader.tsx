import { View, Text, Image, StyleSheet } from "react-native";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { fonts } from "../theme/typography";

// The approved customer Home header (mobile/src/screens/HomeScreen.tsx brandRow):
// the logo artwork centred, with the tagline as real text underneath, because
// baked into the image it shrank too small to read. For admin, an "ADMIN" tag
// sits under the tagline so nobody mistakes this for the customer app.
export function BrandHeader() {
    return (
        <View style={styles.brandRow}>
            <View
                style={styles.brand}
                accessible
                accessibilityRole="header"
                accessibilityLabel="Gas Mlangoni admin. Delivered, audited, trusted."
            >
                {/* logo-mark.png is 1200 x 375 (3.2 : 1); 220 wide keeps "MLANGONI" readable */}
                <Image source={require("../../assets/brand/logo-mark.png")} style={styles.logo} resizeMode="contain" />
                <Text style={styles.tagline}>
                    Delivered <Text style={styles.taglineDot}>•</Text> Audited <Text style={styles.taglineDot}>•</Text> Trusted
                </Text>
                <Text style={styles.adminTag}>Admin</Text>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    brandRow: { alignItems: "center", paddingTop: spacing[3], paddingBottom: spacing[3], paddingHorizontal: spacing[5] },
    brand: { alignItems: "center" },
    logo: { width: 220, height: 69 },
    // Uppercase and tracked out to match the logo's own lettering, red dots as in the artwork
    tagline: {
        fontFamily: fonts.bold,
        fontSize: 12,
        lineHeight: 16,
        letterSpacing: 1.2,
        textTransform: "uppercase",
        color: colors.textPrimary,
        marginTop: spacing[1],
    },
    taglineDot: { color: colors.primary },
    adminTag: {
        fontFamily: fonts.extraBold,
        fontSize: 11,
        lineHeight: 14,
        letterSpacing: 2,
        textTransform: "uppercase",
        color: colors.white,
        backgroundColor: colors.black,
        paddingHorizontal: spacing[2],
        paddingVertical: 2,
        borderRadius: 4,
        marginTop: spacing[2],
        overflow: "hidden",
    },
});

import { View, Text, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { Offer } from "../api/offers";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { fonts, type } from "../theme/typography";

const NOTCH = 22;       // diameter of the two bites taken out of the ticket's edges
const STUB = 88;        // width of the tear-off part on the right
const DOTS = 7;         // dots in the perforation line

// The offer drawn as a paper voucher: the figure is the picture, set in huge type,
// with a perforated tear-off stub. No artwork, so it sits quietly beside the photo hero.
// pageColor = the background behind the voucher; the notches are circles of that colour,
// so they look like holes punched through the ticket.
export function OfferVoucher({ offer, pageColor }: { offer: Offer; pageColor: string }) {
    return (
        <View
            style={styles.ticket}
            accessible
            accessibilityLabel={`${offer.amount} ${offer.title}. ${offer.description}`}
        >
            <View style={styles.main}>
                {/* The one red thing on the voucher: the figure itself */}
                <Text style={styles.amount}>{offer.amount}</Text>
                <Text style={styles.title}>{offer.title}</Text>
                <Text style={styles.description}>{offer.description}</Text>
            </View>

            {/* Perforation: a column of dots with a half-circle bite at each end.
                The bites are full circles pushed half outside the ticket; overflow hidden cuts them in half. */}
            <View style={styles.perforation}>
                <View style={[styles.notch, styles.notchTop, { backgroundColor: pageColor }]} />
                {Array.from({ length: DOTS }, (_, i) => <View key={i} style={styles.dot} />)}
                <View style={[styles.notch, styles.notchBottom, { backgroundColor: pageColor }]} />
            </View>

            <View style={styles.stub}>
                <Ionicons name="gift" size={26} color={colors.textPrimary} />
                <Text style={styles.stubText}>No code needed</Text>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    ticket: { flexDirection: "row", backgroundColor: colors.whiteSoft, borderRadius: radius.lg, overflow: "hidden" },
    main: { flex: 1, paddingVertical: spacing[5], paddingLeft: spacing[5], paddingRight: spacing[3] },
    // Type as the image: big enough to be the picture, small enough not to outshout the hero
    amount: { fontFamily: fonts.extraBold, fontSize: 44, lineHeight: 48, letterSpacing: -1.5, color: colors.primary },
    title: { fontFamily: fonts.extraBold, fontSize: 18, lineHeight: 22, letterSpacing: -0.3, color: colors.textPrimary },
    description: { ...type.body, color: colors.textSecondary, marginTop: spacing[2] },

    perforation: { width: NOTCH, alignItems: "center", justifyContent: "space-evenly" },
    dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: colors.textSecondary },   // dark enough that the tear line reads
    notch: { position: "absolute", width: NOTCH, height: NOTCH, borderRadius: NOTCH / 2 },
    notchTop: { top: -NOTCH / 2 },
    notchBottom: { bottom: -NOTCH / 2 },

    stub: { width: STUB, alignItems: "center", justifyContent: "center", gap: spacing[2], paddingRight: spacing[2] },
    stubText: { fontFamily: fonts.semiBold, fontSize: 13, lineHeight: 16, color: colors.textPrimary, textAlign: "center" },
});

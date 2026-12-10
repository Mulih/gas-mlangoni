import { View, Text, StyleSheet } from "react-native";
import { PrimaryButton } from "./PrimaryButton";
import type { Offer } from "../hooks/useOffers";
import { formatKsh } from "../utils/format";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { fonts, type } from "../theme/typography";

interface Props {
    offer: Offer;             // secondsLeft already counted down by useOffers
    busy: boolean;            // this offer is being answered
    disabled: boolean;        // another offer is being answered
    onAccept: () => void;
    onDecline: () => void;
}

// An order this shop is asked to supply: what, which area, what the shop
// earns, and a countdown. Black card, like the rider's job offer.
export function OfferCard({ offer, busy, disabled, onAccept, onDecline }: Props) {
    const { order } = offer;
    const urgent = offer.secondsLeft <= 10;
    return (
        <View style={styles.card}>
            <View style={styles.top}>
                <Text style={styles.title}>New order</Text>
                <View style={[styles.timer, urgent && styles.timerUrgent]}>
                    <Text style={styles.timerText} accessibilityLabel={`${offer.secondsLeft} seconds left`}>
                        {offer.secondsLeft}s
                    </Text>
                </View>
            </View>

            <Text style={styles.label}>Supply</Text>
            <Text style={styles.value}>{order.size} - {order.brand}</Text>
            <Text style={styles.valueMuted}>{order.orderType === "REFILL" ? "Refill (customer swaps an empty)" : "New cylinder"}</Text>

            <Text style={styles.label}>Customer area</Text>
            <Text style={styles.value}>{order.address.estateName}</Text>

            <Text style={styles.label}>You earn</Text>
            <Text style={styles.amount}>{formatKsh(offer.earnings)}</Text>

            <View style={styles.buttons}>
                <PrimaryButton title={busy ? "Sending…" : "Accept"} onPress={onAccept} disabled={busy || disabled} />
                <PrimaryButton title="Decline" onPress={onDecline} disabled={busy || disabled} variant="outline" />
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    card: { backgroundColor: colors.black, borderRadius: radius.xl, padding: spacing[6] },
    top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing[2] },
    title: { ...type.heading, color: colors.white },
    timer: { backgroundColor: colors.primaryDark, borderRadius: radius.pill, paddingHorizontal: spacing[3], paddingVertical: 4 },
    timerUrgent: { backgroundColor: colors.primary },   // brighter red for the last 10 seconds
    timerText: { fontFamily: fonts.bold, fontSize: 14, color: colors.white },
    label: { ...type.caption, color: colors.textOnDark, marginTop: spacing[4] },
    value: { ...type.label, fontSize: 16, lineHeight: 22, color: colors.white },
    valueMuted: { ...type.body, color: colors.textOnDark },
    amount: { ...type.display, fontSize: 28, lineHeight: 34, color: colors.white },
    buttons: { gap: spacing[3], marginTop: spacing[6] },
});

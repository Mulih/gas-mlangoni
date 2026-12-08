import { View, Text, StyleSheet } from "react-native";
import { PrimaryButton } from "./PrimaryButton";
import type { Offer } from "../hooks/useOffer";
import { formatKsh } from "../utils/format";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { fonts, type } from "../theme/typography";

interface Props {
    offer: Offer;
    secondsLeft: number;
    busy: boolean;
    onAccept: () => void;
    onDecline: () => void;
}

// A job offered to this rider: what, where, what they earn, and a
// countdown. Same black card as the current delivery.
export function OfferCard({ offer, secondsLeft, busy, onAccept, onDecline }: Props) {
    const { order } = offer;
    return (
        <View style={styles.card}>
            <View style={styles.top}>
                <Text style={styles.title}>New delivery</Text>
                <View style={styles.timer}>
                    <Text style={styles.timerText} accessibilityLabel={`${secondsLeft} seconds left`}>
                        {secondsLeft}s
                    </Text>
                </View>
            </View>

            <Text style={styles.label}>Collect</Text>
            <Text style={styles.value}>{order.size} - {order.brand}</Text>
            <Text style={styles.valueMuted}>{order.vendor.businessName}</Text>

            <Text style={styles.label}>Deliver to</Text>
            <Text style={styles.value}>{order.address.estateName}</Text>

            <Text style={styles.label}>You earn</Text>
            <Text style={styles.amount}>{formatKsh(offer.earnings)}</Text>

            <View style={styles.buttons}>
                <PrimaryButton title="Accept" onPress={onAccept} disabled={busy} />
                <PrimaryButton title="Decline" onPress={onDecline} disabled={busy} variant="outline" />
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    card: { backgroundColor: colors.black, borderRadius: radius.xl, padding: spacing[6] },
    top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing[2] },
    title: { ...type.heading, color: colors.white },
    // Dark-red capsule, same as the status pill on the delivery card
    timer: { backgroundColor: colors.primaryDark, borderRadius: radius.pill, paddingHorizontal: spacing[3], paddingVertical: 4 },
    timerText: { fontFamily: fonts.bold, fontSize: 14, color: colors.white },
    label: { ...type.caption, color: colors.textOnDark, marginTop: spacing[4] },
    value: { ...type.label, fontSize: 16, lineHeight: 22, color: colors.white },
    valueMuted: { ...type.body, color: colors.textOnDark },
    amount: { ...type.display, fontSize: 28, lineHeight: 34, color: colors.white },
    buttons: { gap: spacing[3], marginTop: spacing[6] },
});

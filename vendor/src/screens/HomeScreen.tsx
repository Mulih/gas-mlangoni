import { useState } from "react";
import { View, Text, Image, Pressable, StyleSheet, ScrollView, Alert, Switch } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import type { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import type { VendorTabParamList } from "../navigation/types";
import { useAuth } from "../auth/AuthContext";
import { errorCode } from "../auth/errors";
import { ApiError } from "../api/client";
import { useOffers } from "../hooks/useOffers";
import { OfferCard } from "../components/OfferCard";
import { currentPosition, locationErrorMessage } from "../utils/location";
import { getGreeting } from "../utils/greeting";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { fonts, type } from "../theme/typography";

type Props = BottomTabScreenProps<VendorTabParamList, "Home">;

export function HomeScreen({ navigation }: Props) {
    const { vendor, updateShop } = useAuth();
    const [switching, setSwitching] = useState(false);
    // After a yes the order lives on the Orders tab, where the handover happens
    const { offers, busyId, accept, decline } = useOffers(() => navigation.navigate("Orders"));
    const open = !!vendor?.isOpen;
    const avatarLetter = (vendor?.businessName ?? "").trim().charAt(0).toUpperCase() || "S";

    // Open or close the shop. The switch shows what the server saved,
    // not what was tapped, so it can't lie about getting orders.
    async function setOpen(value: boolean) {
        setSwitching(true);
        try {
            await updateShop({ isOpen: value });
        } catch (err) {
            if (err instanceof ApiError && errorCode(err) === "no_location") {
                Alert.alert("Pin your shop first", "Your shop has no location yet, so no order can reach it.", [
                    { text: "Not now", style: "cancel" },
                    { text: "Pin it here", onPress: () => void pinAndOpen() },
                ]);
            } else if (err instanceof ApiError && errorCode(err) === "not_verified") {
                Alert.alert("Not approved", "Your permit isn't approved, so the shop can't open.");
            } else {
                Alert.alert("No connection", "Couldn't reach the server. Try again.");
            }
        } finally {
            setSwitching(false);
        }
    }

    // Sets the shop's position to where the phone is, then opens it
    async function pinAndOpen() {
        setSwitching(true);
        try {
            const { lat, lng } = await currentPosition();
            await updateShop({ lat, lng, isOpen: true });
        } catch (err) {
            Alert.alert("Location", err instanceof ApiError ? "Couldn't reach the server. Try again." : locationErrorMessage(err));
        } finally {
            setSwitching(false);
        }
    }

    return (
        <SafeAreaView style={styles.safeArea} edges={["top"]}>
            {/* Header: avatar | logo | spacer. Equal side slots keep the logo centred. */}
            <View style={styles.header}>
                <View style={styles.headerSide}>
                    <Pressable
                        onPress={() => navigation.navigate("Profile")}
                        style={styles.avatar}
                        accessibilityRole="button"
                        accessibilityLabel="Open profile"
                    >
                        <Text style={styles.avatarText}>{avatarLetter}</Text>
                    </Pressable>
                </View>
                <Image source={require("../../assets/brand/logo.jpeg")} style={styles.logo} resizeMode="contain" accessibilityLabel="Gas Mlangoni" />
                <View style={styles.headerSide} />
            </View>

            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
                <Text style={styles.greeting}>{getGreeting(new Date().getHours())},{"\n"}{vendor?.businessName}</Text>

                {/* The switch that decides whether orders come to this shop */}
                <View style={[styles.openRow, open ? styles.openRowOn : styles.openRowOff]}>
                    <View style={styles.openText}>
                        <Text style={styles.openTitle}>{open ? "Open for orders" : "Closed"}</Text>
                        <Text style={styles.openHint}>
                            {open ? "Nearby orders come to you first." : "Open the shop to get orders."}
                        </Text>
                    </View>
                    <Switch
                        value={open}
                        onValueChange={setOpen}
                        disabled={switching}
                        trackColor={{ true: colors.success, false: colors.borderLight }}
                        accessibilityLabel="Open for orders"
                    />
                </View>

                {offers.length > 0 ? (
                    <View style={styles.offers}>
                        <Text style={styles.sectionTitle}>
                            {offers.length === 1 ? "1 order waiting for you" : `${offers.length} orders waiting for you`}
                        </Text>
                        {offers.map((offer) => (
                            <OfferCard
                                key={offer.id}
                                offer={offer}
                                busy={busyId === offer.id}
                                disabled={busyId !== null && busyId !== offer.id}
                                onAccept={() => void accept(offer)}
                                onDecline={() => void decline(offer)}
                            />
                        ))}
                    </View>
                ) : (
                    // Nothing to answer: same black card, calm message
                    <View style={[styles.card, styles.emptyCard]}>
                        <Ionicons name={open ? "storefront-outline" : "moon-outline"} size={40} color={colors.textOnDark} />
                        <Text style={styles.emptyTitle}>{open ? "No new orders right now" : "Your shop is closed"}</Text>
                        <Text style={styles.emptyText}>
                            {open
                                ? "New orders appear here. You'll have 60 seconds to accept."
                                : "Turn on \"Open for orders\" when you're ready to sell."}
                        </Text>
                    </View>
                )}
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.white },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", height: 96, paddingTop: spacing[2], paddingHorizontal: spacing[5] },
    headerSide: { width: 44 },
    avatar: { width: 44, height: 44, borderRadius: radius.pill, backgroundColor: colors.primaryDark, alignItems: "center", justifyContent: "center" },
    avatarText: { ...type.label, fontFamily: fonts.bold, color: colors.white },
    logo: { width: 220, height: 76 },
    content: { paddingHorizontal: spacing[5], paddingTop: spacing[2], paddingBottom: spacing[10] },
    greeting: { ...type.title, color: colors.textPrimary, marginBottom: spacing[5] },
    openRow: { flexDirection: "row", alignItems: "center", gap: spacing[3], borderRadius: radius.lg, borderWidth: 1, padding: spacing[4], marginBottom: spacing[6] },
    openRowOn: { borderColor: colors.success, backgroundColor: "#16A34A14" },   // success green at about 8%
    openRowOff: { borderColor: colors.borderLight, backgroundColor: colors.whiteSoft },
    openText: { flex: 1 },
    openTitle: { ...type.heading, color: colors.textPrimary },
    openHint: { ...type.body, color: colors.textSecondary },
    offers: { gap: spacing[4] },
    sectionTitle: { ...type.label, color: colors.textSecondary },
    card: { backgroundColor: colors.black, borderRadius: radius.xl, padding: spacing[6] },
    emptyCard: { alignItems: "center", gap: spacing[2], paddingVertical: spacing[10] },
    emptyTitle: { ...type.heading, color: colors.white, textAlign: "center" },
    emptyText: { ...type.body, color: colors.textOnDark, textAlign: "center" },
});

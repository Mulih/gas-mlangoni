import { useEffect, useState, useMemo } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, Image, Alert, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";   // keeps the header below the status bar
import { Ionicons } from "@expo/vector-icons";
import type { CompositeScreenProps } from "@react-navigation/native";
import type { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { MainTabParamList, RootStackParamList } from "../navigation/types";
import { useCustomer } from "../context/CustomerContext";
import { useAddresses } from "../context/AddressContext";
import { useOrders } from "../hooks/useOrders";
import { api } from "../api/client";
import { getOffers, type Offer } from "../api/offers";
import { FEATURES } from "../config/features";
import { getGreeting, firstName } from "../utils/greeting";
import { isActive, UNSUCCESSFUL, findUsual, timeAgo, formatKsh } from "../utils/orders";
import { HeroCard, HeroPill, heroText } from "../components/HeroCard";
import { OfferVoucher } from "../components/OfferVoucher";
import { OrderCard } from "../components/OrderCard";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { fonts, type } from "../theme/typography";

// Home is a tab but can also open root-stack screens, so its props combine both.
type Props = CompositeScreenProps<
    BottomTabScreenProps<MainTabParamList, "Home">,
    NativeStackScreenProps<RootStackParamList>
>;

// What GET /catalogue returns: what can be delivered to an address, and the price
interface CatalogItem { brand: string; size: string; price: string }

// Stand-in for features that don't exist yet (now used only by Notifications).
function comingSoon(feature: string) {
    Alert.alert(feature, "This feature is coming soon.");
}

export function HomeScreen({ navigation }: Props) {
    const { customer } = useCustomer();                            // who is logged in
    const { selected: address, loading: addressLoading } = useAddresses();   // where the gas goes
    const { height: screenHeight } = useWindowDimensions();        // window height in dp
    // Hero takes 28% of the screen height, kept between 220 and 280.
    const heroHeight = Math.min(280, Math.max(220, Math.round(screenHeight * 0.28)));
    const { orders, loading: ordersLoading, confirmCancel, cancellingId } = useOrders();   // orders (reloaded on focus) and shared cancel logic
    const [offers, setOffers] = useState<Offer[]>([]);             // offers for the voucher
    const [catalog, setCatalog] = useState<CatalogItem[]>([]);     // prices at the selected address

    // Load offers once, only when that feature is on. Offers are non-essential, so a failure just hides the voucher.
    useEffect(() => {
        if (FEATURES.offers) getOffers().then(setOffers).catch(() => setOffers([]));
    }, []);

    // Prices depend on where it's going: ask again whenever the address changes.
    // Non-essential here too: on failure Home just shows no prices.
    useEffect(() => {
        if (!address) { setCatalog([]); return; }
        let active = true;   // false once a newer address is picked, so a slow old answer is ignored
        api.get<CatalogItem[]>(`/catalogue?addressId=${address.id}`)
            .then((items) => { if (active) setCatalog(items); })
            .catch(() => { if (active) setCatalog([]); });
        return () => { active = false; };
    }, [address?.id]);

    // All orders still in progress, newest first. filter() makes a new array, so sorting it in place is safe.
    const activeOrders = useMemo(
        () => orders
            .filter((o) => isActive(o.status))
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
        [orders]
    );
    const activeOrder = activeOrders[0];   // the newest one, or undefined when nothing is active

    // A returning customer's usual cylinder, and what it costs at this address (null = not available here)
    const usual = useMemo(() => findUsual(orders), [orders]);
    const usualItem = usual ? catalog.find((i) => i.brand === usual.brand && i.size === usual.size) ?? null : null;

    // The cheapest cylinder here, for "From KSh ..." on the new-customer hero
    const fromPrice = catalog.length > 0 ? Math.min(...catalog.map((i) => Number(i.price))) : null;

    // A first-order offer disappears once the customer has an order that went ahead (cancelled
    // or refunded ones don't count). Wait for the first load so it doesn't flash up and vanish.
    const hasOrdered = orders.some((o) => !UNSUCCESSFUL.includes(o.status));
    const offer = offers.find((o) => !o.firstOrderOnly || (!ordersLoading && !hasOrdered));

    const name = firstName(customer?.name);                          // "Alvin", or "" when unknown
    const greeting = getGreeting(new Date().getHours());

    // THE ONE BIG SLOT, in order of what matters most right now:
    // an order on its way, then the cylinder they always buy, then the welcome hero.
    function renderMainSlot() {
        if (activeOrder) {
            return (
                <View>
                    <OrderCard
                        order={activeOrder}
                        onTrack={(orderId) => navigation.navigate("Tracking", { orderId })}
                        onPay={(order) => navigation.navigate("Payment", { orderId: order.id, totalAmount: order.totalAmount })}
                        onCancel={confirmCancel}
                        cancelling={cancellingId === activeOrder.id}
                    />
                    {/* Only when there is more than one active order. */}
                    {activeOrders.length > 1 ? (
                        <Pressable onPress={() => navigation.navigate("Orders")} hitSlop={8}>
                            <Text style={styles.moreLink}>View all {activeOrders.length} active orders</Text>
                        </Pressable>
                    ) : null}
                </View>
            );
        }
        if (usual) {
            return (
                <HeroCard height={heroHeight}>
                    <Text style={heroText.label}>Your usual</Text>
                    <Text style={styles.usualTitle} numberOfLines={1}>{usual.brand} {usual.size}</Text>
                    {usualItem ? (
                        <Text style={heroText.detail}>{formatKsh(usualItem.price)}</Text>
                    ) : (
                        <Text style={heroText.detail}>Not available here right now</Text>
                    )}
                    <Text style={heroText.dim}>Last refill {timeAgo(usual.lastOrderedAt)}</Text>
                    <View style={styles.usualActions}>
                        {/* Only offer the one-tap refill when it can actually be delivered here */}
                        {usualItem ? (
                            <HeroPill label="Refill now" onPress={() => navigation.navigate("Order", { brand: usual.brand, size: usual.size })} />
                        ) : null}
                        <Pressable onPress={() => navigation.navigate("Order")} hitSlop={8} accessibilityRole="button">
                            <Text style={styles.otherSizes}>{usualItem ? "Other sizes" : "See what's available"}</Text>
                        </Pressable>
                    </View>
                </HeroCard>
            );
        }
        return (
            <HeroCard
                height={heroHeight}
                onPress={() => navigation.navigate("Order")}
                accessibilityLabel="Order now. Certified LPG, delivered to your door."
            >
                <Text style={heroText.headline}>{"Certified LPG.\nDelivered to\nYour Door."}</Text>
                {fromPrice !== null ? <Text style={heroText.detail}>From {formatKsh(String(fromPrice))}</Text> : null}
                <View style={styles.pillGap}>
                    {/* The whole card is the button; the pill only shows where to tap */}
                    <HeroPill label="Order now" />
                </View>
            </HeroCard>
        );
    }

    return (
        // edges top only: the tab bar already handles the bottom.
        <SafeAreaView style={styles.safeArea} edges={["top"]}>
            {/* Brand first: the logo says whose app this is; the bell sits opposite it. */}
            <View style={styles.brandRow}>
                {/* The logo artwork without its tagline, with the tagline as real text underneath:
                    baked into the image it shrank to ~5pt and couldn't be read. Live text stays
                    sharp, follows the phone's font size and is read out by screen readers. */}
                <View style={styles.brand} accessible accessibilityRole="header" accessibilityLabel="Gas Mlangoni. Delivered, audited, trusted.">
                    <Image source={require("../../assets/brand/logo-mark.png")} style={styles.logo} resizeMode="contain" />
                    <Text style={styles.tagline}>
                        Delivered <Text style={styles.taglineDot}>•</Text> Audited <Text style={styles.taglineDot}>•</Text> Trusted
                    </Text>
                </View>
                <Pressable style={styles.bell} onPress={() => comingSoon("Notifications")} hitSlop={8} accessibilityRole="button" accessibilityLabel="Notifications">
                    <Ionicons name="notifications" size={24} color={colors.textPrimary} />
                </Pressable>
            </View>

            {/* Then where the gas is going, like every delivery app; it decides stock and prices. */}
            <View style={styles.header}>
                <Pressable
                    onPress={() => navigation.navigate("ChooseAddress")}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={address ? `Delivering to ${address.estateName}. Change address` : "Choose a delivery address"}
                    style={({ pressed }) => [styles.addressButton, pressed && styles.pressed]}
                >
                    <Text style={styles.addressLabel}>Delivering to</Text>
                    <View style={styles.addressRow}>
                        <Text style={styles.addressName} numberOfLines={1}>
                            {address ? address.estateName : addressLoading ? " " : "Choose an address"}
                        </Text>
                        <Ionicons name="chevron-down" size={18} color={colors.textPrimary} />
                    </View>
                </Pressable>
            </View>

            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
                <Text style={styles.greeting} accessibilityRole="header" numberOfLines={2}>
                    {name ? `${greeting}, ${name}` : greeting}
                </Text>

                {renderMainSlot()}

                {/* The offer voucher: only when the feature is on and an offer applies */}
                {FEATURES.offers && offer ? (
                    <View style={styles.block}>
                        <OfferVoucher offer={offer} pageColor={colors.white} />
                    </View>
                ) : null}

                {/* The promise behind the brand, phrased as a promise. Opens how the audit works. */}
                {FEATURES.weightAudit ? (
                    <Pressable
                        onPress={() => navigation.navigate("WeightAudit")}
                        accessibilityRole="button"
                        style={({ pressed }) => [styles.block, styles.row, pressed && styles.pressed]}
                    >
                        <Ionicons name="shield-checkmark" size={24} color={colors.textPrimary} />
                        <View style={styles.rowText}>
                            <Text style={styles.rowTitle}>Weighed at your door</Text>
                            <Text style={styles.rowCaption}>If it's short, your payment is held</Text>
                        </View>
                        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                    </Pressable>
                ) : null}
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.white },
    // The lockup is centred on the page; the bell floats on the right so it can't pull it off-centre
    brandRow: { alignItems: "center", paddingTop: spacing[3], paddingBottom: spacing[4], paddingHorizontal: spacing[5] },
    brand: { alignItems: "center" },   // logo and tagline share one centre line
    // 48x48 tap target, level with the middle of the 69-tall logo: 12 top padding + (69 - 48) / 2
    bell: { position: "absolute", top: spacing[3] + 10, right: spacing[4], width: 48, height: 48, alignItems: "center", justifyContent: "center" },
    // logo-mark.png is 1200 x 375 (3.2 : 1); at 220 wide "GAS" is ~23pt and "MLANGONI" ~16pt
    logo: { width: 220, height: 69 },
    // Uppercase and tracked out to match the logo's own lettering, red dots as in the artwork
    tagline: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, letterSpacing: 1.2, textTransform: "uppercase", color: colors.textPrimary, marginTop: spacing[1] },
    taglineDot: { color: colors.primary },
    header: { flexDirection: "row", alignItems: "center", paddingBottom: spacing[2], paddingHorizontal: spacing[5] },
    addressButton: { flex: 1 },
    addressLabel: { ...type.body, fontSize: 13, color: colors.textSecondary },
    addressRow: { flexDirection: "row", alignItems: "center", gap: spacing[1] },
    addressName: { fontFamily: fonts.extraBold, fontSize: 17, color: colors.textPrimary, flexShrink: 1 },
    content: { paddingHorizontal: spacing[5], paddingTop: spacing[4], paddingBottom: spacing[10] },
    // The sign-in / Profile headline, a size down so the main slot starts higher
    greeting: { fontFamily: fonts.extraBold, fontSize: 28, lineHeight: 32, letterSpacing: -0.6, color: colors.textPrimary, marginBottom: spacing[5] },
    block: { marginTop: spacing[4] },
    moreLink: { ...type.label, color: colors.textPrimary, textDecorationLine: "underline", textAlign: "center", marginTop: spacing[1] },
    pressed: { opacity: 0.7 },

    usualTitle: { fontFamily: fonts.extraBold, fontSize: 26, lineHeight: 30, letterSpacing: -0.6, color: colors.white, marginTop: spacing[1] },
    usualActions: { flexDirection: "row", alignItems: "center", gap: spacing[4], marginTop: spacing[4] },
    otherSizes: { fontFamily: fonts.bold, fontSize: 15, color: colors.white, textDecorationLine: "underline" },
    pillGap: { marginTop: spacing[4] },

    row: { flexDirection: "row", alignItems: "center", gap: spacing[4], minHeight: 72, paddingHorizontal: spacing[5], borderRadius: radius.lg, backgroundColor: colors.whiteSoft },
    rowText: { flex: 1, gap: spacing[1] },
    rowTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.textPrimary },
    rowCaption: { ...type.body, color: colors.textSecondary },
});

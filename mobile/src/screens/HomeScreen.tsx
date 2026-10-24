import { useEffect, useState, useMemo } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, Image, Alert, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";   // keeps the header below the status bar
import { Ionicons } from "@expo/vector-icons";
import type { CompositeScreenProps } from "@react-navigation/native";
import type { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { MainTabParamList, RootStackParamList } from "../navigation/types";
import { useCustomer } from "../context/CustomerContext";
import { useOrders } from "../hooks/useOrders";
import { getOffers, type Offer } from "../api/offers";
import { FEATURES } from "../config/features";
import { getGreeting, firstName } from "../utils/greeting";
import { isActive } from "../utils/orders";
import { HeroCard } from "../components/HeroCard";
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

type IconName = keyof typeof Ionicons.glyphMap;   // only real Ionicons names allowed

const OFFER_HEIGHT = 168;   // fixed banner height; the image is a square of the same size, so no stretching

// One button in the quick-actions row.
interface QuickActionItem {
    key: string;          // unique id for React
    icon: IconName;       // icon in the tinted tile
    label: string;        // text under the tile
    onPress: () => void;  // what a tap does
}

// Stand-in for features that don't exist yet (now used only by Notifications and Offers).
function comingSoon(feature: string) {
    Alert.alert(feature, "This feature is coming soon.");
}

export function HomeScreen({ navigation }: Props) {
    const { customer } = useCustomer();                            // who is logged in
    const { height: screenHeight } = useWindowDimensions();        // window height in dp
    // Hero takes 28% of the screen height, kept between 220 and 280.
    const heroHeight = Math.min(280, Math.max(220, Math.round(screenHeight * 0.28)));
    const { orders, confirmCancel, cancellingId } = useOrders();   // orders (reloaded on focus) and shared cancel logic
    const [offers, setOffers] = useState<Offer[]>([]);             // offers for the banner

    // Load offers once, only when that feature is on. Offers are non-essential, so a failure just hides the banner.
    useEffect(() => {
        if (FEATURES.offers) getOffers().then(setOffers).catch(() => setOffers([]));
    }, []);

    // All orders still in progress, newest first. filter() makes a new array, so sorting it in place is safe.
    const activeOrders = useMemo(
        () => orders
            .filter((o) => isActive(o.status))
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
        [orders]
    );
    const activeOrder = activeOrders[0];   // the newest one, or undefined when nothing is active

    // "Track order" opens tracking when something is on its way, otherwise the Orders tab.
    function trackLatest() {
        if (activeOrder && activeOrder.status !== "PLACED") navigation.navigate("Tracking", { orderId: activeOrder.id });
        else navigation.navigate("Orders");
    }

    // The quick-action row; Weight audit only appears when its feature flag is on.
    const quickActions: QuickActionItem[] = [
        { key: "order", icon: "flame", label: "Order gas", onPress: () => navigation.navigate("Order") },
        { key: "track", icon: "location", label: "Track order", onPress: trackLatest },
        // Now opens the real Weight Audit screen instead of the "coming soon" alert.
        ...(FEATURES.weightAudit ? [{ key: "audit", icon: "scale" as IconName, label: "Weight audit", onPress: () => navigation.navigate("WeightAudit") }] : []),
        { key: "orders", icon: "cube", label: "My orders", onPress: () => navigation.navigate("Orders") },
    ];

    const name = firstName(customer?.name);                          // "Alvin", or "" when unknown
    const avatarLetter = name.charAt(0).toUpperCase() || "G";        // initial for the avatar, "G" for Gas as a fallback

    return (
        // edges top only: the tab bar already handles the bottom.
        <SafeAreaView style={styles.safeArea} edges={["top"]}>
            {/* Header: avatar | logo | bell. Equal side slots keep the logo centred. */}
            <View style={styles.header}>
                <View style={styles.headerSide}>
                    <Pressable onPress={() => navigation.navigate("Profile")} style={styles.avatar} hitSlop={8}>
                        <Text style={styles.avatarText}>{avatarLetter}</Text>
                    </Pressable>
                </View>
                <Image source={require("../../assets/brand/logo.jpeg")} style={styles.logo} resizeMode="contain" />
                <View style={[styles.headerSide, styles.headerSideRight]}>
                    <Pressable onPress={() => comingSoon("Notifications")} hitSlop={8}>
                        <Ionicons name="notifications-outline" size={26} color={colors.textPrimary} />
                    </Pressable>
                </View>
            </View>

            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
                {/* Greeting as in the mockup: greeting on the first line, name (and the wave) on the second. */}
                <Text style={styles.greeting} numberOfLines={3}>
                    {getGreeting(new Date().getHours())}{name ? `,\n${name} 👋` : " 👋"}
                </Text>
                <Text style={styles.subtitle}>Clean energy. A safer home.</Text>

                {/* THE ONE BIG SLOT: the order card while an order is in progress, otherwise the hero. */}
                {activeOrder ? (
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
                ) : (
                    <HeroCard onOrderPress={() => navigation.navigate("Order")} height={heroHeight} />
                )}

                {/* Quick actions: one row, each item 23% wide, so the layout doesn't depend on flex growth. */}
                <View style={[styles.block, styles.quickActions]}>
                    {quickActions.map((action) => (
                        <Pressable key={action.key} style={styles.quickAction} onPress={action.onPress}>
                            <View style={styles.quickIconTile}>
                                <Ionicons name={action.icon} size={24} color={colors.primary} />
                            </View>
                            <Text style={styles.quickLabel} numberOfLines={1}>{action.label}</Text>
                        </Pressable>
                    ))}
                </View>

                {/* Offers banner: only when the feature is on AND data loaded. */}
                {FEATURES.offers && offers[0] ? (
                    <View style={styles.block}>
                        <View style={styles.offer}>
                            {/* Layer 0: our own transparent artwork, pinned bottom-right. It is square, the same size as the banner height. */}
                            <Image
                                source={require("../../assets/offers/offer-banner.png")}
                                style={styles.offerImage}
                                resizeMode="contain"
                            />
                            {/* Layer 1: text, kept in the left 58% so it never touches the cylinders. */}
                            <View style={styles.offerText}>
                                <Text style={styles.offerTitle}>{offers[0].title}</Text>
                                <Text style={styles.offerDescription}>{offers[0].description}</Text>
                                <Pressable onPress={() => comingSoon("Offers")} style={styles.offerButton}>
                                    <Text style={styles.offerButtonText}>{offers[0].ctaLabel}</Text>
                                </Pressable>
                            </View>
                            {/* Layer 2: the red badge in the top-right corner, over the empty top of the artwork. */}
                            <View style={styles.offerBadge}>
                                <Text style={styles.offerBadgeText}>{offers[0].badge}</Text>
                            </View>
                        </View>
                    </View>
                ) : null}
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.white },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", height: 96, paddingTop: spacing[2], paddingHorizontal: spacing[5] },
    headerSide: { width: 44 },                                   // equal side slots, so the logo is centred
    headerSideRight: { alignItems: "flex-end" },                 // bell sits at the right edge of its slot
    avatar: { width: 44, height: 44, borderRadius: radius.pill, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
    avatarText: { ...type.label, fontFamily: fonts.bold, color: colors.white },
    logo: { width: 220, height: 76 },
    content: { paddingHorizontal: spacing[5], paddingTop: spacing[2], paddingBottom: spacing[10] },
    greeting: { ...type.title, color: colors.textPrimary },
    subtitle: { ...type.body, color: colors.textSecondary, marginBottom: spacing[6] },
    block: { marginTop: spacing[6] },
    moreLink: { ...type.label, color: colors.primary, textAlign: "center", marginTop: spacing[1] },

    quickActions: { flexDirection: "row", justifyContent: "space-between" },
    quickAction: { width: "23%", alignItems: "center", gap: spacing[2] },
    quickIconTile: { width: 60, height: 60, borderRadius: radius.md, backgroundColor: colors.primaryTint, alignItems: "center", justifyContent: "center" },
    quickLabel: { ...type.caption, fontFamily: fonts.semiBold, color: colors.textPrimary, textAlign: "center" },

    offer: { height: OFFER_HEIGHT, backgroundColor: colors.black, borderRadius: radius.xl, overflow: "hidden", padding: spacing[5], justifyContent: "center" },   // justifyContent centres the text block vertically
    offerImage: { position: "absolute", right: 0, bottom: 0, width: OFFER_HEIGHT, height: OFFER_HEIGHT, zIndex: 0 },                                           // square, so contain shows the whole artwork
    offerText: { maxWidth: "58%", zIndex: 1 },
    offerTitle: { ...type.heading, color: colors.white },
    offerDescription: { ...type.body, color: colors.textMuted, marginTop: 2, marginBottom: spacing[3] },
    offerButton: { alignSelf: "flex-start", backgroundColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: spacing[4], paddingVertical: spacing[2] },
    offerButtonText: { ...type.label, color: colors.white },
    offerBadge: { position: "absolute", top: spacing[3], right: spacing[3], width: 44, height: 44, borderRadius: radius.pill, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", zIndex: 2 },
    offerBadgeText: { ...type.heading, color: colors.white },
});
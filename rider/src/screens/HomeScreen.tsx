import { useState } from "react";
import { View, Text, Image, Pressable, StyleSheet, ScrollView, Alert, Linking, Platform, Switch } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";            // keeps the header below the status bar
import { Ionicons } from "@expo/vector-icons";                            // icons
import type { BottomTabScreenProps } from "@react-navigation/bottom-tabs"; // props a tab screen receives
import type { RiderTabParamList } from "../navigation/types";
import { useCurrentOrder } from "../hooks/useCurrentOrder";               // the current job, kept fresh by live updates
import { useAuth } from "../auth/AuthContext";                                     // gives us the rider's name
import { getGreeting, firstName } from "../utils/greeting";
import { formatKsh } from "../utils/format";
import { PrimaryButton } from "../components/PrimaryButton";
import { DeliveryCodeForm } from "../components/DeliveryCodeForm";
import { apiFetch, ApiError } from "../api/client";
import { useOffer } from "../hooks/useOffer";
import { useLocationReporter } from "../hooks/useLocationReporter";
import { OfferCard } from "../components/OfferCard";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { fonts, type } from "../theme/typography";

type Props = BottomTabScreenProps<RiderTabParamList, "Home">;             // gives us navigation.navigate("Profile")

// Backend status -> words a rider understands.
const STATUS_LABELS: Record<string, string> = { ASSIGNED: "Collect", EN_ROUTE: "On the way", AUDIT_IN_PROGRESS: "Enter code" };

export function HomeScreen({ navigation }: Props) {
    const { order, offline, reload } = useCurrentOrder();                 // current delivery + connection state
    const { rider, refresh } = useAuth();
    // Online means anything but OFFLINE. Only this switch turns a rider
    // offline, so the status from sign-in is reliable enough for it.
    const online = !!rider && rider.status !== "OFFLINE";
    const [switching, setSwitching] = useState(false);
    const offerState = useOffer(online, reload);
    const locationDenied = useLocationReporter(online);
    const name = firstName(rider?.name);                                   // "Test Rider" -> "Test"
    const avatarLetter = name.charAt(0).toUpperCase() || "R";       // initial for the avatar, "R" for Rider as a fallback

    // Before the handover the rider goes to the shop, after it to the customer
    const collecting = order?.status === "ASSIGNED";

    // Opens the next stop in whichever map app the phone uses.
    function openMaps() {
        if (!order) return;                                               // nothing to open
        const lat = collecting ? order.vendor.lat : order.address.gpsLat;   // destination coordinates
        const lng = collecting ? order.vendor.lng : order.address.gpsLng;
        if (lat === null || lng === null) {
            Alert.alert("Maps", "This shop has no map position yet.");
            return;
        }
        const url = Platform.select({
            ios: `http://maps.apple.com/?ll=${lat},${lng}`,               // iOS does not understand geo: links
            default: `geo:${lat},${lng}?q=${lat},${lng}`,                 // Android opens its default map app
        });
        Linking.openURL(url!).catch(() => Alert.alert("Maps", "Could not open a maps app on this phone.")); // tell the rider if it fails
    }

    // Go online or offline, then reload the rider so the switch shows
    // what the server actually saved
    async function setOnline(value: boolean) {
        setSwitching(true);
        try {
            await apiFetch("/riders/me/availability", { method: "PATCH", body: { available: value } });
            await refresh();
        } catch (err) {
            if (err instanceof ApiError && err.status === 409) {
                const reason = (err.body as { error?: string } | null)?.error;
                Alert.alert(
                    "Can't go offline yet",
                    reason === "offer_pending" ? "Answer the offer first." : "Finish your current delivery first.",
                );
            } else {
                Alert.alert("No connection", "Couldn't reach the server. Try again.");
            }
        } finally {
            setSwitching(false);
        }
    }

    return (
        <SafeAreaView style={styles.safeArea} edges={["top"]}>            
            {/* Same brand header as the customer app's Home: the lockup centred, the avatar
                floating on the left and the bell on the right, so neither pulls it off-centre. */}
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
                <Pressable
                    onPress={() => navigation.navigate("Profile")}        // tapping the avatar opens Profile
                    style={styles.avatarSlot}
                    hitSlop={8}
                    accessibilityRole="button"                            // screen readers say "button"
                    accessibilityLabel="Open profile"                     // and read this aloud
                >
                    <View style={styles.avatar}>
                        <Text style={styles.avatarText}>{avatarLetter}</Text>
                    </View>
                </Pressable>
                <Pressable
                    onPress={() => Alert.alert("Notifications", "This feature is coming soon.")} // placeholder, same as mobile
                    style={styles.bell}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Notifications"
                >
                    <Ionicons name="notifications" size={24} color={colors.textPrimary} />
                </Pressable>
            </View>

            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
                <Text style={styles.greeting}>{getGreeting(new Date().getHours())},{"\n"}{name}</Text>
                <View style={styles.onlineRow}>
                    <Text style={styles.subtitle}>{online ? "You're online" : "You're offline"}</Text>
                    <Switch
                        value={online}
                        onValueChange={setOnline}
                        disabled={switching}
                        trackColor={{ true: colors.success, false: colors.borderLight }}
                        accessibilityLabel="Online for deliveries"
                    />
                </View>
                {online && locationDenied && (
                    <Text style={styles.warning}>
                        Location is off, so you'll be offered jobs after riders nearby. Turn it on in Settings.
                    </Text>
                )}

                {order ? (
                    // There is a job: show it on the black card.
                    <View style={styles.card}>
                        <View style={styles.cardTop}>
                            <Text style={styles.cardTitle}>Current delivery</Text>
                            {/* Pill built for a dark surface: white on dark red. StatusPill is for light backgrounds. */}
                            <View style={styles.pill}>
                                <Text style={styles.pillText}>{STATUS_LABELS[order.status] ?? order.status}</Text>
                            </View>
                        </View>

                        <Text style={styles.label}>Deliver</Text>
                        <Text style={styles.value}>{order.size} - {order.brand}</Text>

                        <Text style={styles.label}>{collecting ? "Collect from" : "Collected from"}</Text>
                        <Text style={styles.value}>{order.vendor.businessName}</Text>

                        <Text style={styles.label}>Customer</Text>
                        <Text style={styles.value}>{order.customer.name || "Customer"}</Text>
                        <Text style={styles.valueMuted}>{order.customer.phone}</Text>

                        <Text style={styles.label}>Address</Text>
                        <Text style={styles.value}>{order.address.estateName}</Text>

                        <Text style={styles.label}>Amount</Text>
                        <Text style={styles.amount}>{formatKsh(order.totalAmount)}</Text>

                        {order.status === "AUDIT_IN_PROGRESS" ? (
                            // The customer has confirmed the weight and has the code
                            <DeliveryCodeForm onCompleted={reload} />
                        ) : (
                            <>
                                <View style={styles.buttonWrap}>
                                    <PrimaryButton title={collecting ? "Directions to shop" : "Directions to customer"} onPress={openMaps} />
                                </View>
                                <Text style={styles.handover}>
                                    {collecting
                                        ? "At the shop: collect the cylinder. The shop taps \"Handed to rider\", and this screen switches to the customer."
                                        : "At the door: weigh the cylinder with the customer. They confirm the weight in their app and read you a 4-digit code."}
                                </Text>
                            </>
                        )}
                    </View>
                ) : offerState.offer ? (
                    <OfferCard
                        offer={offerState.offer}
                        secondsLeft={offerState.secondsLeft}
                        busy={offerState.busy}
                        onAccept={offerState.accept}
                        onDecline={offerState.decline}
                    />
                ) : (
                    // No job (or the backend is unreachable): same black card, calm message.
                    <View style={[styles.card, styles.emptyCard]}>
                        <Ionicons name={offline ? "cloud-offline-outline" : "bicycle-outline"} size={40} color={colors.textOnDark} />
                        <Text style={styles.emptyTitle}>{offline ? "Can't reach the server" : "No active job right now"}</Text>
                        <Text style={styles.emptyText}>
                            {offline
                                ? "Check that the backend is running and your phone is on the same Wi-Fi."
                                : online
                                    ? "New jobs appear here. You'll have 30 seconds to accept."
                                    : "Go online to start getting jobs."}
                        </Text>
                    </View>
                )}
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.white },                                  // fill the screen, white page
    // The lockup is centred on the page; avatar and bell float either side so they can't pull it off-centre
    brandRow: { alignItems: "center", paddingTop: spacing[3], paddingBottom: spacing[4], paddingHorizontal: spacing[5] },
    brand: { alignItems: "center" },   // logo and tagline share one centre line
    // 48x48 tap targets, level with the middle of the 69-tall logo: 12 top padding + (69 - 48) / 2
    avatarSlot: { position: "absolute", top: spacing[3] + 10, left: spacing[4], width: 48, height: 48, alignItems: "center", justifyContent: "center" },
    bell: { position: "absolute", top: spacing[3] + 10, right: spacing[4], width: 48, height: 48, alignItems: "center", justifyContent: "center" },
    avatar: { width: 44, height: 44, borderRadius: radius.pill, backgroundColor: colors.primaryDark, alignItems: "center", justifyContent: "center" }, // 44dp circle, dark red so white text passes
    avatarText: { ...type.label, fontFamily: fonts.bold, color: colors.white },            // white initial
    // logo-mark.png is 1200 x 375 (3.2 : 1); at 220 wide "GAS" is ~23pt and "MLANGONI" ~16pt
    logo: { width: 220, height: 69 },
    // Uppercase and tracked out to match the logo's own lettering, red dots as in the artwork
    tagline: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, letterSpacing: 1.2, textTransform: "uppercase", color: colors.textPrimary, marginTop: spacing[1] },
    taglineDot: { color: colors.primary },
    content: { paddingHorizontal: spacing[5], paddingTop: spacing[2], paddingBottom: spacing[10] }, // page padding, room above the tab bar
    greeting: { ...type.title, color: colors.textPrimary },                                // "Good afternoon, Test"
    subtitle: { ...type.body, color: colors.textSecondary },                               // "You're online"
    onlineRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing[6] }, // label left, switch right
    warning: { ...type.body, color: colors.error, marginTop: -spacing[4], marginBottom: spacing[6] }, // location-off hint under the switch
    card: { backgroundColor: colors.black, borderRadius: radius.xl, padding: spacing[6] }, // the black card, like the mobile hero
    cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing[2] }, // title left, pill right
    cardTitle: { ...type.heading, color: colors.white },                                   // "Current delivery"
    pill: { backgroundColor: colors.primaryDark, borderRadius: radius.pill, paddingHorizontal: spacing[3], paddingVertical: 4 }, // dark-red capsule
    pillText: { fontFamily: fonts.bold, fontSize: 12, color: colors.white },               // white text, about 5.3:1
    label: { ...type.caption, color: colors.textOnDark, marginTop: spacing[4] },           // small grey label on black
    value: { ...type.label, fontSize: 16, lineHeight: 22, color: colors.white },           // main value text
    valueMuted: { ...type.body, color: colors.textOnDark },                                // phone number line
    amount: { ...type.display, fontSize: 28, lineHeight: 34, color: colors.white },        // the money, prominent
    buttonWrap: { alignSelf: "flex-start", marginTop: spacing[6] },                        // button hugs its text, not full width
    handover: { ...type.body, color: colors.textOnDark, marginTop: spacing[4] },           // what happens on arrival
    emptyCard: { alignItems: "center", gap: spacing[2], paddingVertical: spacing[10] },    // centred empty state
    emptyTitle: { ...type.heading, color: colors.white, textAlign: "center" },             // empty-state headline
    emptyText: { ...type.body, color: colors.textOnDark, textAlign: "center" },            // empty-state hint
});
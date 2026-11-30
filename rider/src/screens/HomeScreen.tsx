import { View, Text, Image, Pressable, StyleSheet, ScrollView, Alert, Linking, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";            // keeps the header below the status bar
import { Ionicons } from "@expo/vector-icons";                            // icons
import type { BottomTabScreenProps } from "@react-navigation/bottom-tabs"; // props a tab screen receives
import type { RiderTabParamList } from "../navigation/types";
import { useCurrentOrder } from "../hooks/useCurrentOrder";               // the polling hook from earlier
import { useAuth } from "../auth/AuthContext";                                     // gives us the rider's name
import { getGreeting, firstName } from "../utils/greeting";
import { formatKsh } from "../utils/format";
import { PrimaryButton } from "../components/PrimaryButton";
import { DeliveryCodeForm } from "../components/DeliveryCodeForm";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { fonts, type } from "../theme/typography";

type Props = BottomTabScreenProps<RiderTabParamList, "Home">;             // gives us navigation.navigate("Profile")

// Backend status -> words a rider understands.
const STATUS_LABELS: Record<string, string> = { ASSIGNED: "Assigned", EN_ROUTE: "On the way", AUDIT_IN_PROGRESS: "Enter code" };

export function HomeScreen({ navigation }: Props) {
    const { order, offline, reload } = useCurrentOrder();                 // current delivery + connection state
    const { rider } = useAuth();   
    const name = firstName(rider?.name);                                   // "Test Rider" -> "Test"
    const avatarLetter = name.charAt(0).toUpperCase() || "R";       // initial for the avatar, "R" for Rider as a fallback

    // Opens the customer's location in whichever map app the phone uses.
    function openMaps() {
        if (!order) return;                                               // nothing to open
        const { gpsLat, gpsLng } = order.address;                         // destination coordinates
        const url = Platform.select({
            ios: `http://maps.apple.com/?ll=${gpsLat},${gpsLng}`,         // iOS does not understand geo: links
            default: `geo:${gpsLat},${gpsLng}?q=${gpsLat},${gpsLng}`,     // Android opens its default map app
        });
        Linking.openURL(url!).catch(() => Alert.alert("Maps", "Could not open a maps app on this phone.")); // tell the rider if it fails
    }

    return (
        <SafeAreaView style={styles.safeArea} edges={["top"]}>            
            {/* Header: avatar | logo | bell. Equal side slots keep the logo centred. */}
            <View style={styles.header}>
                <View style={styles.headerSide}>
                    <Pressable
                        onPress={() => navigation.navigate("Profile")}    // tapping the avatar opens Profile
                        style={styles.avatar}
                        accessibilityRole="button"                        // screen readers say "button"
                        accessibilityLabel="Open profile"                 // and read this aloud
                    >
                        <Text style={styles.avatarText}>{avatarLetter}</Text>
                    </Pressable>
                </View>
                <Image source={require("../../assets/brand/logo.jpeg")} style={styles.logo} resizeMode="contain" accessibilityLabel="Gas Mlangoni" />
                <View style={[styles.headerSide, styles.headerSideRight]}>
                    <Pressable
                        onPress={() => Alert.alert("Notifications", "This feature is coming soon.")} // placeholder, same as mobile
                        style={styles.bell}                               // 44x44 tap area
                        accessibilityRole="button"
                        accessibilityLabel="Notifications"
                    >
                        <Ionicons name="notifications-outline" size={26} color={colors.textPrimary} />
                    </Pressable>
                </View>
            </View>

            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
                <Text style={styles.greeting}>{getGreeting(new Date().getHours())},{"\n"}{name}</Text>
                <Text style={styles.subtitle}>Ready for the next delivery.</Text>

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
                                    <PrimaryButton title="Open in Maps" onPress={openMaps} />
                                </View>
                                <Text style={styles.handover}>
                                    At the door: weigh the cylinder with the customer. They confirm the weight in their app and read you a 4-digit code.
                                </Text>
                            </>
                        )}
                    </View>
                ) : (
                    // No job (or the backend is unreachable): same black card, calm message.
                    <View style={[styles.card, styles.emptyCard]}>
                        <Ionicons name={offline ? "cloud-offline-outline" : "bicycle-outline"} size={40} color={colors.textOnDark} />
                        <Text style={styles.emptyTitle}>{offline ? "Can't reach the server" : "No active job right now"}</Text>
                        <Text style={styles.emptyText}>
                            {offline
                                ? "Check that the backend is running and your phone is on the same Wi-Fi."
                                : "New jobs appear here as soon as one is assigned to you."}
                        </Text>
                    </View>
                )}
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.white },                                  // fill the screen, white page
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", height: 96, paddingTop: spacing[2], paddingHorizontal: spacing[5] }, // avatar | logo | bell in a row
    headerSide: { width: 44 },                                                             // equal side slots keep the logo centred
    headerSideRight: { alignItems: "flex-end" },                                           // bell sits at the right edge
    avatar: { width: 44, height: 44, borderRadius: radius.pill, backgroundColor: colors.primaryDark, alignItems: "center", justifyContent: "center" }, // 44dp circle, dark red so white text passes
    avatarText: { ...type.label, fontFamily: fonts.bold, color: colors.white },            // white initial
    bell: { width: 44, height: 44, alignItems: "flex-end", justifyContent: "center" },     // 44dp tap area
    logo: { width: 220, height: 76 },                                                      // same size as mobile
    content: { paddingHorizontal: spacing[5], paddingTop: spacing[2], paddingBottom: spacing[10] }, // page padding, room above the tab bar
    greeting: { ...type.title, color: colors.textPrimary },                                // "Good afternoon, Test"
    subtitle: { ...type.body, color: colors.textSecondary, marginBottom: spacing[6] },     // supporting line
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
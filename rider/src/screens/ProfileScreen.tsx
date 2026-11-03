import { View, Text, StyleSheet, Pressable, Alert, ScrollView, Linking } from "react-native"; // building blocks, Alert = native popup
import { SafeAreaView } from "react-native-safe-area-context";       // keeps content below the status bar
import { Ionicons } from "@expo/vector-icons";                       // icon set
import { Card } from "../components/Card";                           // the shared white bordered box
import { RIDER_NAME, RIDER_PHONE } from "../config/rider";           // placeholder identity until rider login exists
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { fonts, type } from "../theme/typography";

type IconName = keyof typeof Ionicons.glyphMap;                      // only real icon names are allowed

// One tappable row in a menu.
interface MenuEntry {
    key: string;              // unique id so React can track the row
    label: string;            // main text on the left
    detail?: string;          // optional grey text on the right
    icon: IconName;           // icon in the tinted tile
    onPress?: () => void;     // what a tap does; no onPress means the row is unavailable
}

// A titled group of rows.
interface MenuSection {
    title: string;            // heading above the group
    items: MenuEntry[];       // the rows
}

// Placeholder number until a real support line exists.
const SUPPORT_PHONE = "0700 000 000";

// Stand-in for features that don't exist yet.
function comingSoon(feature: string) {
    Alert.alert(feature, "This feature is coming soon.");
}

// Opens the phone dialer with the support number filled in.
function callSupport() {
    const digits = SUPPORT_PHONE.replace(/\s/g, "");                  // "0700 000 000" -> "0700000000"
    Linking.openURL(`tel:${digits}`).catch(() =>                      // if the phone cannot dial...
        Alert.alert("Call support", `Call us on ${SUPPORT_PHONE}`)    // ...show the number instead
    );
}

// Menu content lives outside the component so it is not rebuilt on every render.
const MENU_SECTIONS: MenuSection[] = [
    {
        title: "Account",
        items: [
            { key: "payout", label: "Payout method", detail: "M-Pesa", icon: "card-outline", onPress: () => comingSoon("Payout method") },
            { key: "notifications", label: "Notifications", detail: "Coming soon", icon: "notifications-outline" },
        ],
    },
    {
        title: "Help",
        items: [
            { key: "support", label: "Call support", detail: SUPPORT_PHONE, icon: "call-outline", onPress: callSupport },
            { key: "about", label: "About Gas Mlangoni", icon: "information-circle-outline", onPress: () => comingSoon("About Gas Mlangoni") },
        ],
    },
];

// Turns "Test Rider" into "TR"; falls back to "R" when there is no name.
function getInitials(name?: string) {
    const initials = (name ?? "")      // "" if name is undefined, so .trim() cannot crash
        .trim()                        // remove spaces at both ends
        .split(/\s+/)                  // split on any run of spaces
        .filter(Boolean)               // drop empty pieces
        .map((part) => part[0])        // first letter of each word
        .join("")                      // glue them together
        .slice(0, 2)                   // keep at most two letters
        .toUpperCase();                // capitals
    return initials || "R";            // "R" for Rider as a fallback
}

// One row inside a section card.
function MenuRow({ item, isLast }: { item: MenuEntry; isLast: boolean }) {
    const disabled = !item.onPress;                                   // no action means unavailable
    return (
        <Pressable
            onPress={item.onPress}                                    // run the row's action
            disabled={disabled}                                       // ignore taps on unavailable rows
            accessibilityRole="button"                                // screen readers say "button"
            accessibilityLabel={item.detail ? `${item.label}, ${item.detail}` : item.label} // read label and detail together
            accessibilityState={{ disabled }}                         // announce when a row is unavailable
            android_ripple={{ color: colors.borderLight }}            // Android tap ripple
            style={({ pressed }) => [
                styles.row,                                           // layout
                !isLast && styles.rowDivider,                         // divider line except under the last row
                pressed && styles.rowPressed,                         // grey wash while pressed
            ]}
        >
            {/* soft red tile gives every icon the same anchor on the left */}
            <View style={styles.iconTile}>
                <Ionicons name={item.icon} size={20} color={colors.primary} />
            </View>
            {/* flex: 1 pushes the detail and chevron to the right edge */}
            <Text style={[styles.rowLabel, disabled && styles.rowLabelDisabled]} numberOfLines={1}>
                {item.label}
            </Text>
            {/* show the detail text only if this row has one */}
            {item.detail ? <Text style={styles.rowDetail}>{item.detail}</Text> : null}
            {/* hide the chevron on unavailable rows */}
            {!disabled ? <Ionicons name="chevron-forward" size={18} color={colors.textMuted} /> : null}
        </Pressable>
    );
}

export function ProfileScreen() {
    // There is no rider login yet, so there is nothing to log out of.
    function handleLogout() {
        Alert.alert("Log out", "Rider login is coming soon, so there is nothing to log out of yet.");
    }

    return (
        // top edge only: the tab bar already handles the bottom
        <SafeAreaView style={styles.safeArea} edges={["top"]}>
            <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
                {/* Screen title */}
                <Text style={styles.header}>Profile</Text>

                {/* Identity card: avatar on the left, name and phone on the right */}
                <Card style={styles.identityCard}>
                    <View style={styles.avatar}>
                        <Text style={styles.avatarText}>{getInitials(RIDER_NAME)}</Text>
                    </View>
                    {/* flex: 1 makes this take the leftover width, so long names cannot push content off-screen */}
                    <View style={styles.identityText}>
                        <Text style={styles.name} numberOfLines={1}>{RIDER_NAME}</Text>
                        <Text style={styles.phone}>{RIDER_PHONE}</Text>
                    </View>
                </Card>

                {/* One titled card per section; .map turns the data into UI */}
                {MENU_SECTIONS.map((section) => (
                    <View key={section.title} style={styles.section}>
                        <Text style={styles.sectionTitle}>{section.title}</Text>
                        <Card style={styles.sectionCard}>
                            {section.items.map((item, index) => (
                                <MenuRow key={item.key} item={item} isLast={index === section.items.length - 1} />
                            ))}
                        </Card>
                    </View>
                ))}

                {/* Outlined red log out button; style is a function so it can react to the pressed state */}
                <Pressable
                    onPress={handleLogout}
                    accessibilityRole="button"
                    accessibilityLabel="Log out"
                    style={({ pressed }) => [styles.logoutButton, pressed && styles.logoutButtonPressed]}
                >
                    <Ionicons name="log-out-outline" size={20} color={colors.error} />
                    <Text style={styles.logoutText}>Log out</Text>
                </Pressable>
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.white },                                   // fill the screen, white page
    container: { padding: spacing[5], paddingBottom: spacing[10] },                         // 20 padding, extra room above the tab bar
    header: { ...type.display, color: colors.textPrimary, marginBottom: spacing[5] },       // big screen title

    identityCard: { flexDirection: "row", alignItems: "center", marginBottom: spacing[6] }, // children side by side, vertically centred
    avatar: { width: 64, height: 64, borderRadius: radius.pill, backgroundColor: colors.primaryDark, alignItems: "center", justifyContent: "center", marginRight: spacing[4] }, // 64dp circle, dark red so white text passes
    avatarText: { ...type.title, color: colors.white },                                     // white initials
    identityText: { flex: 1 },                                                              // take the remaining row width
    name: { ...type.heading, color: colors.textPrimary, marginBottom: spacing[1] },         // rider name
    phone: { ...type.body, color: colors.textSecondary },                                   // rider phone

    section: { marginBottom: spacing[5] },                                                  // space between groups
    sectionTitle: { ...type.label, color: colors.textSecondary, marginBottom: spacing[2], marginLeft: spacing[1] }, // "Account", "Help"
    sectionCard: { padding: 0, overflow: "hidden" },                                        // rows go edge to edge; clip to the card's corners

    row: { flexDirection: "row", alignItems: "center", minHeight: 52, paddingVertical: spacing[3], paddingHorizontal: spacing[4] }, // 52dp minimum, above the 44dp touch target
    rowDivider: { borderBottomWidth: 1, borderBottomColor: colors.borderLight },            // thin line between rows
    rowPressed: { backgroundColor: colors.whiteSoft },                                      // feedback while pressed
    iconTile: { width: 36, height: 36, borderRadius: radius.sm, backgroundColor: colors.primaryTint, alignItems: "center", justifyContent: "center", marginRight: spacing[3] }, // pale red square behind the icon
    rowLabel: { ...type.label, flex: 1, color: colors.textPrimary },                        // main row text; flex: 1 pushes the rest right
    rowLabelDisabled: { color: colors.textMuted },                                          // unavailable rows look dimmer
    rowDetail: { ...type.body, color: colors.textMuted, marginHorizontal: spacing[2] },     // grey detail text

    logoutButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing[2], marginTop: spacing[4], minHeight: 48, borderRadius: radius.md, borderWidth: 1, borderColor: colors.error }, // outline only, in red
    logoutButtonPressed: { backgroundColor: colors.errorTint },                             // light red wash while pressed
    logoutText: { ...type.label, fontFamily: fonts.bold, color: colors.error },             // red bold label
});
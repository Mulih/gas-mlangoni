import { useCallback, useState } from "react";
import { View, Text, StyleSheet, Pressable, Alert, ScrollView, Linking } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";   // room for the status bar inside the black hero
import { setStatusBarStyle } from "expo-status-bar";
import Constants from "expo-constants";   // reads app.json at runtime, for the version number
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useCustomer } from "../context/CustomerContext";
import { api } from "../api/client";
import { colors } from "../theme/colors";
import { dark } from "../theme/dark";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { fonts, type } from "../theme/typography";

// only real Ionicons names are allowed
type IconName = keyof typeof Ionicons.glyphMap;

// Describes one tappable row in a menu
interface MenuEntry {
    key: string;        // Unique id to allow React to track the row between renders
    label: string;      // main text on the left
    detail?: string;
    icon: IconName;     // line icon on the left
    onPress?: () => void; // action on tap; none = unavailable row
}

// "1.0.0" from app.json's "version"; support asks for it when a customer reports a problem
const APP_VERSION = Constants.expoConfig?.version ?? "unknown";

// Placeholder number - TBD: replace with real support when we acquire one
const SUPPORT_PHONE = "0700 000 000";

// Stand-in for features that don't exist yet
function comingSoon(feature: string) {
    Alert.alert(feature, "This feature is coming soon.");
}

// Open the phone dialer with the support number filled in
function callSupport() {
    const digits = SUPPORT_PHONE.replace(/\s/g, "");
    Linking.openURL(`tel:${digits}`).catch(() =>
        Alert.alert("Call support", `Call us on ${SUPPORT_PHONE}`)
    );
}

// "+254778383217" -> "+254 778 383 217", easier to read at a glance
function formatPhone(phone: string): string {
    return phone.replace(/^(\+254)(\d{3})(\d{3})(\d{3})$/, "$1 $2 $3 $4");
}

// Turns "Alvin Mulih" into "AM"; falls back to "G" when there is no name.
function getInitials(name?: string | null) {
    const initials = (name ?? "")
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((part) => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();
    return initials || "G";
}

// One plain row inside a white group: line icon, label, optional detail, chevron.
function MenuRow({ item, isLast }: { item: MenuEntry; isLast: boolean }) {
    const disabled = !item.onPress;  // no action == unavailable row
    return (
        <Pressable
            onPress={item.onPress}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityState={{ disabled }}
            android_ripple={{ color: colors.borderLight }}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
        >
            <Ionicons name={item.icon} size={22} color={disabled ? colors.textMuted : colors.textPrimary} />
            {/* the divider sits under the text only, not under the icon */}
            <View style={[styles.rowBody, !isLast && styles.rowDivider]}>
                <Text style={[styles.rowLabel, disabled && styles.rowLabelDisabled]} numberOfLines={1}>
                    {item.label}
                </Text>
                {item.detail ? <Text style={styles.rowDetail} numberOfLines={1}>{item.detail}</Text> : null}
                {!disabled ? <Ionicons name="chevron-forward" size={18} color={colors.textMuted} /> : null}
            </View>
        </Pressable>
    );
}

// A titled white rounded block of rows on the grey page
function Group({ title, items }: { title: string; items: MenuEntry[] }) {
    return (
        <View>
            <Text style={styles.groupTitle} accessibilityRole="header">{title}</Text>
            <View style={styles.group}>
                {items.map((item, index) => (
                    <MenuRow key={item.key} item={item} isLast={index === items.length - 1} />
                ))}
            </View>
        </View>
    );
}

export function ProfileScreen() {
    const { customer, logout } = useCustomer();
    const insets = useSafeAreaInsets();
    const [firstEstate, setFirstEstate] = useState<string | null>(null);   // the first saved address, for its row

    // Every time Profile comes to the front:
    // - white status bar icons over the black hero, dark again when it leaves
    //   (tab screens stay mounted, so a <StatusBar> here would leak into the other tabs);
    // - the saved addresses, which can change on Place Order.
    useFocusEffect(
        useCallback(() => {
            setStatusBarStyle("light");
            let active = true;   // false once Profile loses focus, so a late answer is ignored
            api.get<{ addresses: { estateName: string }[] }>("/customers/me")
                .then((me) => { if (active) setFirstEstate(me.addresses[0]?.estateName ?? null); })
                .catch(() => {});   // the row just shows no estate
            return () => {
                active = false;
                setStatusBarStyle("dark");
            };
        }, [])
    );

    function handleLogout() {
        // Confirm first: logging out wipes stored identity and can't be undone.
        Alert.alert("Log out", "Are you sure you want to log out?", [
            { text: "Cancel", style: "cancel" },
            { text: "Log out", style: "destructive", onPress: logout },
        ]);
    }

    function handleDeleteAccount() {
        // Required by Google Play and Apple for any app with sign-up, and the customer's
        // right under Kenya's Data Protection Act. TBD: real flow (confirm by SMS code,
        // then the backend erases or anonymises the customer's data).
        Alert.alert(
            "Delete account",
            "Deleting your account removes your profile, saved addresses and order history. This is coming soon. Until then, call support and we'll delete it for you.",
            [
                { text: "Cancel", style: "cancel" },
                { text: "Call support", onPress: callSupport },
            ]
        );
    }

    const account: MenuEntry[] = [
        // TBD: edit screen for name and email (the phone changes only with a new SMS code)
        { key: "details", label: "Personal details", icon: "person-outline", onPress: () => comingSoon("Personal details") },
        { key: "addresses", label: "Saved addresses", detail: firstEstate ?? undefined, icon: "location-outline", onPress: () => comingSoon("Saved addresses") },
        // M-Pesa is the only payment method for now
        { key: "payment", label: "Payment methods", detail: "M-Pesa", icon: "card-outline", onPress: () => comingSoon("Payment methods") },
        // Only customers who signed in with Google have an email
        {
            key: "google",
            label: "Google",
            detail: customer?.email ? "Connected" : "Not connected",
            icon: "logo-google",
            onPress: () => comingSoon("Linked accounts"),
        },
    ];
    const preferences: MenuEntry[] = [
        { key: "notifications", label: "Notifications", detail: "Coming soon", icon: "notifications-outline" },
        { key: "language", label: "Language", detail: "English", icon: "language-outline" },
    ];
    const help: MenuEntry[] = [
        { key: "faqs", label: "Help and FAQs", icon: "help-circle-outline", onPress: () => comingSoon("Help and FAQs") },
        { key: "support", label: "Call support", detail: SUPPORT_PHONE, icon: "call-outline", onPress: callSupport },
        // TBD: open the pages on the landing site once it is live
        { key: "terms", label: "Terms of service", icon: "document-text-outline", onPress: () => comingSoon("Terms of service") },
        { key: "privacy", label: "Privacy policy", icon: "shield-checkmark-outline", onPress: () => comingSoon("Privacy policy") },
    ];

    return (
        <ScrollView style={styles.page} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
            {/* The black hero runs up under the status bar; its padding keeps the content clear of it */}
            <View style={[styles.hero, { paddingTop: insets.top + spacing[4] }]}>
                <View style={styles.heroTop}>
                    <View style={styles.avatar} accessible={false}>
                        <Text style={styles.avatarText}>{getInitials(customer?.name)}</Text>
                    </View>
                    {/* Placeholder: real edit screen comes later. */}
                    <Pressable
                        onPress={() => comingSoon("Edit profile")}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel="Edit profile"
                        style={({ pressed }) => [styles.edit, pressed && styles.editPressed]}
                    >
                        <Text style={styles.editText}>Edit</Text>
                    </Pressable>
                </View>

                <Text style={styles.name} accessibilityRole="header" numberOfLines={2}>
                    {customer?.name || "Your profile"}
                </Text>
                {customer?.phone ? <Text style={styles.contact}>{formatPhone(customer.phone)}</Text> : null}
                {customer?.email ? <Text style={styles.contact} numberOfLines={1}>{customer.email}</Text> : null}
            </View>

            <View style={styles.body}>
                <Group title="Account" items={account} />
                <Group title="Preferences" items={preferences} />
                <Group title="Help and legal" items={help} />

                {/* The session actions sit apart, in red: the only things here that undo something */}
                <View style={styles.group}>
                    <Pressable
                        onPress={handleLogout}
                        accessibilityRole="button"
                        style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                    >
                        <Ionicons name="log-out-outline" size={22} color={colors.primaryDark} />
                        <View style={[styles.rowBody, styles.rowDivider]}>
                            <Text style={styles.dangerText}>Log out</Text>
                        </View>
                    </Pressable>
                    <Pressable
                        onPress={handleDeleteAccount}
                        accessibilityRole="button"
                        style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                    >
                        <Ionicons name="trash-outline" size={22} color={colors.primaryDark} />
                        <View style={styles.rowBody}>
                            <Text style={styles.dangerText}>Delete account</Text>
                        </View>
                    </Pressable>
                </View>

                <Text style={styles.version}>Gas Mlangoni version {APP_VERSION}</Text>
            </View>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    page: { flex: 1, backgroundColor: colors.whiteSoft },     // light grey, so the white groups stand out
    scroll: { paddingBottom: spacing[10] },                   // room above the tab bar

    hero: { backgroundColor: dark.page, paddingHorizontal: spacing[6], paddingBottom: spacing[7] },
    heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing[5] },
    avatar: { width: 64, height: 64, borderRadius: radius.pill, backgroundColor: colors.white, alignItems: "center", justifyContent: "center" },
    avatarText: { fontFamily: fonts.extraBold, fontSize: 22, color: colors.black },
    edit: { paddingHorizontal: spacing[4], paddingVertical: 6, borderRadius: radius.pill, borderWidth: 1, borderColor: dark.fieldLine },
    editPressed: { backgroundColor: dark.field },
    editText: { fontFamily: fonts.semiBold, fontSize: 14, color: dark.text },
    // The same headline style as sign-in
    name: { fontFamily: fonts.extraBold, fontSize: 34, lineHeight: 38, letterSpacing: -0.8, color: dark.text },
    contact: { ...type.body, fontSize: 15, lineHeight: 22, color: dark.textDim, marginTop: spacing[1] },

    body: { paddingHorizontal: spacing[5], paddingTop: spacing[5], gap: spacing[5] },
    groupTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.textSecondary, marginBottom: spacing[2], marginLeft: spacing[1] },
    group: { backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.borderLight, overflow: "hidden" },

    row: { flexDirection: "row", alignItems: "center", gap: spacing[4], paddingLeft: spacing[4] },
    rowBody: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing[2], minHeight: 56, paddingRight: spacing[4] },
    rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderLight },
    rowPressed: { opacity: 0.6 },
    rowLabel: { fontFamily: fonts.semiBold, fontSize: 16, flex: 1, color: colors.textPrimary },
    rowLabelDisabled: { color: colors.textMuted },
    rowDetail: { ...type.body, fontSize: 15, color: colors.textSecondary, maxWidth: "45%" },

    dangerText: { fontFamily: fonts.bold, fontSize: 16, color: colors.primaryDark },
    version: { ...type.body, fontSize: 13, color: colors.textMuted, textAlign: "center" },
});

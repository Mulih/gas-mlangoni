import { useState } from "react";
import { View, Text, StyleSheet, Pressable, Alert, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Card } from "../components/Card";
import { useAuth } from "../auth/AuthContext";
import { ApiError } from "../api/client";
import { SUPPORT_PHONE, callSupport } from "../utils/support";
import { currentPosition, locationErrorMessage } from "../utils/location";
import { formatPhone } from "../utils/phone";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { fonts, type } from "../theme/typography";

type IconName = keyof typeof Ionicons.glyphMap;

// One row in a menu. No onPress means the row is information only.
interface MenuEntry {
    key: string;
    label: string;
    detail?: string;
    icon: IconName;
    onPress?: () => void;
}

interface MenuSection {
    title: string;
    items: MenuEntry[];
}

// Stand-in for features that don't exist yet
function comingSoon(feature: string) {
    Alert.alert(feature, "This feature is coming soon.");
}

// Turns "Mama Njeri Gas" into "MN"; "S" for Shop as a fallback
function getInitials(name?: string) {
    const initials = (name ?? "")
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((part) => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();
    return initials || "S";
}

function MenuRow({ item, isLast }: { item: MenuEntry; isLast: boolean }) {
    const tappable = !!item.onPress;
    return (
        <Pressable
            onPress={item.onPress}
            disabled={!tappable}
            accessibilityRole={tappable ? "button" : "text"}
            accessibilityLabel={item.detail ? `${item.label}, ${item.detail}` : item.label}
            android_ripple={tappable ? { color: colors.borderLight } : undefined}
            style={({ pressed }) => [styles.row, !isLast && styles.rowDivider, pressed && tappable && styles.rowPressed]}
        >
            <View style={styles.iconTile}>
                <Ionicons name={item.icon} size={20} color={colors.primary} />
            </View>
            <Text style={styles.rowLabel} numberOfLines={1}>{item.label}</Text>
            {item.detail ? <Text style={styles.rowDetail} numberOfLines={1}>{item.detail}</Text> : null}
            {tappable ? <Ionicons name="chevron-forward" size={18} color={colors.textMuted} /> : null}
        </Pressable>
    );
}

export function ProfileScreen() {
    const { vendor, updateShop, signOut } = useAuth();
    const [moving, setMoving] = useState(false);

    // Moves the shop's pin to where the phone is now
    function confirmMovePin() {
        Alert.alert("Update shop location", "Are you inside your shop now? We'll pin it where your phone is.", [
            { text: "Cancel", style: "cancel" },
            { text: "Yes, pin it here", onPress: () => void movePin() },
        ]);
    }

    async function movePin() {
        setMoving(true);
        try {
            const { lat, lng } = await currentPosition();
            await updateShop({ lat, lng });
            Alert.alert("Location updated", "Your shop is pinned where you are now.");
        } catch (err) {
            Alert.alert("Location", err instanceof ApiError ? "Couldn't save. Try again." : locationErrorMessage(err));
        } finally {
            setMoving(false);
        }
    }

    function handleLogout() {
        Alert.alert("Log out of Gas Mlangoni", "You won't get new orders until you sign in again.", [
            { text: "Cancel", style: "cancel" },
            { text: "Log out", style: "destructive", onPress: () => void signOut() },
        ]);
    }

    const sections: MenuSection[] = [
        {
            title: "Shop",
            items: [
                { key: "payout", label: "Payout number", detail: vendor?.payoutPhone ? formatPhone(vendor.payoutPhone) : "Not set", icon: "card-outline" },
                { key: "permit", label: "EPRA permit", detail: vendor?.epraPermitNumber ?? "Not set", icon: "document-text-outline" },
                {
                    key: "location",
                    label: "Shop location",
                    detail: moving ? "Finding you…" : vendor?.lat !== null && vendor?.lat !== undefined ? "Pinned" : "Not pinned",
                    icon: "location-outline",
                    onPress: moving ? undefined : confirmMovePin,
                },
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

    return (
        <SafeAreaView style={styles.safeArea} edges={["top"]}>
            <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
                <Text style={styles.header}>Profile</Text>

                <Card style={styles.identityCard}>
                    <View style={styles.avatar}>
                        <Text style={styles.avatarText}>{getInitials(vendor?.businessName)}</Text>
                    </View>
                    <View style={styles.identityText}>
                        <Text style={styles.name} numberOfLines={1}>{vendor?.businessName}</Text>
                        {vendor?.email ? <Text style={styles.email} numberOfLines={1}>{vendor.email}</Text> : null}
                        <View style={styles.verified}>
                            <Ionicons name="shield-checkmark" size={14} color={colors.success} />
                            <Text style={styles.verifiedText}>Approved shop</Text>
                        </View>
                    </View>
                </Card>

                {sections.map((section) => (
                    <View key={section.title} style={styles.section}>
                        <Text style={styles.sectionTitle}>{section.title}</Text>
                        <Card style={styles.sectionCard}>
                            {section.items.map((item, index) => (
                                <MenuRow key={item.key} item={item} isLast={index === section.items.length - 1} />
                            ))}
                        </Card>
                    </View>
                ))}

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
    safeArea: { flex: 1, backgroundColor: colors.white },
    container: { padding: spacing[5], paddingBottom: spacing[10] },
    header: { ...type.display, color: colors.textPrimary, marginBottom: spacing[5] },

    identityCard: { flexDirection: "row", alignItems: "center", marginBottom: spacing[6] },
    avatar: { width: 64, height: 64, borderRadius: radius.pill, backgroundColor: colors.primaryDark, alignItems: "center", justifyContent: "center", marginRight: spacing[4] },
    avatarText: { ...type.title, color: colors.white },
    identityText: { flex: 1 },
    name: { ...type.heading, color: colors.textPrimary, marginBottom: spacing[1] },
    email: { ...type.body, color: colors.textSecondary },
    verified: { flexDirection: "row", alignItems: "center", gap: spacing[1], marginTop: spacing[1] },
    verifiedText: { ...type.caption, color: "#15803D" },   // darker green passes contrast on white

    section: { marginBottom: spacing[5] },
    sectionTitle: { ...type.label, color: colors.textSecondary, marginBottom: spacing[2], marginLeft: spacing[1] },
    sectionCard: { padding: 0, overflow: "hidden" },

    row: { flexDirection: "row", alignItems: "center", minHeight: 52, paddingVertical: spacing[3], paddingHorizontal: spacing[4] },
    rowDivider: { borderBottomWidth: 1, borderBottomColor: colors.borderLight },
    rowPressed: { backgroundColor: colors.whiteSoft },
    iconTile: { width: 36, height: 36, borderRadius: radius.sm, backgroundColor: colors.primaryTint, alignItems: "center", justifyContent: "center", marginRight: spacing[3] },
    rowLabel: { ...type.label, flex: 1, color: colors.textPrimary },
    rowDetail: { ...type.body, color: colors.textMuted, marginHorizontal: spacing[2], maxWidth: "50%" },

    logoutButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing[2], marginTop: spacing[4], minHeight: 48, borderRadius: radius.md, borderWidth: 1, borderColor: colors.error },
    logoutButtonPressed: { backgroundColor: colors.errorTint },
    logoutText: { ...type.label, fontFamily: fonts.bold, color: colors.error },
});

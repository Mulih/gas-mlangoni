import type { ReactNode } from "react";
import { View, Text, Pressable, StyleSheet, Platform, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { BrandHeader } from "./BrandHeader";
import { colors } from "../theme/colors";
import { radius } from "../theme/radius";
import { spacing } from "../theme/spacing";
import { type } from "../theme/typography";

interface Props {
    title: string;
    subtitle?: string;
    onRefresh?: () => void;      // shows a Refresh button on the web (phones pull to refresh instead)
    refreshing?: boolean;
    children: ReactNode;
}

// The frame every signed-in page shares: brand header, page title, and the
// content below it, capped at a readable width on big monitors.
export function Screen({ title, subtitle, onRefresh, refreshing, children }: Props) {
    // RefreshControl (pull to refresh) does nothing in a browser, so the web gets a button
    const showRefreshButton = Platform.OS === "web" && !!onRefresh;
    return (
        // edges top only: the tab bar handles the bottom (phones) or the side (wide screens)
        <SafeAreaView style={styles.safeArea} edges={["top"]}>
            <BrandHeader />
            <View style={styles.body}>
                <View style={styles.titleRow}>
                    <View style={styles.titleText}>
                        <Text style={styles.title} accessibilityRole="header">
                            {title}
                        </Text>
                        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
                    </View>
                    {showRefreshButton ? (
                        <Pressable
                            onPress={onRefresh}
                            disabled={refreshing}
                            accessibilityRole="button"
                            accessibilityLabel={`Refresh ${title}`}
                            accessibilityState={{ disabled: !!refreshing, busy: !!refreshing }}
                            style={({ pressed }) => [styles.refresh, pressed && styles.refreshPressed]}
                        >
                            {refreshing ? (
                                <ActivityIndicator size="small" color={colors.textPrimary} />
                            ) : (
                                <Ionicons name="refresh" size={18} color={colors.textPrimary} />
                            )}
                            <Text style={styles.refreshText}>Refresh</Text>
                        </Pressable>
                    ) : null}
                </View>
                <View style={styles.content}>{children}</View>
            </View>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.page },
    // Centred, at most 1200 wide: very long table rows are hard to follow across a monitor
    body: { flex: 1, width: "100%", maxWidth: 1200, alignSelf: "center" },
    titleRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: spacing[3],
        paddingHorizontal: spacing[5],
        paddingBottom: spacing[3],
    },
    titleText: { flex: 1 },
    title: { ...type.title, color: colors.textPrimary },
    subtitle: { ...type.body, color: colors.textSecondary, marginTop: 2 },
    refresh: {
        flexDirection: "row",
        alignItems: "center",
        gap: spacing[2],
        minHeight: 44,
        paddingHorizontal: spacing[4],
        borderRadius: radius.sm,
        borderWidth: 1,
        borderColor: colors.borderLight,
        backgroundColor: colors.white,
    },
    refreshPressed: { backgroundColor: colors.whiteSoft },
    refreshText: { ...type.label, color: colors.textPrimary },
    content: { flex: 1 },
});

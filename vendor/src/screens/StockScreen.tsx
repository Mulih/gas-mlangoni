import { useCallback, useState } from "react";
import { View, Text, TextInput, Pressable, StyleSheet, FlatList, RefreshControl, Alert, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { apiFetch } from "../api/client";
import { Card } from "../components/Card";
import { PrimaryButton } from "../components/PrimaryButton";
import { formatKsh } from "../utils/format";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { fonts, type } from "../theme/typography";

// One entry of GET /vendors/me/inventory
interface StockItem {
    brand: string;
    size: string;
    quantity: number;          // what the server has saved
    price: number | null;      // what the customer pays; null = not on sale, so it can't be ordered
}

const keyOf = (item: { brand: string; size: string }) => `${item.brand}|${item.size}`;

function StockRow({ item, onSaved }: { item: StockItem; onSaved: (saved: StockItem) => void }) {
    // The number being edited, as text so the field can be empty while typing
    const [draft, setDraft] = useState(String(item.quantity));
    const [saving, setSaving] = useState(false);
    const parsed = /^\d+$/.test(draft) ? Number(draft) : null;   // whole numbers only
    const changed = parsed !== null && parsed !== item.quantity;

    // -1 / +1 buttons; never below zero
    const step = (by: number) => setDraft(String(Math.max(0, (parsed ?? item.quantity) + by)));

    async function save() {
        if (parsed === null) return;
        setSaving(true);
        try {
            const saved = await apiFetch<{ brand: string; size: string; quantity: number }>("/vendors/me/inventory", {
                method: "POST",
                body: { brand: item.brand, size: item.size, quantity: parsed },
            });
            onSaved({ ...item, quantity: saved.quantity });   // the row restarts with the saved number
        } catch {
            Alert.alert("Not saved", "Couldn't reach the server. Try again.");
        } finally {
            setSaving(false);
        }
    }

    const label = `${item.size} ${item.brand}`;
    return (
        <Card style={styles.row}>
            <View style={styles.rowTop}>
                <View style={styles.rowText}>
                    <Text style={styles.product}>{item.size} - {item.brand}</Text>
                    <Text style={styles.meta}>
                        {item.price === null ? "Not on sale yet: no price set" : `Customer pays ${formatKsh(item.price)}`}
                    </Text>
                </View>
                <View style={styles.stepper}>
                    <Pressable onPress={() => step(-1)} disabled={saving} style={styles.stepButton} accessibilityRole="button" accessibilityLabel={`One less ${label}`} hitSlop={4}>
                        <Ionicons name="remove" size={20} color={colors.textPrimary} />
                    </Pressable>
                    <TextInput
                        value={draft}
                        onChangeText={(text) => setDraft(text.replace(/\D/g, "").slice(0, 4))}   // digits only
                        keyboardType="number-pad"
                        style={[styles.quantity, parsed === null && styles.quantityError]}
                        accessibilityLabel={`${label} in stock`}
                        editable={!saving}
                        selectTextOnFocus
                    />
                    <Pressable onPress={() => step(1)} disabled={saving} style={styles.stepButton} accessibilityRole="button" accessibilityLabel={`One more ${label}`} hitSlop={4}>
                        <Ionicons name="add" size={20} color={colors.textPrimary} />
                    </Pressable>
                </View>
            </View>
            {changed ? (
                <View style={styles.saveRow}>
                    {saving ? (
                        <ActivityIndicator color={colors.primaryDark} />
                    ) : (
                        <>
                            <Pressable onPress={() => setDraft(String(item.quantity))} accessibilityRole="button" style={styles.undo} hitSlop={8}>
                                <Text style={styles.undoText}>Undo</Text>
                            </Pressable>
                            <PrimaryButton title={`Save ${parsed}`} onPress={() => void save()} />
                        </>
                    )}
                </View>
            ) : null}
        </Card>
    );
}

export function StockScreen() {
    const [items, setItems] = useState<StockItem[] | null>(null);   // null = not loaded yet
    const [offline, setOffline] = useState(false);
    const [refreshing, setRefreshing] = useState(false);

    const load = useCallback(async () => {
        try {
            setItems(await apiFetch<StockItem[]>("/vendors/me/inventory"));
            setOffline(false);
        } catch {
            setOffline(true);
        }
    }, []);

    // Reload whenever the tab comes on screen: accepting an order takes one out of stock
    useFocusEffect(
        useCallback(() => {
            void load();
        }, [load]),
    );

    async function pullToRefresh() {
        setRefreshing(true);
        await load();
        setRefreshing(false);
    }

    function onSaved(saved: StockItem) {
        setItems((list) => list?.map((i) => (keyOf(i) === keyOf(saved) ? saved : i)) ?? null);
    }

    const total = (items ?? []).reduce((sum, i) => sum + i.quantity, 0);

    return (
        <SafeAreaView style={styles.safeArea} edges={["top"]}>
            <FlatList
                data={items ?? []}
                // The saved quantity is part of the key, so a reload (or a save) starts
                // the row afresh with the server's number instead of an old draft
                keyExtractor={(item) => `${keyOf(item)}:${item.quantity}`}
                contentContainerStyle={styles.content}
                keyboardShouldPersistTaps="handled"
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pullToRefresh} tintColor={colors.primaryDark} />}
                ListHeaderComponent={
                    <>
                        <Text style={styles.header}>Stock</Text>
                        <Text style={styles.intro}>
                            Full cylinders you have now. Each order you accept takes one off; orders only come for what you have.
                        </Text>
                        {items ? <Text style={styles.total}>{total} {total === 1 ? "cylinder" : "cylinders"} in stock</Text> : null}
                        {offline ? <Text style={styles.offline}>Can't reach the server. Pull down to try again.</Text> : null}
                    </>
                }
                ListEmptyComponent={
                    items === null ? (
                        offline ? null : <ActivityIndicator color={colors.primaryDark} style={styles.loading} />
                    ) : (
                        <Text style={styles.emptyText}>No products are on sale yet. Call support to have yours added.</Text>
                    )
                }
                renderItem={({ item }) => <StockRow item={item} onSaved={onSaved} />}
                ItemSeparatorComponent={() => <View style={styles.separator} />}
            />
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.white },
    content: { padding: spacing[5], paddingBottom: spacing[10], flexGrow: 1 },
    header: { ...type.display, color: colors.textPrimary, marginBottom: spacing[2] },
    intro: { ...type.body, color: colors.textSecondary, marginBottom: spacing[3] },
    total: { ...type.label, color: colors.textPrimary, marginBottom: spacing[4] },
    offline: { ...type.body, color: colors.error, marginBottom: spacing[4] },
    loading: { marginTop: spacing[10] },
    separator: { height: spacing[3] },
    row: { gap: spacing[3] },
    rowTop: { flexDirection: "row", alignItems: "center", gap: spacing[3] },
    rowText: { flex: 1 },
    product: { ...type.heading, color: colors.textPrimary },
    meta: { ...type.body, color: colors.textSecondary },
    stepper: { flexDirection: "row", alignItems: "center", gap: spacing[1] },
    stepButton: { width: 40, height: 44, alignItems: "center", justifyContent: "center", borderRadius: radius.sm, backgroundColor: colors.whiteSoft },
    quantity: {
        width: 56, height: 44, textAlign: "center", fontFamily: fonts.bold, fontSize: 18, color: colors.textPrimary,
        borderWidth: 1, borderColor: colors.borderLight, borderRadius: radius.sm,
    },
    quantityError: { borderColor: colors.error },
    saveRow: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: spacing[4] },
    undo: { minHeight: 44, justifyContent: "center" },
    undoText: { ...type.label, color: colors.textSecondary },
    emptyText: { ...type.body, color: colors.textSecondary, textAlign: "center", marginTop: spacing[10] },
});

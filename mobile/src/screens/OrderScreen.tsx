import { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator } from "react-native";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Ionicons } from "@expo/vector-icons";
import type { RootStackParamList } from "../navigation/types";
import { AddressAutocomplete } from "../components/AddressAutocomplete";
import { useAddresses } from "../context/AddressContext";
import { api, ApiError } from "../api/client";
import { PrimaryButton } from "../components/PrimaryButton";
import { formatKsh } from "../utils/orders";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { fonts, type } from "../theme/typography";
import { Card } from "../components/Card";

type Props = NativeStackScreenProps<RootStackParamList, "Order">;

// What GET /catalogue returns: brands and sizes an open vendor near the
// address has in stock. The server picks the vendor when the order is placed.
interface CatalogItem { brand: string; size: string; price: string }

const DELIVERY_MODES = [
    // No time promise: how long it takes depends on which shop and rider accept
    { value: "ON_DEMAND" as const, label: "On-Demand", description: "As soon as possible" },
    { value: "SCHEDULED" as const, label: "Scheduled", description: "Choose a later time" },
];

const SIZE_DESCRIPTIONS: Record<string, string> = {
    "6kg": "Ideal for small homes",
    "13kg": "Most popular",
    "50kg": "For businesses",
};

export function OrderScreen({ route, navigation }: Props) {
    const preselect = route.params;   // set by "Refill now" on Home; undefined otherwise
    // The same "Delivering to" as Home's header: changing it here changes it there too
    const { addresses, selected, loading, error: addressError, select, add } = useAddresses();
    const selectedAddressId = selected?.id ?? null;
    const [orderType, setOrderType] = useState<"REFILL" | "NEW_CYLINDER">("REFILL");
    const [catalog, setCatalog] = useState<CatalogItem[]>([]);
    const [selectedItem, setSelectedItem] = useState<CatalogItem | null>(null);
    const [changingAddress, setChangingAddress] = useState(false);
    const [deliveryMode, setDeliveryMode] = useState<"ON_DEMAND" | "SCHEDULED">("ON_DEMAND");
    const [catalogLoading, setCatalogLoading] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Every time the delivery address changes, ask what can be delivered there
    useEffect(() => {
        if (!selectedAddressId) {
            setCatalog([]);
            return;
        }
        let active = true;   // false once a newer address is picked, so a slow old answer is ignored
        setCatalogLoading(true);
        api.get<CatalogItem[]>(`/catalogue?addressId=${selectedAddressId}`)
            .then((items) => {
                if (!active) return;
                setCatalog(items);
                // Keep the chosen cylinder only if it's still available at the new address.
                // Nothing chosen yet: pick the one "Refill now" asked for, if it's available here.
                setSelectedItem((current) => {
                    const wanted = current ?? preselect;
                    return items.find((i) => i.brand === wanted?.brand && i.size === wanted?.size) ?? null;
                });
            })
            .catch((err) => {
                if (active) setError(err instanceof ApiError ? err.message : "Failed to load cylinders");
            })
            .finally(() => {
                if (active) setCatalogLoading(false);
            });
        return () => { active = false; };
    }, [selectedAddressId]);


    async function handlePlaceOrder() {
        if (!selectedItem || !selectedAddressId) {
            setError("Please select a cylinder and delivery address");
            return;
        }
        setSubmitting(true);
        setError(null);
        try {
            const order = await api.post<{ id: string; totalAmount: string }>("/customers/me/orders", {
                addressId: selectedAddressId,
                brand: selectedItem.brand, size: selectedItem.size, deliveryMode, orderType,
            });
            navigation.navigate("Payment", { orderId: order.id, totalAmount: order.totalAmount });
        } catch (err) {
            if (err instanceof ApiError && err.message === "not_available_here") {
                setError("No vendor near this address has that cylinder right now. Try another size or brand.");
            } else {
                setError(err instanceof ApiError ? err.message : "Failed to place order");
            }
        } finally {
            setSubmitting(false);
        }
    }

    if (loading) {
        return <View style={styles.centered}><ActivityIndicator color={colors.primary} size="large" /></View>;
    }
    const selectedAddress = selected;

    return (
        <ScrollView style={styles.container} contentContainerStyle={styles.content}>
            <View style={styles.tabRow}>
                <Pressable style={[styles.tab, orderType === "REFILL" && styles.tabActive]} onPress={() => setOrderType("REFILL")}>
                    <Text style={[styles.tabText, orderType === "REFILL" && styles.tabTextActive]}>Refill</Text>
                </Pressable>
                <Pressable style={[styles.tab, orderType === "NEW_CYLINDER" && styles.tabActive]} onPress={() => setOrderType("NEW_CYLINDER")}>
                    <Text style={[styles.tabText, orderType === "NEW_CYLINDER" && styles.tabTextActive]}>New Cylinder</Text>
                </Pressable>
            </View>
            <Text style={styles.selectionTitle}>Select Cylinder Size</Text>
            {catalogLoading ? (
                <ActivityIndicator color={colors.primary} />
            ) : !selectedAddressId ? (
                <Text style={styles.emptyText}>Add a delivery address below to see what's available near you.</Text>
            ) : catalog.length === 0 ? (
                <Text style={styles.emptyText}>No cylinders available near this address right now.</Text>
            ) : (
                catalog.map((item) => {
                    const isSelected = selectedItem?.brand === item.brand && selectedItem?.size === item.size;
                    return (
                        <Pressable key={`${item.brand}-${item.size}`} onPress={() => setSelectedItem(item)}>
                            <Card style={[styles.option, isSelected && styles.optionSelected]}>
                                {/* Black circle with a white icon, the same as the order card on Home */}
                                <View style={styles.optionIcon}>
                                    <Ionicons name="flame" size={20} color={colors.white} />
                                </View>
                                <View style={styles.optionBody}>
                                    <Text style={styles.optionSize}>{item.size} · {item.brand}</Text>
                                    <Text style={styles.optionDescription}>{SIZE_DESCRIPTIONS[item.size] ?? "Available near you"}</Text>
                                    <Text style={styles.optionPrice}>{formatKsh(item.price)}</Text>
                                </View>
                                <View style={[styles.radio, isSelected && styles.radioSelected]}>
                                    {isSelected && <View style={styles.radioDot} />}
                                </View>
                            </Card>
                        </Pressable>
                    );
                })
            )}

            <Text style={styles.selectionTitle}>Delivery Mode</Text>
            {DELIVERY_MODES.map((mode) => (
                <Pressable key={mode.value} onPress={() => setDeliveryMode(mode.value)}>
                    <Card style={[styles.option, deliveryMode === mode.value && styles.optionSelected]}>
                        <View style={styles.optionBody}>
                            <Text style={styles.optionSize}>{mode.label}</Text>
                            <Text style={styles.optionDescription}>{mode.description}</Text>
                        </View>
                        <View style={[styles.radio, deliveryMode === mode.value && styles.radioSelected]}>
                            {deliveryMode === mode.value && <View style={styles.radioDot} />}
                        </View>
                    </Card>
                </Pressable>
            ))}

            <Text style={styles.selectionTitle}>Delivery Address</Text>
            {selectedAddress && !changingAddress ? (
                <Card style={styles.addressRow}>
                    <View>
                        <Text style={styles.addressLabel}>Delivering to</Text>
                        <Text style={styles.optionSize}>{selectedAddress.estateName}</Text>
                    </View>
                    <Pressable onPress={() => setChangingAddress(true)}>
                        <Text style={styles.changeLink}>Change</Text>
                    </Pressable>
                </Card>
            ) : (
                <>
                  {addresses.map((address) => (
                    <Pressable key={address.id} onPress={() => { select(address.id); setChangingAddress(false); }}>
                        <Card style={[styles.option, selectedAddressId === address.id && styles.optionSelected]}>
                            <Text style={styles.optionSize}>{address.estateName}</Text>
                        </Card>
                    </Pressable>
                  ))}
                  <AddressAutocomplete
                      onSelect={async (result) => {
                        try {
                            await add(result);   // saved and selected app-wide
                            setChangingAddress(false);
                        } catch (err) {
                            setError(err instanceof ApiError ? err.message : "Failed to add address");
                        }
                      }}
                   />
                </>
            )}

            {error || addressError ? <Text style={styles.error}>{error ?? addressError}</Text> : null}

            <View style={styles.submitContainer}>
                {submitting ? <ActivityIndicator color={colors.primary} /> : <PrimaryButton title="Continue" onPress={handlePlaceOrder} />}
            </View>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.white },
    content: { padding: spacing[5], paddingBottom: spacing[10] },
    centered: {flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.white },
    // Grey track with the chosen tab in solid black, like the black cards on Home
    tabRow: { flexDirection: "row", backgroundColor: colors.whiteSoft, borderRadius: radius.pill, padding: 4, gap: 4 },
    tab: { flex: 1, minHeight: 44, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
    tabActive: { backgroundColor: colors.black },
    tabText: { fontFamily: fonts.bold, fontSize: 14, color: colors.textSecondary },
    tabTextActive: { color: colors.white },
    selectionTitle: { ...type.heading, color: colors.textPrimary, marginTop: spacing[6], marginBottom: spacing[3] },
    emptyText: { ...type.body, color: colors.textSecondary },
    option: { flexDirection: "row", alignItems: "center", gap: spacing[3], marginBottom: spacing[3] },
    // Red only marks the choice, the one accent on the page
    optionSelected: { borderColor: colors.primary, borderWidth: 2 },
    optionIcon: { width: 44, height: 44, borderRadius: radius.pill, backgroundColor: colors.black, alignItems: "center", justifyContent: "center" },
    optionBody: { flex: 1, gap: 2 },
    optionSize: { fontFamily: fonts.bold, fontSize: 16, color: colors.textPrimary },
    optionDescription: { ...type.body, fontSize: 13, color: colors.textSecondary },
    optionPrice: { ...type.price, color: colors.textPrimary, marginTop: 2 },
    radio: { width: 22, height: 22, borderRadius: 11, borderColor: colors.borderLight, alignItems: "center", justifyContent: "center", borderWidth: 2 },
    radioSelected: { borderColor: colors.primary },
    radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
    addressRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    // The same "Delivering to" label as Home's header
    addressLabel: { ...type.body, fontSize: 13, color: colors.textSecondary, marginBottom: 2 },
    changeLink: { ...type.label, color: colors.textPrimary, textDecorationLine: "underline" },
    error: { ...type.body, color: colors.error, marginTop: spacing[4] },
    submitContainer: { marginTop: spacing[6] },
});

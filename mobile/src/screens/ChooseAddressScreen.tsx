import { useState } from "react";
import { View, Text, StyleSheet, Pressable, ScrollView } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { useAddresses } from "../context/AddressContext";
import { AddressAutocomplete } from "../components/AddressAutocomplete";
import { ApiError } from "../api/client";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { fonts, type } from "../theme/typography";

type Props = NativeStackScreenProps<RootStackParamList, "ChooseAddress">;

// Pick where the gas goes: tap a saved address, or search for a new one.
// Either way the choice is shared app-wide and the picker closes.
export function ChooseAddressScreen({ navigation }: Props) {
    const { addresses, selected, select, add } = useAddresses();
    const [error, setError] = useState<string | null>(null);

    function choose(id: string) {
        select(id);
        navigation.goBack();
    }

    return (
        <ScrollView style={styles.page} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {addresses.length > 0 ? (
                <View style={styles.list}>
                    {addresses.map((address, index) => {
                        const isSelected = address.id === selected?.id;
                        return (
                            <Pressable
                                key={address.id}
                                onPress={() => choose(address.id)}
                                accessibilityRole="radio"
                                accessibilityState={{ selected: isSelected }}
                                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                            >
                                <Ionicons name="location" size={22} color={colors.textPrimary} />
                                <View style={[styles.rowBody, index < addresses.length - 1 && styles.divider]}>
                                    <Text style={styles.rowLabel} numberOfLines={1}>{address.estateName}</Text>
                                    {isSelected ? <Ionicons name="checkmark-circle" size={22} color={colors.textPrimary} /> : null}
                                </View>
                            </Pressable>
                        );
                    })}
                </View>
            ) : null}

            <Text style={styles.sectionTitle}>{addresses.length > 0 ? "Somewhere else" : "Where should we deliver?"}</Text>
            <AddressAutocomplete
                onSelect={async (place) => {
                    setError(null);
                    try {
                        await add(place);   // saved and selected
                        navigation.goBack();
                    } catch (err) {
                        setError(err instanceof ApiError ? err.message : "Couldn't save that address. Try again.");
                    }
                }}
            />
            {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    page: { flex: 1, backgroundColor: colors.white },
    content: { padding: spacing[5], paddingBottom: spacing[10] },
    list: { backgroundColor: colors.whiteSoft, borderRadius: radius.lg, overflow: "hidden", marginBottom: spacing[6] },
    row: { flexDirection: "row", alignItems: "center", gap: spacing[4], paddingLeft: spacing[5] },
    rowBody: { flex: 1, flexDirection: "row", alignItems: "center", minHeight: 60, paddingRight: spacing[5] },
    divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderLight },
    rowLabel: { flex: 1, fontFamily: fonts.semiBold, fontSize: 16, color: colors.textPrimary },
    pressed: { opacity: 0.6 },
    sectionTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.textSecondary, marginBottom: spacing[2], marginLeft: spacing[1] },
    error: { ...type.label, color: colors.error, marginTop: spacing[3] },
});

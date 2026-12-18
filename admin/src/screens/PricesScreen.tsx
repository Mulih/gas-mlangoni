import { useState } from "react";
import { View, Text, ScrollView, RefreshControl, StyleSheet } from "react-native";
import { apiFetch } from "../api/client";
import { errorMessage } from "../api/errors";
import type { CylinderPrice } from "../api/types";
import { useApi } from "../hooks/useApi";
import { useIsWide } from "../hooks/useIsWide";
import { Screen } from "../components/Screen";
import { Card } from "../components/Card";
import { Field } from "../components/Field";
import { PrimaryButton } from "../components/PrimaryButton";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { TableBox, TableHeader, TableRow, type Column } from "../components/Table";
import { EmptyState, ErrorState, InlineError, LoadingState } from "../components/StateViews";
import { formatKsh } from "../utils/format";
import { normaliseSize, parseWholeKsh } from "../utils/validation";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { type } from "../theme/typography";

const COLUMNS: Column[] = [
    { key: "brand", title: "Brand", flex: 2 },
    { key: "size", title: "Size", flex: 1 },
    { key: "price", title: "Price", flex: 1.2, align: "right" },
    { key: "actions", title: "", flex: 1.2, align: "right" },
];

// "6kg", "13kg", "12.5kg": the spelling shops' stock already uses
const SIZE_PATTERN = /^\d+(\.\d+)?kg$/;

// The open form: changing one existing price, or adding a new brand + size
type Form = { mode: "edit"; row: CylinderPrice } | { mode: "add" } | null;

export function PricesScreen() {
    const wide = useIsWide();
    const prices = useApi<CylinderPrice[]>("/cylinder-prices");

    const [form, setForm] = useState<Form>(null);
    const [brand, setBrand] = useState("");
    const [size, setSize] = useState("");
    const [price, setPrice] = useState("");
    const [touched, setTouched] = useState(false);   // show field errors only after a first try
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    function openEdit(row: CylinderPrice) {
        setForm({ mode: "edit", row });
        setBrand(row.brand);
        setSize(row.size);
        setPrice("");
        setTouched(false);
        setError(null);
    }

    function openAdd() {
        setForm({ mode: "add" });
        setBrand("");
        setSize("");
        setPrice("");
        setTouched(false);
        setError(null);
    }

    const cleanBrand = brand.trim();
    const cleanSize = normaliseSize(size);
    const priceValue = parseWholeKsh(price);
    // In "add" mode, a brand + size that already has a price would quietly
    // overwrite it (POST /cylinder-prices is an upsert), so say so
    const existing =
        form?.mode === "add"
            ? prices.data?.find((p) => p.brand.toLowerCase() === cleanBrand.toLowerCase() && p.size === cleanSize) ?? null
            : null;

    // Brand and size are only typed when adding; editing keeps the row's own
    const adding = form?.mode === "add";
    const brandOk = !adding || cleanBrand !== "";
    const sizeOk = !adding || SIZE_PATTERN.test(cleanSize);
    const brandError = touched && !brandOk ? "Enter the brand, e.g. K-Gas." : null;
    const sizeError = touched && !sizeOk ? "Enter the size in kg, e.g. 13kg." : null;
    const priceError = touched && priceValue === null ? "Enter a whole number of shillings, e.g. 3200." : null;

    // POST /cylinder-prices { brand, size, price }: sets the price customers pay for that brand + size
    async function save() {
        setTouched(true);   // from now on, show what's wrong with each field
        if (!form || priceValue === null || !brandOk || !sizeOk) return;
        const body =
            form.mode === "edit"
                ? { brand: form.row.brand, size: form.row.size, price: priceValue }
                // An existing brand typed in other capitals keeps its stored spelling, so it updates instead of duplicating
                : { brand: existing?.brand ?? cleanBrand, size: cleanSize, price: priceValue };
        setBusy(true);
        setError(null);
        try {
            await apiFetch("/cylinder-prices", { method: "POST", body });
            setForm(null);
            await prices.reload();
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <Screen title="Prices" subtitle="What customers pay for each cylinder, before delivery" onRefresh={() => void prices.reload()} refreshing={prices.refreshing}>
            <ScrollView
                contentContainerStyle={styles.scroll}
                refreshControl={<RefreshControl refreshing={prices.refreshing} onRefresh={() => void prices.reload()} colors={[colors.primaryDark]} />}
            >
                <View style={styles.topRow}>
                    <Text style={styles.help}>
                        One price per brand and size, the same at every shop. A change applies to new orders straight away.
                    </Text>
                    <PrimaryButton title="Add brand or size" onPress={openAdd} compact variant="secondary" />
                </View>

                {prices.loading ? (
                    <LoadingState label="Loading prices" />
                ) : !prices.data ? (
                    <ErrorState message={errorMessage(prices.error)} onRetry={() => void prices.reload()} />
                ) : (
                    <>
                        {prices.error ? <InlineError message={`Couldn't refresh. ${errorMessage(prices.error)}`} /> : null}
                        {prices.data.length === 0 ? (
                            <EmptyState icon="pricetag-outline" title="No prices yet" body="Add a brand and size so customers can order it." />
                        ) : wide ? (
                            <TableBox>
                                <TableHeader columns={COLUMNS} />
                                {prices.data.map((p) => (
                                    <TableRow
                                        key={p.id}
                                        columns={COLUMNS}
                                        cells={{
                                            brand: p.brand,
                                            size: p.size,
                                            price: formatKsh(p.price),
                                            actions: <PrimaryButton title="Edit price" variant="outline" compact onPress={() => openEdit(p)} />,
                                        }}
                                    />
                                ))}
                            </TableBox>
                        ) : (
                            <View style={styles.cards}>
                                {prices.data.map((p) => (
                                    <Card key={p.id} style={styles.card}>
                                        <View style={styles.cardText}>
                                            <Text style={styles.name}>
                                                {p.brand} {p.size}
                                            </Text>
                                            <Text style={styles.price}>{formatKsh(p.price)}</Text>
                                        </View>
                                        <PrimaryButton title="Edit" variant="outline" compact onPress={() => openEdit(p)} accessibilityHint={`Change the price of ${p.brand} ${p.size}`} />
                                    </Card>
                                ))}
                            </View>
                        )}
                    </>
                )}
            </ScrollView>

            <ConfirmDialog
                visible={form !== null}
                title={form?.mode === "edit" ? `Price for ${form.row.brand} ${form.row.size}` : "Add a brand or size"}
                message={
                    form?.mode === "edit"
                        ? `Now ${formatKsh(form.row.price)}. Customers see the new price on their next order; orders already placed keep theirs.`
                        : "Customers can order it once a shop near them has it in stock."
                }
                confirmLabel="Save price"
                busy={busy}
                error={error}
                onConfirm={() => void save()}
                onCancel={() => setForm(null)}
            >
                {form?.mode === "add" ? (
                    <>
                        <Field label="Brand" value={brand} onChangeText={setBrand} placeholder="e.g. K-Gas" autoCapitalize="words" error={brandError} />
                        <Field
                            label="Size"
                            value={size}
                            onChangeText={setSize}
                            placeholder="e.g. 13kg"
                            autoCapitalize="none"
                            autoCorrect={false}
                            hint="Written like 6kg or 13kg, the way shops' stock is listed"
                            error={sizeError}
                        />
                    </>
                ) : null}
                <Field
                    label="Price (KSh)"
                    value={price}
                    onChangeText={setPrice}
                    placeholder={form?.mode === "edit" ? form.row.price.replace(/\.00$/, "") : "e.g. 3200"}
                    keyboardType="number-pad"
                    hint="Whole shillings, no cents"
                    error={priceError}
                    onSubmitEditing={() => void save()}
                    returnKeyType="done"
                />
                {existing ? (
                    <Text style={styles.warn}>
                        {existing.brand} {existing.size} already costs {formatKsh(existing.price)}. Saving replaces that price.
                    </Text>
                ) : null}
            </ConfirmDialog>
        </Screen>
    );
}

const styles = StyleSheet.create({
    scroll: { paddingHorizontal: spacing[5], paddingBottom: spacing[10], gap: spacing[3], flexGrow: 1 },
    topRow: { flexDirection: "row", alignItems: "center", gap: spacing[3], flexWrap: "wrap" },
    help: { ...type.body, color: colors.textSecondary, flex: 1, minWidth: 220 },
    cards: { gap: spacing[3] },
    card: { flexDirection: "row", alignItems: "center", gap: spacing[3] },
    cardText: { flex: 1, gap: 2 },
    name: { ...type.heading, color: colors.textPrimary },
    price: { ...type.price, color: colors.textPrimary },
    warn: { ...type.body, color: colors.warning },
});

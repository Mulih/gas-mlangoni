import { useEffect, useMemo, useState } from "react";
import { View, Text, FlatList, RefreshControl, Pressable, StyleSheet, ActivityIndicator } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { AdminOrder } from "../api/types";
import { errorMessage } from "../api/errors";
import type { TabScreenProps } from "../navigation/types";
import { useOrderPages } from "../hooks/useOrderPages";
import { useIsWide } from "../hooks/useIsWide";
import { Screen } from "../components/Screen";
import { Card } from "../components/Card";
import { FilterChips } from "../components/FilterChips";
import { StatusPill } from "../components/StatusPill";
import { TableHeader, TableRow, type Column } from "../components/Table";
import { EmptyState, ErrorState, InlineError, LoadingState } from "../components/StateViews";
import { PrimaryButton } from "../components/PrimaryButton";
import { OrderDetailModal } from "./OrderDetailModal";
import { formatDateTime, formatKsh, shortId } from "../utils/format";
import { ORDER_FILTERS, ORDER_STATUS_LABELS, orderTone, type OrderFilter } from "../utils/orderStatus";
import { colors } from "../theme/colors";
import { radius } from "../theme/radius";
import { spacing } from "../theme/spacing";
import { type } from "../theme/typography";

const COLUMNS: Column[] = [
    { key: "placed", title: "Placed", flex: 1.1 },
    { key: "order", title: "Order", flex: 1.3 },
    { key: "customer", title: "Customer", flex: 1.6 },
    { key: "shop", title: "Shop / rider", flex: 1.6 },
    { key: "status", title: "Status", flex: 1.4 },
    { key: "total", title: "Total", flex: 1, align: "right" },
];

// Empty-list wording per filter
const EMPTY: Record<OrderFilter, { title: string; body: string }> = {
    all: { title: "No orders yet", body: "Orders appear here as soon as customers place them." },
    needsAction: { title: "Nothing needs you", body: "No order is stuck waiting for a shop, a rider or a refund." },
    inProgress: { title: "Nothing moving right now", body: "Paid orders being prepared or delivered show here." },
    done: { title: "No finished orders", body: "Delivered, cancelled and refunded orders show here." },
};

export function OrdersScreen({ route, navigation }: TabScreenProps<"Orders">) {
    const wide = useIsWide();
    const [filter, setFilter] = useState<OrderFilter>(route.params?.filter ?? "all");
    const [selected, setSelected] = useState<AdminOrder | null>(null);

    // Arriving from an Overview tile with { filter }: switch to it, then clear the
    // parameter so a later plain visit to the tab doesn't force it again
    useEffect(() => {
        const wanted = route.params?.filter;
        if (wanted) {
            setFilter(wanted);
            navigation.setParams({ filter: undefined });
        }
    }, [route.params?.filter, navigation]);

    const statuses = useMemo(() => ORDER_FILTERS.find((f) => f.key === filter)?.statuses ?? null, [filter]);
    const pages = useOrderPages(statuses);

    const header = (
        <View>
            <FilterChips
                options={ORDER_FILTERS}
                selected={filter}
                onSelect={setFilter}
                accessibilityLabel="Order filter"
            />
            {pages.error && pages.orders.length > 0 ? <InlineError message={`Couldn't refresh. ${errorMessage(pages.error)}`} /> : null}
            {wide && pages.orders.length > 0 ? (
                <View style={styles.tableTop}>
                    <TableHeader columns={COLUMNS} />
                </View>
            ) : null}
        </View>
    );

    function renderBody() {
        if (pages.loading) return <LoadingState label="Loading orders" />;
        if (pages.error && pages.orders.length === 0) {
            return <ErrorState message={errorMessage(pages.error)} onRetry={() => void pages.refresh()} />;
        }
        return <EmptyState title={EMPTY[filter].title} body={EMPTY[filter].body} />;
    }

    const footer = pages.loadingMore ? (
        <View style={styles.footer}>
            <ActivityIndicator color={colors.primaryDark} accessibilityLabel="Loading more orders" />
        </View>
    ) : pages.moreError ? (
        <View style={styles.footer}>
            <Text style={styles.footerError}>{errorMessage(pages.moreError)}</Text>
            <PrimaryButton title="Load more" onPress={() => void pages.loadMore()} variant="outline" compact />
        </View>
    ) : pages.hasMore ? (
        // A button as well as scrolling: on a tall monitor the first page may not fill the screen,
        // so the list never scrolls and onEndReached alone would never fire
        <View style={styles.footer}>
            <PrimaryButton title="Load more" onPress={() => void pages.loadMore()} variant="outline" compact />
        </View>
    ) : pages.orders.length > 0 ? (
        <Text style={styles.end}>That's every order{filter === "all" ? "" : " in this view"}.</Text>
    ) : null;

    return (
        <Screen title="Orders" subtitle="Newest first" onRefresh={() => void pages.refresh()} refreshing={pages.refreshing}>
            <FlatList
                data={pages.orders}
                keyExtractor={(o) => o.id}
                ListHeaderComponent={header}
                ListEmptyComponent={renderBody()}
                ListFooterComponent={footer}
                contentContainerStyle={styles.list}
                renderItem={({ item, index }) =>
                    wide ? (
                        <OrderTableRow order={item} onPress={() => setSelected(item)} last={index === pages.orders.length - 1} />
                    ) : (
                        <OrderCard order={item} onPress={() => setSelected(item)} />
                    )
                }
                onEndReached={() => void pages.loadMore()}
                onEndReachedThreshold={0.5}
                refreshControl={<RefreshControl refreshing={pages.refreshing} onRefresh={() => void pages.refresh()} colors={[colors.primaryDark]} />}
            />
            {/* key: a fresh detail (no half-open dialog or old error) for every order opened */}
            <OrderDetailModal key={selected?.id ?? "none"} order={selected} onClose={() => setSelected(null)} onChanged={() => void pages.refresh()} />
        </Screen>
    );
}

// One sentence a screen reader reads for a whole order
function orderSummary(o: AdminOrder): string {
    return `${o.size} ${o.brand} for ${o.customer.name ?? "a customer"} in ${o.address.estateName}, ${ORDER_STATUS_LABELS[o.status]}, ${formatKsh(o.totalAmount)}`;
}

function OrderCard({ order, onPress }: { order: AdminOrder; onPress: () => void }) {
    return (
        <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={orderSummary(order)} accessibilityHint="Opens the order">
            {({ pressed }) => (
                <Card style={[styles.card, pressed && styles.cardPressed]}>
                    <View style={styles.cardTop}>
                        <Text style={styles.product}>
                            {order.size} {order.brand}
                        </Text>
                        <Text style={styles.price}>{formatKsh(order.totalAmount)}</Text>
                    </View>
                    <StatusPill label={ORDER_STATUS_LABELS[order.status]} tone={orderTone(order.status)} />
                    <Text style={styles.cardLine} numberOfLines={1}>
                        {order.customer.name ?? "Customer"} · {order.address.estateName}
                    </Text>
                    <Text style={styles.cardLine} numberOfLines={1}>
                        {order.vendor.businessName}
                        {order.rider ? ` · ${order.rider.name}` : ""}
                    </Text>
                    <View style={styles.cardBottom}>
                        <Text style={styles.cardMeta}>
                            {formatDateTime(order.createdAt)} · #{shortId(order.id)}
                        </Text>
                        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                    </View>
                </Card>
            )}
        </Pressable>
    );
}

function OrderTableRow({ order, onPress, last }: { order: AdminOrder; onPress: () => void; last: boolean }) {
    return (
        <View style={[styles.tableRowWrap, last && styles.tableBottom]}>
            <TableRow
                columns={COLUMNS}
                onPress={onPress}
                accessibilityLabel={orderSummary(order)}
                cells={{
                    placed: formatDateTime(order.createdAt),
                    order: `${order.size} ${order.brand}`,
                    customer: `${order.customer.name ?? "Customer"} · ${order.address.estateName}`,
                    shop: order.rider ? `${order.vendor.businessName} · ${order.rider.name}` : order.vendor.businessName,
                    status: <StatusPill label={ORDER_STATUS_LABELS[order.status]} tone={orderTone(order.status)} />,
                    total: formatKsh(order.totalAmount),
                }}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    list: { paddingBottom: spacing[10], flexGrow: 1 },
    // The table sits in a rounded, bordered box; header and last row carry its top and bottom corners
    tableTop: {
        marginHorizontal: spacing[5],
        borderTopLeftRadius: radius.md,
        borderTopRightRadius: radius.md,
        borderWidth: 1,
        borderBottomWidth: 0,
        borderColor: colors.borderLight,
        overflow: "hidden",
    },
    tableRowWrap: {
        marginHorizontal: spacing[5],
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderColor: colors.borderLight,
    },
    tableBottom: {
        borderBottomLeftRadius: radius.md,
        borderBottomRightRadius: radius.md,
        overflow: "hidden",
    },
    card: { marginHorizontal: spacing[5], marginBottom: spacing[3], gap: spacing[2] },
    cardPressed: { backgroundColor: colors.whiteSoft },
    cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing[3] },
    product: { ...type.heading, color: colors.textPrimary, flex: 1 },
    price: { ...type.price, color: colors.textPrimary },
    cardLine: { ...type.body, color: colors.textSecondary },
    cardBottom: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    cardMeta: { ...type.caption, color: colors.textMuted },
    footer: { alignItems: "center", gap: spacing[2], padding: spacing[5] },
    footerError: { ...type.body, color: "#B91C1C", textAlign: "center" },
    end: { ...type.caption, color: colors.textMuted, textAlign: "center", padding: spacing[5] },
});

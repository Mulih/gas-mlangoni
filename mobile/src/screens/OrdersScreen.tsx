import { useState, useMemo } from "react";
import { View, Text, StyleSheet, SectionList, ActivityIndicator, RefreshControl, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { CompositeScreenProps } from "@react-navigation/native";
import type { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { MainTabParamList, RootStackParamList } from "../navigation/types";
import { useOrders } from "../hooks/useOrders";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { type } from "../theme/typography";
import  { OrderCard } from "../components/OrderCard";
import { PrimaryButton } from "../components/PrimaryButton";
import { type Order, isActive } from "../utils/orders";

type Props = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, "Orders">,
  NativeStackScreenProps<RootStackParamList>
>;

// One titled group in the list.
interface OrderSection {
  title: string;  // "Active" or "Past"
  data: Order[];  // the orders in that group (SectionList requires this exact key name)
}

// Maps our 13 internal states to short customer-facing labels.

export function OrdersScreen({ navigation }: Props) {
  // Orders, loading and error now come from the shared hook
  const { orders, loading, error, reload, cancellingId, confirmCancel } = useOrders()  // all orders from the server
  const [refreshing, setRefreshing] = useState(false);  // true while pull-to-refresh runs

  
  // Pull-to-refresh handler.
  async function handleRefresh() {
    setRefreshing(true);    // show the pull spinner
    await reload();     // reload through the hook
    setRefreshing(false);   // hide it
  }

  // Split orders into Active and Past, newest first. useMemo will only recompute when `orders` changes.
  const sections = useMemo<OrderSection[]>(() => {
    // Sort a COPY (spread)
    const newestFirst = [...orders].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return [
      { title: "Active", data: newestFirst.filter((o) => isActive(o.status)) }, // not finished yet
      { title: "Past", data: newestFirst.filter((o) => !isActive(o.status)) },  // finished
    ].filter((section) => section.data.length > 0);
  }, [orders]);


  // First load: centered spinner.

  if (loading) return (<View style={styles.centered}><ActivityIndicator color={colors.primary} size="large" /></View>
)
  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      {/* Screen title */}
      <Text style={styles.header}>My orders</Text>

      {/* error banner with a retry button */}
      {error ? (
        <View style={styles.errorBanner}>
          <Ionicons name="alert-circle" size={20} color={colors.error} />
          <Text style={styles.errorText}>{error}</Text>
          {/* Retry just reloads the list. */}
          <Pressable onPress={reload} hitSlop={8}>
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : null}

      <SectionList<Order, OrderSection>
          sections={sections}     // the active / past groups
          keyExtractor={(item) => item.id}    // unique key per row
          stickySectionHeadersEnabled={false}   // headers scroll away instead of sticking to the top
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.primary} />}
          // Section title, e.g. "Active".
          renderSectionHeader={({ section }) => <Text style={styles.sectionTitle}>{section.title}</Text>}
          // One card or row per order; the card decides its own layout
          renderItem={({ item }) => (
            <OrderCard
                order ={item}
                onTrack={(orderId) => navigation.navigate("Tracking", { orderId })}   // open tracking
                onPay={(order) => navigation.navigate("Payment", { orderId: order.id, totalAmount: order.totalAmount })} // open payment
                onCancel={confirmCancel}     // confirm first
                cancelling={cancellingId === item.id}   // true only for the order being cancelled
            />
          )}
          // Empty state: hidden when there is an error, because "No orders yet" would be misleadinf if loading failed.
          ListEmptyComponent={
            error ? null : (
              <View style={styles.empty}>
                <View style={styles.emptyIcon}>
                  <Ionicons name="flame" size={32} color={colors.white} />
                </View>
                <Text style={styles.emptyTitle}>No orders yet</Text>
                <Text style={styles.emptyText}>Order your first cylinder and track it here.</Text>
                {/* help customer navigate forward */}
                <PrimaryButton title="Order gas" onPress={() => navigation.navigate("Order")} />
              </View>
            )
          }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.white },   // fill the screen, white page
  centered: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.white },   // center the spinner
  header: { ...type.display, color: colors.textPrimary, paddingHorizontal: spacing[5], paddingTop: spacing[2], paddingBottom: spacing[3] },   // bit title
  listContent: { paddingHorizontal: spacing[5], paddingBottom: spacing[10], flexGrow: 1 },    // side padding;
  sectionTitle: { ...type.heading, color: colors.textPrimary, marginTop: spacing[3], marginBottom: spacing[3] }, // "Active" / "Past"

  // Light grey, not a pink tint; the red icon and text carry the warning
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[2],
    backgroundColor: colors.whiteSoft,
    borderRadius: radius.md,
    padding: spacing[3],
    marginHorizontal: spacing[5],
    marginBottom: spacing[2],
  },
  errorText: { ...type.body, color: colors.error, flex: 1 },
  retryText: { ...type.label, color: colors.error },

  empty: { alignItems: "center", paddingTop: spacing[10], gap: spacing[3] },
  // Black circle with a white icon, like the order card's status icon
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: radius.pill,
    backgroundColor: colors.black,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: { ...type.heading, color: colors.textPrimary },
  emptyText: { ...type.body, color: colors.textSecondary, textAlign: "center", marginBottom: spacing[2] },
});
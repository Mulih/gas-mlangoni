import { useState, type ReactNode } from "react";
import { Modal, View, Text, ScrollView, Pressable, StyleSheet, Linking } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch, withQuery } from "../api/client";
import { errorMessage } from "../api/errors";
import type { AdminOrder, AdminRider, AdminVendor } from "../api/types";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { PickAndConfirmDialog } from "../components/PickAndConfirmDialog";
import { PrimaryButton } from "../components/PrimaryButton";
import { StatusPill } from "../components/StatusPill";
import { useIsWide } from "../hooks/useIsWide";
import { formatDateTime, formatKsh, formatPhone, shortId } from "../utils/format";
import { ORDER_STATUS_LABELS, REFUNDABLE, orderTone } from "../utils/orderStatus";
import { colors } from "../theme/colors";
import { radius } from "../theme/radius";
import { shadows } from "../theme/shadows";
import { spacing } from "../theme/spacing";
import { type } from "../theme/typography";

interface Props {
    order: AdminOrder | null;   // null = closed
    onClose: () => void;
    onChanged: () => void;      // an action worked: reload the list
}

// Which dialog is open on top of the details, if any
type Dialog = "assignVendor" | "assignRider" | "refund" | null;

// Rider live status -> why they can't be given a job right now (null = they can)
const RIDER_UNAVAILABLE: Record<AdminRider["status"], string | null> = {
    OFFLINE: null,                 // allowed: the admin has phoned them
    AVAILABLE: null,
    OFFERED: "Has another offer on screen",
    ON_DELIVERY: "On a delivery",
};

const RIDER_STATUS_WORDS: Record<AdminRider["status"], string> = {
    OFFLINE: "Offline",
    AVAILABLE: "Online",
    OFFERED: "Offer on screen",
    ON_DELIVERY: "On a delivery",
};

// Opens the phone's dialler (Android) or the computer's call handler (web)
function call(phone: string) {
    Linking.openURL(`tel:${phone}`).catch(() => {
        // No dialler (e.g. a desktop browser without one): the number is on screen to dial by hand
    });
}

export function OrderDetailModal({ order, onClose, onChanged }: Props) {
    const wide = useIsWide();
    const [dialog, setDialog] = useState<Dialog>(null);
    const [refundConfirmed, setRefundConfirmed] = useState(false);   // the "I've sent it" tick
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    if (!order) return null;
    const current = order;   // a const the closures below can rely on

    function finish() {
        setDialog(null);
        onChanged();
        onClose();
    }

    function openRefund() {
        setRefundConfirmed(false);
        setError(null);
        setDialog("refund");
    }

    // PATCH /orders/:id/status { to: "REFUNDED" }: records a refund already sent by hand
    async function markRefunded() {
        setBusy(true);
        setError(null);
        try {
            await apiFetch(`/orders/${current.id}/status`, { method: "PATCH", body: { to: "REFUNDED" } });
            finish();
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    const canAssignVendor = current.status === "NO_VENDOR";
    const canAssignRider = current.status === "DISPATCH_TIMEOUT";
    const canRefund = REFUNDABLE.includes(current.status);
    const customerName = current.customer.name ?? "Customer";

    return (
        <Modal visible transparent animationType={wide ? "fade" : "slide"} onRequestClose={onClose}>
            <View style={[styles.backdrop, wide && styles.backdropWide]}>
                <SafeAreaView style={[styles.panel, wide && styles.panelWide]} edges={wide ? [] : ["top", "bottom"]}>
                    <View style={styles.topBar}>
                        <Text style={styles.topTitle} accessibilityRole="header">
                            Order {shortId(current.id)}
                        </Text>
                        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close order details" hitSlop={8} style={styles.close}>
                            <Ionicons name="close" size={24} color={colors.textPrimary} />
                        </Pressable>
                    </View>

                    <ScrollView contentContainerStyle={styles.scroll}>
                        <View style={styles.headline}>
                            <Text style={styles.product}>
                                {current.size} {current.brand}
                            </Text>
                            <StatusPill label={ORDER_STATUS_LABELS[current.status]} tone={orderTone(current.status)} />
                        </View>
                        <Text style={styles.meta}>
                            {current.orderType === "NEW_CYLINDER" ? "New cylinder" : "Refill"} ·{" "}
                            {current.deliveryMode === "SCHEDULED" ? "Scheduled" : "On demand"} · placed {formatDateTime(current.createdAt)}
                        </Text>
                        <Text style={styles.total}>{formatKsh(current.totalAmount)}</Text>

                        <Section title="Customer">
                            <Line label="Name" value={customerName} />
                            <Line label="Estate" value={current.address.estateName} />
                            <PhoneLine label="Phone" phone={current.customer.phone} who={customerName} />
                        </Section>

                        <Section title="Shop">
                            <Line label="Name" value={current.vendor.businessName} />
                        </Section>

                        <Section title="Rider">
                            {current.rider ? (
                                <>
                                    <Line label="Name" value={current.rider.name} />
                                    <PhoneLine label="Phone" phone={current.rider.phone} who={current.rider.name} />
                                </>
                            ) : (
                                <Text style={styles.none}>No rider yet</Text>
                            )}
                        </Section>

                        <Section title="Payment">
                            {current.payment ? (
                                <>
                                    <Line label="M-Pesa status" value={current.payment.status} />
                                    <Line label="Receipt" value={current.payment.mpesaReceiptNumber ?? "None yet"} />
                                </>
                            ) : (
                                <Text style={styles.none}>No payment started</Text>
                            )}
                        </Section>

                        {canAssignVendor || canAssignRider || canRefund ? (
                            <Section title="What you can do">
                                {canAssignVendor ? (
                                    <>
                                        <Text style={styles.help}>No shop accepted this order. Phone a verified shop that has it, then give them the order.</Text>
                                        <PrimaryButton title="Assign a shop" onPress={() => setDialog("assignVendor")} />
                                    </>
                                ) : null}
                                {canAssignRider ? (
                                    <>
                                        <Text style={styles.help}>No rider accepted this order. Phone an approved rider, then give them the job.</Text>
                                        <PrimaryButton title="Assign a rider" onPress={() => setDialog("assignRider")} />
                                    </>
                                ) : null}
                                {canRefund ? (
                                    <PrimaryButton title="Mark as refunded" variant="danger" onPress={openRefund} />
                                ) : null}
                            </Section>
                        ) : null}
                    </ScrollView>
                </SafeAreaView>
            </View>

            {/* NO_VENDOR -> POST /orders/:id/assign-vendor { vendorId } */}
            <PickAndConfirmDialog<AdminVendor>
                visible={dialog === "assignVendor"}
                title="Assign a shop"
                intro={`Verified shops. Pick the one that agreed on the phone to supply the ${current.size} ${current.brand}.`}
                emptyText="There are no verified shops yet."
                load={() => apiFetch<AdminVendor[]>(withQuery("/vendors", { permitStatus: "VERIFIED" }))}
                toOption={(v) => ({
                    id: v.id,
                    label: v.businessName,
                    detail: [v.isOpen ? "Open" : "Closed", v.payoutPhone ? formatPhone(v.payoutPhone) : null].filter(Boolean).join(" · "),
                    // The server refuses a shop that isn't on the map: riders are found by distance to it
                    unavailable: v.lat === null ? "Location not pinned yet" : null,
                })}
                confirmTitle={(v) => `Give this order to ${v.businessName}?`}
                confirmMessage={(v) =>
                    `${v.businessName} gets the order and one ${current.size} ${current.brand} is taken from their stock in the app. ` +
                    "Then riders near the shop are asked to collect it. Only do this after they've agreed on the phone."
                }
                confirmLabel="Assign shop"
                submit={async (v) => {
                    await apiFetch(`/orders/${current.id}/assign-vendor`, { method: "POST", body: { vendorId: v.id } });
                }}
                onDone={finish}
                onCancel={() => setDialog(null)}
            />

            {/* DISPATCH_TIMEOUT -> POST /orders/:id/assign { riderId } */}
            <PickAndConfirmDialog<AdminRider>
                visible={dialog === "assignRider"}
                title="Assign a rider"
                intro="Approved riders. Pick the one who agreed on the phone to collect from the shop."
                emptyText="There are no approved riders yet."
                load={() => apiFetch<AdminRider[]>(withQuery("/riders", { approvalStatus: "APPROVED" }))}
                toOption={(r) => ({
                    id: r.id,
                    label: r.name,
                    detail: `${RIDER_STATUS_WORDS[r.status]} · ${formatPhone(r.phone)}`,
                    unavailable: RIDER_UNAVAILABLE[r.status],
                })}
                confirmTitle={(r) => `Give this job to ${r.name}?`}
                confirmMessage={(r) =>
                    `${r.name} sees the job in the rider app straight away, even if they're offline, and the customer sees their name. ` +
                    `They collect from ${current.vendor.businessName}. Only do this after they've agreed on the phone.`
                }
                confirmLabel="Assign rider"
                submit={async (r) => {
                    await apiFetch(`/orders/${current.id}/assign`, { method: "POST", body: { riderId: r.id } });
                }}
                onDone={finish}
                onCancel={() => setDialog(null)}
            />

            {/* Refund by hand: the app sends no money, it only records that the admin did */}
            <ConfirmDialog
                visible={dialog === "refund"}
                title="Mark this order as refunded?"
                message={
                    `The app doesn't send refunds. First send ${formatKsh(current.totalAmount)} back to ${customerName} ` +
                    `(${formatPhone(current.customer.phone)}) from the M-Pesa portal. Only then mark it here. ` +
                    "This closes the order for good and can't be undone."
                }
                confirmLabel="Mark refunded"
                destructive
                busy={busy}
                confirmDisabled={!refundConfirmed}
                error={error}
                onConfirm={() => void markRefunded()}
                onCancel={() => setDialog(null)}
            >
                <Pressable
                    onPress={() => setRefundConfirmed((v) => !v)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: refundConfirmed }}
                    accessibilityLabel={`I have sent ${formatKsh(current.totalAmount)} back in M-Pesa`}
                    style={styles.check}
                >
                    <Ionicons
                        name={refundConfirmed ? "checkbox" : "square-outline"}
                        size={24}
                        color={refundConfirmed ? colors.primaryDark : colors.textSecondary}
                    />
                    <Text style={styles.checkText}>I have sent {formatKsh(current.totalAmount)} back in M-Pesa</Text>
                </Pressable>
            </ConfirmDialog>
        </Modal>
    );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
    return (
        <View style={styles.section}>
            <Text style={styles.sectionTitle} accessibilityRole="header">
                {title}
            </Text>
            {children}
        </View>
    );
}

function Line({ label, value }: { label: string; value: string }) {
    return (
        <View style={styles.line}>
            <Text style={styles.lineLabel}>{label}</Text>
            <Text style={styles.lineValue} selectable>
                {value}
            </Text>
        </View>
    );
}

// A phone number with a Call button. The number is selectable, for copying on a computer.
function PhoneLine({ label, phone, who }: { label: string; phone: string; who: string }) {
    return (
        <View style={styles.line}>
            <Text style={styles.lineLabel}>{label}</Text>
            <View style={styles.phoneRow}>
                <Text style={styles.lineValue} selectable>
                    {formatPhone(phone)}
                </Text>
                <Pressable
                    onPress={() => call(phone)}
                    accessibilityRole="link"
                    accessibilityLabel={`Call ${who} on ${formatPhone(phone)}`}
                    style={({ pressed }) => [styles.callButton, pressed && styles.callPressed]}
                >
                    <Ionicons name="call" size={16} color={colors.white} />
                    <Text style={styles.callText}>Call</Text>
                </Pressable>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: "rgba(0, 0, 0, 0.45)", justifyContent: "flex-end" },
    backdropWide: { justifyContent: "center", alignItems: "center", padding: spacing[6] },
    // Phones: a sheet filling the screen. Wide: a centred panel.
    panel: { flex: 1, backgroundColor: colors.white },
    panelWide: { flex: 0, width: "100%", maxWidth: 640, maxHeight: "92%", borderRadius: radius.lg, overflow: "hidden", ...shadows.md },
    topBar: {
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: spacing[5],
        paddingVertical: spacing[3],
        borderBottomWidth: 1,
        borderBottomColor: colors.borderLight,
    },
    topTitle: { ...type.heading, color: colors.textPrimary, flex: 1 },
    close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    scroll: { padding: spacing[5], gap: spacing[2], paddingBottom: spacing[10] },
    headline: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: spacing[3] },
    product: { ...type.title, color: colors.textPrimary },
    meta: { ...type.body, color: colors.textSecondary },
    total: { ...type.price, fontSize: 20, lineHeight: 26, color: colors.textPrimary },
    section: { marginTop: spacing[4], gap: spacing[2], paddingTop: spacing[4], borderTopWidth: 1, borderTopColor: colors.borderLight },
    sectionTitle: { ...type.caption, textTransform: "uppercase", letterSpacing: 0.6, color: colors.textMuted },
    line: { gap: 2 },
    lineLabel: { ...type.caption, color: colors.textSecondary },
    lineValue: { ...type.label, fontSize: 15, color: colors.textPrimary },
    none: { ...type.body, color: colors.textSecondary },
    help: { ...type.body, color: colors.textSecondary },
    phoneRow: { flexDirection: "row", alignItems: "center", gap: spacing[3], flexWrap: "wrap" },
    callButton: {
        flexDirection: "row",
        alignItems: "center",
        gap: spacing[1],
        minHeight: 44,
        paddingHorizontal: spacing[4],
        borderRadius: radius.pill,
        backgroundColor: colors.black,
    },
    callPressed: { opacity: 0.85 },
    callText: { ...type.label, color: colors.white },
    check: { flexDirection: "row", alignItems: "center", gap: spacing[3], minHeight: 48 },
    checkText: { ...type.label, color: colors.textPrimary, flex: 1 },
});

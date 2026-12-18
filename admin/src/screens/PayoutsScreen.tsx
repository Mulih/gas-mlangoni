import { useState } from "react";
import { View, Text, ScrollView, RefreshControl, StyleSheet } from "react-native";
import { apiFetch, withQuery } from "../api/client";
import { errorMessage } from "../api/errors";
import type { AdminPayout } from "../api/types";
import { useApi, type ApiState } from "../hooks/useApi";
import { useIsWide } from "../hooks/useIsWide";
import { Screen } from "../components/Screen";
import { Card } from "../components/Card";
import { Field } from "../components/Field";
import { PrimaryButton } from "../components/PrimaryButton";
import { StatusPill } from "../components/StatusPill";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { TableBox, TableHeader, TableRow, type Column } from "../components/Table";
import { EmptyState, ErrorState, InlineError, LoadingState } from "../components/StateViews";
import { formatDateTime, formatKsh, formatPhone, shortId } from "../utils/format";
import { isValidReceipt, normaliseReceipt } from "../utils/validation";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { type } from "../theme/typography";

type Pending = { kind: "paid" | "failed"; payout: AdminPayout } | null;

const COLUMNS: Column[] = [
    { key: "who", title: "Pay to", flex: 1.6 },
    { key: "phone", title: "M-Pesa number", flex: 1.5 },
    { key: "amount", title: "Amount", flex: 1, align: "right" },
    { key: "order", title: "Order", flex: 1.4 },
    { key: "owed", title: "Owed since", flex: 1.1 },
    { key: "actions", title: "", flex: 2, align: "right" },
];

// "Shop" / "Rider": a payout only says which kind of recipient it is and their
// M-Pesa number; their name isn't in GET /payouts yet
const RECIPIENT: Record<AdminPayout["recipient"], string> = { VENDOR: "Shop", RIDER: "Rider" };

export function PayoutsScreen() {
    const wide = useIsWide();
    // Two lists: new payouts to send, and ones M-Pesa refused that need sending again
    const pendingList = useApi<AdminPayout[]>(withQuery("/payouts", { status: "PENDING" }));
    const failedList = useApi<AdminPayout[]>(withQuery("/payouts", { status: "FAILED" }));

    const [pending, setPending] = useState<Pending>(null);
    const [receipt, setReceipt] = useState("");
    const [receiptTouched, setReceiptTouched] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const refreshing = pendingList.refreshing || failedList.refreshing;
    const refresh = () => {
        void pendingList.reload();
        void failedList.reload();
    };

    function ask(kind: "paid" | "failed", payout: AdminPayout) {
        setReceipt("");
        setReceiptTouched(false);
        setError(null);
        setPending({ kind, payout });
    }

    const cleanReceipt = normaliseReceipt(receipt);
    const receiptOk = isValidReceipt(cleanReceipt);

    // PATCH /payouts/:id { status: "PAID", mpesaReceipt } or { status: "FAILED" }
    async function confirm() {
        if (!pending) return;
        if (pending.kind === "paid" && !receiptOk) {
            setReceiptTouched(true);
            return;
        }
        setBusy(true);
        setError(null);
        try {
            const body = pending.kind === "paid" ? { status: "PAID", mpesaReceipt: cleanReceipt } : { status: "FAILED" };
            await apiFetch(`/payouts/${pending.payout.id}`, { method: "PATCH", body });
            setPending(null);
            refresh();   // it moves lists (pending -> failed) or leaves them (paid)
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    const total = (pendingList.data?.length ?? 0) + (failedList.data?.length ?? 0);

    return (
        <Screen
            title="Payouts"
            subtitle={total > 0 ? `${total} to pay, oldest first` : "Shops' and riders' shares of delivered orders"}
            onRefresh={refresh}
            refreshing={refreshing}
        >
            <ScrollView
                contentContainerStyle={styles.scroll}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[colors.primaryDark]} />}
            >
                <Text style={styles.help}>
                    Send each payout from the M-Pesa portal, then record it here with the receipt from Safaricom's message.
                </Text>

                <PayoutSection
                    title="Failed: send again"
                    emptyTitle="No failed payouts"
                    state={failedList}
                    wide={wide}
                    onAsk={ask}
                    hideWhenEmpty
                />
                <PayoutSection title="To pay" emptyTitle="Everyone is paid" state={pendingList} wide={wide} onAsk={ask} />
            </ScrollView>

            <ConfirmDialog
                visible={pending?.kind === "paid"}
                title="Record payout as paid"
                message={
                    pending
                        ? `${formatKsh(pending.payout.amount)} to ${RECIPIENT[pending.payout.recipient].toLowerCase()} ` +
                          `${pending.payout.phone ? formatPhone(pending.payout.phone) : "(no number on file)"}. ` +
                          "Enter the receipt only after M-Pesa confirms the money was sent. Paid can't be undone."
                        : undefined
                }
                confirmLabel="Mark paid"
                busy={busy}
                confirmDisabled={!receiptOk}
                error={error}
                onConfirm={() => void confirm()}
                onCancel={() => setPending(null)}
            >
                <Field
                    label="M-Pesa receipt"
                    value={receipt}
                    onChangeText={setReceipt}
                    onBlur={() => setReceiptTouched(true)}
                    placeholder="e.g. QK12ABC3DE"
                    autoCapitalize="characters"
                    autoCorrect={false}
                    maxLength={14}
                    hint="10 letters and numbers, from Safaricom's confirmation SMS"
                    error={receiptTouched && receipt !== "" && !receiptOk ? "A receipt is 10 letters and numbers, like QK12ABC3DE." : null}
                    onSubmitEditing={() => void confirm()}
                    returnKeyType="done"
                />
            </ConfirmDialog>

            <ConfirmDialog
                visible={pending?.kind === "failed"}
                title="Mark payout as failed?"
                message={
                    pending
                        ? `Use this when M-Pesa refused the ${formatKsh(pending.payout.amount)} payment. ` +
                          "It moves to \"Failed: send again\" so it isn't forgotten. No money moves."
                        : undefined
                }
                confirmLabel="Mark failed"
                destructive
                busy={busy}
                error={error}
                onConfirm={() => void confirm()}
                onCancel={() => setPending(null)}
            />
        </Screen>
    );
}

interface SectionProps {
    title: string;
    emptyTitle: string;
    state: ApiState<AdminPayout[]>;
    wide: boolean;
    onAsk: (kind: "paid" | "failed", payout: AdminPayout) => void;
    hideWhenEmpty?: boolean;   // the failed list only matters when it has something in it
}

function PayoutSection({ title, emptyTitle, state, wide, onAsk, hideWhenEmpty }: SectionProps) {
    if (state.loading) return <LoadingState label={`Loading ${title}`} />;
    if (!state.data) return <ErrorState message={errorMessage(state.error)} onRetry={() => void state.reload()} />;
    if (state.data.length === 0 && hideWhenEmpty && !state.error) return null;

    const payouts = state.data;
    const actions = (p: AdminPayout) => (
        <View style={styles.actions}>
            {/* A failed payout is already marked failed: only "paid" makes sense next */}
            {p.status === "PENDING" ? (
                <PrimaryButton title="Failed" variant="danger" compact onPress={() => onAsk("failed", p)} />
            ) : null}
            <PrimaryButton title="Mark paid" compact onPress={() => onAsk("paid", p)} />
        </View>
    );

    return (
        <View style={styles.section}>
            <Text style={styles.sectionTitle} accessibilityRole="header">
                {title} ({payouts.length})
            </Text>
            {state.error ? <InlineError message={`Couldn't refresh. ${errorMessage(state.error)}`} /> : null}
            {payouts.length === 0 ? (
                <EmptyState title={emptyTitle} />
            ) : wide ? (
                <TableBox>
                    <TableHeader columns={COLUMNS} />
                    {payouts.map((p) => (
                        <TableRow
                            key={p.id}
                            columns={COLUMNS}
                            cells={{
                                who: (
                                    <View style={styles.who}>
                                        <Text style={styles.whoText}>{RECIPIENT[p.recipient]}</Text>
                                        {p.status === "FAILED" ? <StatusPill label="Failed" tone="danger" /> : null}
                                    </View>
                                ),
                                phone: p.phone ? formatPhone(p.phone) : "No number on file",
                                amount: formatKsh(p.amount),
                                order: `${p.order.size} ${p.order.brand} · #${shortId(p.orderId)}`,
                                owed: formatDateTime(p.createdAt),
                                actions: actions(p),
                            }}
                        />
                    ))}
                </TableBox>
            ) : (
                <View style={styles.cards}>
                    {payouts.map((p) => (
                        <Card key={p.id} style={styles.card}>
                            <View style={styles.cardTop}>
                                <Text style={styles.amount}>{formatKsh(p.amount)}</Text>
                                {p.status === "FAILED" ? <StatusPill label="Failed" tone="danger" /> : null}
                            </View>
                            <Text style={styles.line} selectable>
                                {RECIPIENT[p.recipient]} · {p.phone ? formatPhone(p.phone) : "No number on file"}
                            </Text>
                            <Text style={styles.meta}>
                                {p.order.size} {p.order.brand} · order #{shortId(p.orderId)} · owed since {formatDateTime(p.createdAt)}
                            </Text>
                            {actions(p)}
                        </Card>
                    ))}
                </View>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    scroll: { paddingHorizontal: spacing[5], paddingBottom: spacing[10], gap: spacing[4], flexGrow: 1 },
    help: { ...type.body, color: colors.textSecondary },
    section: { gap: spacing[3] },
    sectionTitle: { ...type.heading, color: colors.textPrimary },
    cards: { gap: spacing[3] },
    card: { gap: spacing[2] },
    cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    amount: { ...type.price, fontSize: 20, lineHeight: 26, color: colors.textPrimary },
    line: { ...type.body, color: colors.textPrimary },
    meta: { ...type.caption, color: colors.textMuted },
    who: { flexDirection: "row", alignItems: "center", gap: spacing[2], flexWrap: "wrap" },
    whoText: { ...type.body, color: colors.textPrimary },
    actions: { flexDirection: "row", gap: spacing[2], justifyContent: "flex-end", flexWrap: "wrap" },
});

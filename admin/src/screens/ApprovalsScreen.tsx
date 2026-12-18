import { useEffect, useState } from "react";
import { View, Text, ScrollView, RefreshControl, StyleSheet } from "react-native";
import { apiFetch, withQuery } from "../api/client";
import { errorMessage } from "../api/errors";
import type { AdminRider, AdminVendor } from "../api/types";
import type { TabScreenProps } from "../navigation/types";
import { useApi, type ApiState } from "../hooks/useApi";
import { useIsWide } from "../hooks/useIsWide";
import { Screen } from "../components/Screen";
import { Card } from "../components/Card";
import { FilterChips } from "../components/FilterChips";
import { PrimaryButton } from "../components/PrimaryButton";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { TableBox, TableHeader, TableRow, type Column } from "../components/Table";
import { EmptyState, ErrorState, InlineError, LoadingState } from "../components/StateViews";
import { formatDateTime, formatPhone } from "../utils/format";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { type } from "../theme/typography";

type Section = "vendors" | "riders";

// The decision waiting for confirmation, with everything the dialog needs to say
type Pending =
    | { kind: "verifyVendor" | "rejectVendor"; vendor: AdminVendor }
    | { kind: "approveRider" | "suspendRider"; rider: AdminRider }
    | null;

const VENDOR_COLUMNS: Column[] = [
    { key: "name", title: "Shop", flex: 2 },
    { key: "permit", title: "EPRA permit", flex: 1.4 },
    { key: "phone", title: "Phone", flex: 1.4 },
    { key: "since", title: "Signed up", flex: 1.1 },
    { key: "actions", title: "", flex: 1.8, align: "right" },
];

const RIDER_COLUMNS: Column[] = [
    { key: "name", title: "Rider", flex: 2 },
    { key: "phone", title: "Phone", flex: 1.4 },
    { key: "email", title: "Email", flex: 2 },
    { key: "actions", title: "", flex: 1.8, align: "right" },
];

export function ApprovalsScreen({ route, navigation }: TabScreenProps<"Approvals">) {
    const wide = useIsWide();
    const [section, setSection] = useState<Section>(route.params?.section ?? "vendors");
    const vendors = useApi<AdminVendor[]>(withQuery("/vendors", { permitStatus: "PENDING" }));
    const riders = useApi<AdminRider[]>(withQuery("/riders", { approvalStatus: "PENDING" }));

    const [pending, setPending] = useState<Pending>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Arriving from an Overview tile with { section }: show it, then clear the parameter
    useEffect(() => {
        const wanted = route.params?.section;
        if (wanted) {
            setSection(wanted);
            navigation.setParams({ section: undefined });
        }
    }, [route.params?.section, navigation]);

    const active = section === "vendors" ? vendors : riders;
    const refresh = () => {
        void vendors.reload();
        void riders.reload();
    };

    function ask(next: Exclude<Pending, null>) {
        setError(null);
        setPending(next);
    }

    // Sends the confirmed decision, then reloads the list it came from
    async function confirm() {
        const p = pending;
        if (!p) return;
        setBusy(true);
        setError(null);
        try {
            if ("vendor" in p) {
                await apiFetch(`/vendors/${p.vendor.id}`, {
                    method: "PATCH",
                    body: { permitStatus: p.kind === "verifyVendor" ? "VERIFIED" : "REJECTED" },
                });
                await vendors.reload();
            } else {
                await apiFetch(`/riders/${p.rider.id}/approval`, {
                    method: "PATCH",
                    body: { status: p.kind === "approveRider" ? "APPROVED" : "SUSPENDED" },
                });
                await riders.reload();
            }
            setPending(null);
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    const chipLabel = (label: string, state: ApiState<unknown[]>) => (state.data ? `${label} (${state.data.length})` : label);

    return (
        <Screen title="Approvals" subtitle="New shops and riders waiting for you" onRefresh={refresh} refreshing={active.refreshing}>
            <FilterChips
                options={[
                    { key: "vendors", label: chipLabel("Shops", vendors) },
                    { key: "riders", label: chipLabel("Riders", riders) },
                ]}
                selected={section}
                onSelect={setSection}
                accessibilityLabel="Approval lists"
            />
            <ScrollView
                contentContainerStyle={styles.scroll}
                refreshControl={<RefreshControl refreshing={active.refreshing} onRefresh={refresh} colors={[colors.primaryDark]} />}
            >
                {section === "vendors" ? (
                    <Text style={styles.help}>
                        Check each EPRA permit number on the EPRA website before verifying. A verified shop starts receiving orders.
                    </Text>
                ) : (
                    <Text style={styles.help}>
                        Check the rider's ID and riding licence before approving. Suspending stops them getting jobs at once.
                    </Text>
                )}

                {active.loading ? (
                    <LoadingState />
                ) : !active.data ? (
                    <ErrorState message={errorMessage(active.error)} onRetry={() => void active.reload()} />
                ) : (
                    <>
                        {active.error ? <InlineError message={`Couldn't refresh. ${errorMessage(active.error)}`} /> : null}
                        {section === "vendors" ? (
                            <VendorList vendors={vendors.data ?? []} wide={wide} onAsk={ask} />
                        ) : (
                            <RiderList riders={riders.data ?? []} wide={wide} onAsk={ask} />
                        )}
                    </>
                )}
            </ScrollView>

            <ConfirmDialog
                visible={pending !== null}
                {...dialogText(pending)}
                busy={busy}
                error={error}
                onConfirm={() => void confirm()}
                onCancel={() => setPending(null)}
            />
        </Screen>
    );
}

// The words for each decision. Rejecting and suspending are the ones that stop
// someone working, so they get the red-outline button.
function dialogText(p: Pending): { title: string; message: string; confirmLabel: string; destructive: boolean } {
    if (!p) return { title: "", message: "", confirmLabel: "OK", destructive: false };
    switch (p.kind) {
        case "verifyVendor":
            return {
                title: `Verify ${p.vendor.businessName}?`,
                message: `You've checked EPRA permit ${p.vendor.epraPermitNumber ?? "(none given)"} and it's valid. The shop can open and receive orders straight away.`,
                confirmLabel: "Verify permit",
                destructive: false,
            };
        case "rejectVendor":
            return {
                title: `Reject ${p.vendor.businessName}?`,
                message: "The shop stays unable to receive orders, and the vendor app tells them the permit was rejected. Phone them to explain what to fix.",
                confirmLabel: "Reject permit",
                destructive: true,
            };
        case "approveRider":
            return {
                title: `Approve ${p.rider.name}?`,
                message: "They can go online in the rider app and start receiving delivery jobs.",
                confirmLabel: "Approve rider",
                destructive: false,
            };
        case "suspendRider":
            return {
                title: `Suspend ${p.rider.name}?`,
                message:
                    "They won't be able to go online or receive jobs. This screen only lists riders waiting for approval, " +
                    "so undoing a suspension needs a developer for now.",
                confirmLabel: "Suspend rider",
                destructive: true,
            };
    }
}

function VendorList({ vendors, wide, onAsk }: { vendors: AdminVendor[]; wide: boolean; onAsk: (p: Exclude<Pending, null>) => void }) {
    if (vendors.length === 0) return <EmptyState title="No shops waiting" body="New shops appear here after they sign up in the vendor app." />;

    const actions = (v: AdminVendor) => (
        <View style={styles.actions}>
            <PrimaryButton title="Reject" variant="danger" compact onPress={() => onAsk({ kind: "rejectVendor", vendor: v })} />
            <PrimaryButton title="Verify" compact onPress={() => onAsk({ kind: "verifyVendor", vendor: v })} />
        </View>
    );

    if (wide) {
        return (
            <TableBox>
                <TableHeader columns={VENDOR_COLUMNS} />
                {vendors.map((v) => (
                    <TableRow
                        key={v.id}
                        columns={VENDOR_COLUMNS}
                        cells={{
                            name: v.businessName,
                            permit: v.epraPermitNumber ?? "None given",
                            phone: v.payoutPhone ? formatPhone(v.payoutPhone) : "None",
                            since: formatDateTime(v.createdAt),
                            actions: actions(v),
                        }}
                    />
                ))}
            </TableBox>
        );
    }
    return (
        <View style={styles.cards}>
            {vendors.map((v) => (
                <Card key={v.id} style={styles.card}>
                    <Text style={styles.name}>{v.businessName}</Text>
                    <Text style={styles.line} selectable>
                        EPRA permit: {v.epraPermitNumber ?? "None given"}
                    </Text>
                    <Text style={styles.line} selectable>
                        Phone: {v.payoutPhone ? formatPhone(v.payoutPhone) : "None"}
                    </Text>
                    <Text style={styles.meta}>Signed up {formatDateTime(v.createdAt)}</Text>
                    {actions(v)}
                </Card>
            ))}
        </View>
    );
}

function RiderList({ riders, wide, onAsk }: { riders: AdminRider[]; wide: boolean; onAsk: (p: Exclude<Pending, null>) => void }) {
    if (riders.length === 0) return <EmptyState title="No riders waiting" body="New riders appear here after they sign up in the rider app." />;

    const actions = (r: AdminRider) => (
        <View style={styles.actions}>
            <PrimaryButton title="Suspend" variant="danger" compact onPress={() => onAsk({ kind: "suspendRider", rider: r })} />
            <PrimaryButton title="Approve" compact onPress={() => onAsk({ kind: "approveRider", rider: r })} />
        </View>
    );

    if (wide) {
        return (
            <TableBox>
                <TableHeader columns={RIDER_COLUMNS} />
                {riders.map((r) => (
                    <TableRow
                        key={r.id}
                        columns={RIDER_COLUMNS}
                        cells={{ name: r.name, phone: formatPhone(r.phone), email: r.email ?? "None", actions: actions(r) }}
                    />
                ))}
            </TableBox>
        );
    }
    return (
        <View style={styles.cards}>
            {riders.map((r) => (
                <Card key={r.id} style={styles.card}>
                    <Text style={styles.name}>{r.name}</Text>
                    <Text style={styles.line} selectable>
                        Phone: {formatPhone(r.phone)}
                    </Text>
                    <Text style={styles.line} selectable>
                        Email: {r.email ?? "None"}
                    </Text>
                    {actions(r)}
                </Card>
            ))}
        </View>
    );
}

const styles = StyleSheet.create({
    scroll: { paddingHorizontal: spacing[5], paddingBottom: spacing[10], gap: spacing[3], flexGrow: 1 },
    help: { ...type.body, color: colors.textSecondary },
    cards: { gap: spacing[3] },
    card: { gap: spacing[2] },
    name: { ...type.heading, color: colors.textPrimary },
    line: { ...type.body, color: colors.textPrimary },
    meta: { ...type.caption, color: colors.textMuted },
    actions: { flexDirection: "row", gap: spacing[2], justifyContent: "flex-end", marginTop: spacing[1], flexWrap: "wrap" },
});

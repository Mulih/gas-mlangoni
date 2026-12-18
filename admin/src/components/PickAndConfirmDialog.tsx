import { useEffect, useState } from "react";
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { ConfirmDialog } from "./ConfirmDialog";
import { errorMessage } from "../api/errors";
import { colors } from "../theme/colors";
import { radius } from "../theme/radius";
import { spacing } from "../theme/spacing";
import { type } from "../theme/typography";

// How the dialog shows one choice
export interface PickOption {
    id: string;
    label: string;               // e.g. the shop's name
    detail?: string;             // e.g. "Open · 0712 345 678"
    unavailable?: string | null; // a reason it can't be picked, e.g. "On a delivery"; null = pickable
}

interface Props<T> {
    visible: boolean;
    title: string;                                 // "Assign a shop"
    intro: string;                                 // what to do before picking (phone them first)
    emptyText: string;                             // when the list comes back empty
    load: () => Promise<T[]>;                      // fetched each time the dialog opens, so it's current
    toOption: (item: T) => PickOption;
    confirmTitle: (item: T) => string;             // second step's heading
    confirmMessage: (item: T) => string;           // second step's "are you sure" text
    confirmLabel: string;                          // "Assign shop"
    submit: (item: T) => Promise<void>;            // the server call; throw to show the error in the dialog
    onDone: () => void;                            // after a successful submit
    onCancel: () => void;
}

// Two steps in one dialog: pick from a list, then confirm the pick. Used to
// give a stuck order to a shop or a rider by hand.
export function PickAndConfirmDialog<T>({
    visible,
    title,
    intro,
    emptyText,
    load,
    toOption,
    confirmTitle,
    confirmMessage,
    confirmLabel,
    submit,
    onDone,
    onCancel,
}: Props<T>) {
    const [items, setItems] = useState<T[] | null>(null);
    const [loadError, setLoadError] = useState<unknown>(null);
    const [attempt, setAttempt] = useState(0);
    const [picked, setPicked] = useState<T | null>(null);
    const [step, setStep] = useState<"pick" | "confirm">("pick");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Fresh list every time the dialog opens (or "Try again" is pressed)
    useEffect(() => {
        if (!visible) return;
        let cancelled = false;
        setItems(null);
        setLoadError(null);
        setPicked(null);
        setStep("pick");
        setError(null);
        load()
            .then((result) => {
                if (!cancelled) setItems(result);
            })
            .catch((err: unknown) => {
                if (!cancelled) setLoadError(err);
            });
        return () => {
            cancelled = true;
        };
        // `load` is left out on purpose: callers pass a new arrow each render,
        // and reloading the list on every parent render would reset the pick
    }, [visible, attempt]);

    async function confirm() {
        if (!picked) return;
        setBusy(true);
        setError(null);
        try {
            await submit(picked);
            onDone();
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    if (step === "confirm" && picked) {
        return (
            <ConfirmDialog
                visible={visible}
                title={confirmTitle(picked)}
                message={confirmMessage(picked)}
                confirmLabel={confirmLabel}
                cancelLabel="Back"
                busy={busy}
                error={error}
                onConfirm={() => void confirm()}
                onCancel={() => {
                    setStep("pick");
                    setError(null);
                }}
            />
        );
    }

    return (
        <ConfirmDialog
            visible={visible}
            title={title}
            message={intro}
            confirmLabel="Next"
            confirmDisabled={!picked}
            onConfirm={() => setStep("confirm")}
            onCancel={onCancel}
        >
            {loadError ? (
                <View style={styles.center}>
                    <Text style={styles.error}>{errorMessage(loadError)}</Text>
                    <Pressable onPress={() => setAttempt((n) => n + 1)} accessibilityRole="button" style={styles.retry}>
                        <Text style={styles.retryText}>Try again</Text>
                    </Pressable>
                </View>
            ) : items === null ? (
                <View style={styles.center}>
                    <ActivityIndicator color={colors.primaryDark} accessibilityLabel="Loading" />
                </View>
            ) : items.length === 0 ? (
                <Text style={styles.empty}>{emptyText}</Text>
            ) : (
                <View accessibilityRole="radiogroup" style={styles.list}>
                    {items.map((item) => {
                        const option = toOption(item);
                        const on = picked !== null && toOption(picked).id === option.id;
                        const blocked = !!option.unavailable;
                        return (
                            <Pressable
                                key={option.id}
                                onPress={() => setPicked(item)}
                                disabled={blocked}
                                accessibilityRole="radio"
                                accessibilityState={{ checked: on, disabled: blocked }}
                                accessibilityLabel={[option.label, option.detail, option.unavailable].filter(Boolean).join(". ")}
                                style={({ pressed }) => [styles.option, on && styles.optionOn, pressed && styles.optionPressed, blocked && styles.optionBlocked]}
                            >
                                <Ionicons
                                    name={on ? "radio-button-on" : "radio-button-off"}
                                    size={22}
                                    color={on ? colors.primaryDark : colors.textMuted}
                                />
                                <View style={styles.optionText}>
                                    <Text style={styles.optionLabel}>{option.label}</Text>
                                    {option.detail ? <Text style={styles.optionDetail}>{option.detail}</Text> : null}
                                    {option.unavailable ? <Text style={styles.optionUnavailable}>{option.unavailable}</Text> : null}
                                </View>
                            </Pressable>
                        );
                    })}
                </View>
            )}
        </ConfirmDialog>
    );
}

const styles = StyleSheet.create({
    center: { alignItems: "center", gap: spacing[2], paddingVertical: spacing[4] },
    error: { ...type.body, color: "#B91C1C", textAlign: "center" },
    retry: { minHeight: 44, justifyContent: "center", paddingHorizontal: spacing[4] },
    retryText: { ...type.label, color: colors.primaryDark },
    empty: { ...type.body, color: colors.textSecondary, paddingVertical: spacing[3] },
    list: { gap: spacing[2] },
    option: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: spacing[3],
        minHeight: 56,
        padding: spacing[3],
        borderRadius: radius.sm,
        borderWidth: 1,
        borderColor: colors.borderLight,
    },
    optionOn: { borderColor: colors.primaryDark, backgroundColor: colors.primaryTint },
    optionPressed: { backgroundColor: colors.whiteSoft },
    optionBlocked: { opacity: 0.55 },
    optionText: { flex: 1, gap: 2 },
    optionLabel: { ...type.label, color: colors.textPrimary },
    optionDetail: { ...type.caption, color: colors.textSecondary },
    optionUnavailable: { ...type.caption, color: colors.warning },
});

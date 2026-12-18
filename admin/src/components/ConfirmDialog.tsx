import type { ReactNode } from "react";
import { Modal, View, Text, Pressable, StyleSheet, ScrollView } from "react-native";
import { PrimaryButton } from "./PrimaryButton";
import { colors } from "../theme/colors";
import { radius } from "../theme/radius";
import { shadows } from "../theme/shadows";
import { spacing } from "../theme/spacing";
import { type } from "../theme/typography";

interface Props {
    visible: boolean;
    title: string;
    message?: string;
    children?: ReactNode;           // extra content: a form field, a list to pick from
    confirmLabel: string;
    cancelLabel?: string;
    destructive?: boolean;          // red outline confirm button for actions that are hard to undo
    busy?: boolean;                 // the action is being sent: both buttons wait
    confirmDisabled?: boolean;      // e.g. until a valid receipt is typed
    error?: string | null;          // why the last attempt failed, shown inside the dialog
    onConfirm: () => void;
    onCancel: () => void;
}

// A confirmation that works on Android AND the web. React Native's Alert.alert
// does nothing in a browser, so every "are you sure?" goes through this instead.
// Modal is also what Android's back button closes (onRequestClose).
export function ConfirmDialog({
    visible,
    title,
    message,
    children,
    confirmLabel,
    cancelLabel = "Cancel",
    destructive,
    busy,
    confirmDisabled,
    error,
    onConfirm,
    onCancel,
}: Props) {
    // While sending, closing would hide whether it worked, so cancel waits too
    const cancel = () => {
        if (!busy) onCancel();
    };
    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={cancel}>
            <View style={styles.backdrop}>
                {/* Tapping outside the box cancels, like a native dialog */}
                <Pressable style={StyleSheet.absoluteFill} onPress={cancel} accessibilityLabel="Close dialog" accessibilityRole="button" />
                <View style={styles.dialog} accessibilityViewIsModal accessibilityRole="alert">
                    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
                        <Text style={styles.title} accessibilityRole="header">
                            {title}
                        </Text>
                        {message ? <Text style={styles.message}>{message}</Text> : null}
                        {children}
                        {error ? (
                            <Text style={styles.error} accessibilityLiveRegion="polite">
                                {error}
                            </Text>
                        ) : null}
                    </ScrollView>
                    <View style={styles.actions}>
                        <View style={styles.action}>
                            <PrimaryButton title={cancelLabel} onPress={cancel} variant="outline" disabled={busy} />
                        </View>
                        <View style={styles.action}>
                            <PrimaryButton
                                title={confirmLabel}
                                onPress={onConfirm}
                                variant={destructive ? "danger" : "primary"}
                                busy={busy}
                                disabled={confirmDisabled}
                            />
                        </View>
                    </View>
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    backdrop: {
        flex: 1,
        backgroundColor: "rgba(0, 0, 0, 0.45)",
        alignItems: "center",
        justifyContent: "center",
        padding: spacing[5],
    },
    dialog: {
        width: "100%",
        maxWidth: 480,
        maxHeight: "90%",
        backgroundColor: colors.white,
        borderRadius: radius.lg,
        ...shadows.md,
    },
    scroll: { padding: spacing[6], gap: spacing[3] },
    title: { ...type.heading, fontSize: 19, lineHeight: 24, color: colors.textPrimary },
    message: { ...type.body, color: colors.textSecondary },
    error: { ...type.body, color: "#B91C1C" },
    actions: {
        flexDirection: "row",
        gap: spacing[3],
        paddingHorizontal: spacing[6],
        paddingBottom: spacing[6],
    },
    action: { flex: 1 },
});

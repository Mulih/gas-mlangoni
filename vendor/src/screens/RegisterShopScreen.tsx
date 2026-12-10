import { useState } from "react";
import { View, Text, TextInput, Pressable, StyleSheet, ScrollView, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../auth/AuthContext";
import { authErrorMessage, errorCode } from "../auth/errors";
import { ConfirmPhoneScreen } from "./ConfirmPhoneScreen";
import { PrimaryButton } from "../components/PrimaryButton";
import { currentPosition, locationErrorMessage, type Position } from "../utils/location";
import { toKenyanPhone } from "../utils/phone";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { type } from "../theme/typography";

const PHONE_HINT = "Enter a valid Safaricom or Airtel number, like 0712 345 678.";

// Sign-up, step 1: the shop's details and where it is. Step 2
// (ConfirmPhoneScreen) proves the payout number with an SMS code.
export function RegisterShopScreen() {
    const { requestPhoneCode, googleName, signOut } = useAuth();
    const [businessName, setBusinessName] = useState(googleName ?? "");   // a starting point; most shops have their own name
    const [permit, setPermit] = useState("");
    const [phone, setPhone] = useState("+254");                            // pre-filled country code
    const [position, setPosition] = useState<Position | null>(null);       // null until the shop is pinned
    const [locating, setLocating] = useState(false);
    // One message per field, shown under it; formError above the button
    const [errors, setErrors] = useState<{ name?: string; permit?: string; phone?: string; location?: string }>({});
    const [formError, setFormError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    // Set once the SMS has gone out: what the code step needs. null = still on the form.
    const [pending, setPending] = useState<{ phone: string; retryAfterSec: number } | null>(null);

    async function pinShop() {
        setLocating(true);
        setErrors((e) => ({ ...e, location: undefined }));
        try {
            setPosition(await currentPosition());
        } catch (err) {
            setErrors((e) => ({ ...e, location: locationErrorMessage(err) }));
        } finally {
            setLocating(false);
        }
    }

    async function handleSubmit() {
        const name = businessName.trim();
        const permitNumber = permit.trim();
        const fullPhone = toKenyanPhone(phone);
        // Check every field before sending, so all problems show at once
        const next = {
            name: name ? undefined : "Enter your shop's name",
            permit: permitNumber ? undefined : "Enter your EPRA permit number",
            phone: fullPhone ? undefined : PHONE_HINT,
            location: position ? undefined : "Pin your shop's location first",
        };
        setErrors(next);
        setFormError(null);
        if (!name || !permitNumber || !fullPhone || !position) return;

        setBusy(true);
        try {
            const retryAfterSec = await requestPhoneCode(fullPhone);   // texts the code
            setPending({ phone: fullPhone, retryAfterSec });
        } catch (err) {
            if (errorCode(err) === "invalid_phone") setErrors((e) => ({ ...e, phone: PHONE_HINT }));
            else setFormError(authErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    // The form stays mounted in memory (this component), so "Change" comes back to what was typed
    if (pending && position) {
        return (
            <ConfirmPhoneScreen
                details={{ businessName: businessName.trim(), epraPermitNumber: permit.trim(), payoutPhone: pending.phone, ...position }}
                retryAfterSec={pending.retryAfterSec}
                onBack={() => setPending(null)}
            />
        );
    }

    return (
        <SafeAreaView style={styles.safeArea}>
            {/* handled: tapping the button while the keyboard is open still works */}
            <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
                <Text style={styles.title} accessibilityRole="header">Register your shop</Text>
                <Text style={styles.body}>
                    We check your EPRA permit before orders start coming. Payouts go to the M-Pesa number below.
                </Text>

                <Text style={styles.label}>Shop name</Text>
                <TextInput
                    value={businessName}
                    onChangeText={setBusinessName}
                    style={[styles.input, errors.name && styles.inputError]}
                    maxLength={80}                       // same limit as the backend
                    autoCapitalize="words"
                    accessibilityLabel="Shop name"
                    editable={!busy}
                />
                {errors.name ? <Text style={styles.fieldError}>{errors.name}</Text> : null}

                <Text style={styles.label}>EPRA permit number</Text>
                <TextInput
                    value={permit}
                    onChangeText={setPermit}
                    style={[styles.input, errors.permit && styles.inputError]}
                    maxLength={40}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    accessibilityLabel="EPRA permit number"
                    editable={!busy}
                />
                {errors.permit ? <Text style={styles.fieldError}>{errors.permit}</Text> : null}

                <Text style={styles.label}>M-Pesa number for payouts</Text>
                <TextInput
                    value={phone}
                    onChangeText={setPhone}
                    style={[styles.input, errors.phone && styles.inputError]}
                    keyboardType="phone-pad"
                    autoComplete="tel"
                    textContentType="telephoneNumber"
                    accessibilityLabel="M-Pesa number for payouts"
                    editable={!busy}
                />
                {errors.phone ? (
                    <Text style={styles.fieldError}>{errors.phone}</Text>
                ) : (
                    <Text style={styles.fieldHint}>We'll text a code to confirm it's yours.</Text>
                )}

                <Text style={styles.label}>Shop location</Text>
                <Pressable
                    onPress={pinShop}
                    disabled={locating || busy}
                    accessibilityRole="button"
                    accessibilityLabel={position ? "Location pinned. Pin again" : "Pin my shop's location"}
                    style={[styles.locationButton, errors.location && styles.inputError]}
                >
                    {locating ? (
                        <ActivityIndicator color={colors.primaryDark} />
                    ) : (
                        <Ionicons
                            name={position ? "checkmark-circle" : "location-outline"}
                            size={22}
                            color={position ? colors.success : colors.primaryDark}
                        />
                    )}
                    <Text style={styles.locationText}>
                        {locating ? "Finding you…" : position ? "Location pinned. Tap to pin again" : "Pin my shop's location"}
                    </Text>
                </Pressable>
                {errors.location ? (
                    <Text style={styles.fieldError}>{errors.location}</Text>
                ) : (
                    <Text style={styles.fieldHint}>Do this standing inside your shop. Orders go to the nearest shop.</Text>
                )}

                {formError ? (
                    <Text style={styles.formError} accessibilityRole="alert">{formError}</Text>
                ) : null}

                <View style={styles.button}>
                    <PrimaryButton title={busy ? "Sending…" : "Send code"} onPress={handleSubmit} disabled={busy || locating} />
                </View>

                {/* escape hatch if they picked the wrong Google account */}
                <Pressable onPress={() => void signOut()} accessibilityRole="button" style={styles.link} hitSlop={8}>
                    <Text style={styles.linkText}>Use a different Google account</Text>
                </Pressable>
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.white },
    content: { padding: spacing[6], paddingTop: spacing[10] },
    title: { ...type.title, color: colors.textPrimary, marginBottom: spacing[2] },
    body: { ...type.body, color: colors.textSecondary, marginBottom: spacing[2] },
    label: { ...type.label, color: colors.textPrimary, marginBottom: spacing[2], marginTop: spacing[4] },
    input: {
        ...type.body,
        fontSize: 16,                        // 16+ also stops iOS zooming in on focus
        minHeight: 48,                       // comfortable tap target
        borderWidth: 1,
        borderColor: colors.borderLight,
        borderRadius: radius.md,
        paddingHorizontal: spacing[4],
        color: colors.textPrimary,
    },
    inputError: { borderColor: colors.error },
    locationButton: {
        flexDirection: "row", alignItems: "center", gap: spacing[3], minHeight: 48,
        borderWidth: 1, borderColor: colors.borderLight, borderRadius: radius.md, paddingHorizontal: spacing[4],
    },
    locationText: { ...type.label, color: colors.textPrimary, flex: 1 },
    fieldError: { ...type.caption, color: colors.error, marginTop: spacing[1] },
    fieldHint: { ...type.caption, color: colors.textMuted, marginTop: spacing[1] },
    formError: { ...type.label, color: colors.error, marginTop: spacing[5] },
    button: { marginTop: spacing[6] },
    link: { alignSelf: "center", marginTop: spacing[5], minHeight: 44, justifyContent: "center" },
    linkText: { ...type.label, color: colors.primaryDark },
});

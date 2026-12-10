import { useState } from "react";
import { View, Text, Pressable, StyleSheet, ScrollView, ActivityIndicator, KeyboardAvoidingView, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../auth/AuthContext";
import { authErrorMessage, errorCode } from "../auth/errors";
import { ConfirmPhoneScreen } from "./ConfirmPhoneScreen";
import { StepHeader } from "../components/StepHeader";
import { Field } from "../components/Field";
import { PrimaryButton } from "../components/PrimaryButton";
import { currentPosition, locationErrorMessage, type PositionFix } from "../utils/location";
import { toKenyanPhone } from "../utils/phone";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { shadows } from "../theme/shadows";
import { fonts, type } from "../theme/typography";

const PHONE_HINT = "Enter a valid Safaricom or Airtel number, like 712 345 678.";

type Errors = { name?: string; permit?: string; phone?: string; location?: string };

// A titled white card that groups related fields
function Section({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <View style={styles.section}>
            <Text style={styles.sectionTitle}>{title}</Text>
            <View style={styles.card}>{children}</View>
        </View>
    );
}

// Sign-up, step 1: the shop's details and where it is. Step 2
// (ConfirmPhoneScreen) proves the payout number with an SMS code.
export function RegisterShopScreen() {
    const { requestPhoneCode, googleName, signOut } = useAuth();
    const [businessName, setBusinessName] = useState(googleName ?? "");   // a starting point; most shops have their own name
    const [permit, setPermit] = useState("");
    const [phone, setPhone] = useState("");                                // the part after +254
    const [position, setPosition] = useState<PositionFix | null>(null);    // null until the shop is pinned
    const [locating, setLocating] = useState(false);
    const [errors, setErrors] = useState<Errors>({});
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
        setErrors({
            name: name ? undefined : "Enter your shop's name",
            permit: permitNumber ? undefined : "Enter your EPRA permit number",
            phone: fullPhone ? undefined : PHONE_HINT,
            location: position ? undefined : "Pin your shop's location first",
        });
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
                details={{
                    businessName: businessName.trim(),
                    epraPermitNumber: permit.trim(),
                    payoutPhone: pending.phone,
                    lat: position.lat,
                    lng: position.lng,
                }}
                retryAfterSec={pending.retryAfterSec}
                onBack={() => setPending(null)}
            />
        );
    }

    return (
        <SafeAreaView style={styles.safeArea}>
            {/* Keeps the focused field above the keyboard on iOS; Android resizes by itself */}
            <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
                <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                    <StepHeader
                        step={1}
                        total={2}
                        title="Tell us about your shop"
                        subtitle="We check your EPRA permit before orders start coming. It takes about two minutes."
                    />

                    <Section title="Shop">
                        <Field
                            label="Shop name"
                            value={businessName}
                            onChangeText={setBusinessName}
                            placeholder="e.g. Mama Njeri Gas"
                            maxLength={80}
                            autoCapitalize="words"
                            editable={!busy}
                            error={errors.name}
                            hint="Customers and riders see this name."
                        />
                        <Field
                            label="EPRA permit number"
                            value={permit}
                            onChangeText={setPermit}
                            placeholder="As on your LPG retail permit"
                            maxLength={40}
                            autoCapitalize="characters"
                            autoCorrect={false}
                            editable={!busy}
                            error={errors.permit}
                        />
                    </Section>

                    <Section title="Payouts">
                        <Field
                            label="M-Pesa number"
                            prefix="+254"
                            value={phone}
                            onChangeText={setPhone}
                            placeholder="712 345 678"
                            keyboardType="phone-pad"
                            autoComplete="tel"
                            textContentType="telephoneNumber"
                            editable={!busy}
                            error={errors.phone}
                            hint="Your earnings are sent here. We'll text a code to confirm it's yours."
                        />
                    </Section>

                    <Section title="Location">
                        <Pressable
                            onPress={pinShop}
                            disabled={locating || busy}
                            accessibilityRole="button"
                            accessibilityLabel={position ? "Shop location pinned. Pin again" : "Pin my shop's location"}
                            style={({ pressed }) => [styles.locationRow, pressed && styles.pressed]}
                        >
                            <View style={[styles.pin, position ? styles.pinDone : null, errors.location ? styles.pinError : null]}>
                                {locating ? (
                                    <ActivityIndicator color={colors.primaryDark} />
                                ) : (
                                    <Ionicons
                                        name={position ? "checkmark" : "location"}
                                        size={24}
                                        color={position ? colors.white : colors.primaryDark}
                                    />
                                )}
                            </View>
                            <View style={styles.locationText}>
                                <Text style={styles.locationTitle}>
                                    {locating ? "Finding your shop…" : position ? "Shop location pinned" : "Pin my shop's location"}
                                </Text>
                                <Text style={[styles.locationDetail, errors.location ? styles.locationError : null]}>
                                    {errors.location
                                        ?? (position
                                            ? position.accuracyM !== null
                                                ? `Accurate to about ${Math.round(position.accuracyM)} m. Tap to pin again.`
                                                : "Tap to pin again."
                                            : "Do this standing inside your shop. Orders go to the nearest shop.")}
                                </Text>
                            </View>
                            {!locating ? <Ionicons name="chevron-forward" size={18} color={colors.textMuted} /> : null}
                        </Pressable>
                    </Section>

                    {formError ? <Text style={styles.formError} accessibilityRole="alert">{formError}</Text> : null}

                    <View style={styles.button}>
                        <PrimaryButton title={busy ? "Sending code…" : "Continue"} onPress={handleSubmit} disabled={busy || locating} />
                    </View>

                    {/* escape hatch if they picked the wrong Google account */}
                    <Pressable onPress={() => void signOut()} accessibilityRole="button" style={styles.link} hitSlop={8}>
                        <Text style={styles.linkText}>Use a different Google account</Text>
                    </Pressable>
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.whiteSoft },          // grey page, so the white cards stand out
    flex: { flex: 1 },
    content: { padding: spacing[5], paddingTop: spacing[6], paddingBottom: spacing[10] },

    section: { marginTop: spacing[6] },
    sectionTitle: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1.2, color: colors.textSecondary, marginBottom: spacing[2], marginLeft: spacing[1], textTransform: "uppercase" },
    card: { backgroundColor: colors.white, borderRadius: radius.lg, padding: spacing[4], gap: spacing[5], borderWidth: 1, borderColor: colors.borderLight, ...shadows.sm },

    locationRow: { flexDirection: "row", alignItems: "center", gap: spacing[4], minHeight: 56 },
    pressed: { opacity: 0.7 },
    pin: { width: 48, height: 48, borderRadius: radius.pill, backgroundColor: colors.primaryTint, alignItems: "center", justifyContent: "center" },
    pinDone: { backgroundColor: colors.success },
    pinError: { borderWidth: 1, borderColor: colors.error },
    locationText: { flex: 1, gap: 2 },
    locationTitle: { ...type.label, fontSize: 15, color: colors.textPrimary },
    locationDetail: { ...type.body, color: colors.textSecondary },
    locationError: { color: colors.error },

    formError: { ...type.label, color: colors.error, marginTop: spacing[5] },
    button: { marginTop: spacing[7] },
    link: { alignSelf: "center", marginTop: spacing[5], minHeight: 44, justifyContent: "center" },
    linkText: { ...type.label, color: colors.primaryDark },
});

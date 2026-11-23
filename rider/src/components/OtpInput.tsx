import { View, Text, TextInput, StyleSheet } from "react-native";
import { colors } from "../theme/colors";
import { radius } from "../theme/radius";
import { spacing } from "../theme/spacing";
import { fonts } from "../theme/typography";

export const OTP_LENGTH = 6;

interface Props {
    value: string;                      // the digits typed so far
    onChange: (code: string) => void;   // always digits only, at most OTP_LENGTH long
    disabled?: boolean;                 // true while the code is being checked
    hasError?: boolean;                 // red cells after a wrong code
}

// Six boxes that look like separate inputs but are ONE real TextInput, invisible and
// stretched over the row. One input is what lets the phone offer the code straight from
// the SMS (oneTimeCode on iOS, sms-otp on Android) and makes paste and backspace just work;
// six real inputs would need focus-juggling code for all of that.
export function OtpInput({ value, onChange, disabled, hasError }: Props) {
    return (
        <View style={styles.row}>
            {Array.from({ length: OTP_LENGTH }, (_, i) => (
                <View
                    key={i}
                    style={[
                        styles.cell,
                        i === value.length && !disabled && styles.cellActive,   // the box the next digit lands in
                        hasError && styles.cellError,
                    ]}
                >
                    <Text style={styles.digit}>{value[i] ?? ""}</Text>
                </View>
            ))}
            <TextInput
                style={styles.hiddenInput}
                value={value}
                onChangeText={(text) => onChange(text.replace(/\D/g, "").slice(0, OTP_LENGTH))}   // digits only, so a pasted "123 456" works
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="sms-otp"
                autoFocus
                caretHidden
                editable={!disabled}
                accessibilityLabel={`${OTP_LENGTH}-digit code`}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    row: { flexDirection: "row", gap: spacing[2] },
    // flex: 1 shares the row equally, so six cells fit any phone width
    cell: {
        flex: 1,
        height: 56,
        borderWidth: 1,
        borderColor: colors.borderLight,
        borderRadius: radius.md,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.white,
    },
    cellActive: { borderColor: colors.textPrimary, borderWidth: 2 },
    cellError: { borderColor: colors.error },
    digit: { fontFamily: fonts.bold, fontSize: 22, color: colors.textPrimary },
    // Covers the whole row, so a tap anywhere opens the keyboard. Invisible, not removed:
    // it still has to receive touches and typing.
    hiddenInput: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, opacity: 0 },
});

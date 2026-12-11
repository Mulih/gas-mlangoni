import { useState } from "react";
import { View, Text, TextInput, StyleSheet } from "react-native";
import { dark } from "../theme/dark";
import { radius } from "../theme/radius";
import { spacing } from "../theme/spacing";
import { fonts } from "../theme/typography";

interface Props {
    value: string;
    onChange: (text: string) => void;
    onSubmit: () => void;
    disabled?: boolean;
    hasError?: boolean;
    autoFocus?: boolean;
}

// The Kenyan phone field for the dark sign-in screens: a fixed "+254" and
// the rest typed. The border turns white while typing and red on an error.
export function PhoneField({ value, onChange, onSubmit, disabled, hasError, autoFocus }: Props) {
    const [focused, setFocused] = useState(false);
    return (
        <View style={[styles.row, focused && styles.focused, hasError && styles.error]}>
            <Text style={styles.prefix}>+254</Text>
            <TextInput
                style={styles.input}
                placeholder="712 345 678"
                placeholderTextColor={dark.placeholder}
                keyboardType="phone-pad"
                textContentType="telephoneNumber"
                autoComplete="tel"
                value={value}
                onChangeText={onChange}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                onSubmitEditing={onSubmit}
                editable={!disabled}
                autoFocus={autoFocus}
                accessibilityLabel="Phone number"
                selectionColor={dark.text}
            />
        </View>
    );
}

// Turns whatever was typed ("0712 345 678", "712345678", "+254712345678") into +254XXXXXXXXX,
// or null if it isn't a Kenyan mobile number. The server checks again; this just saves a round trip.
export function toKenyanPhone(input: string): string | null {
    const digits = input.replace(/\D/g, "").replace(/^(254|0)/, "");
    return /^[17]\d{8}$/.test(digits) ? `+254${digits}` : null;
}

export const PHONE_HINT = "Enter a valid Safaricom or Airtel number, like 712 345 678.";

const styles = StyleSheet.create({
    row: { flexDirection: "row", alignItems: "center", minHeight: 56, borderRadius: radius.md, borderWidth: 1, borderColor: dark.fieldLine, backgroundColor: dark.field, overflow: "hidden" },
    focused: { borderColor: dark.text },
    error: { borderColor: dark.error },
    prefix: { fontFamily: fonts.semiBold, fontSize: 17, color: dark.text, paddingLeft: spacing[4], paddingRight: spacing[3], borderRightWidth: 1, borderRightColor: dark.fieldLine, alignSelf: "stretch", textAlignVertical: "center", lineHeight: 56 },
    // 16+ also stops iOS zooming in on focus
    input: { flex: 1, minHeight: 56, paddingHorizontal: spacing[3], fontFamily: fonts.semiBold, fontSize: 17, letterSpacing: 0.5, color: dark.text },
});

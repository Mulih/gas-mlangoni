import { Alert, Linking } from "react-native";

// Placeholder until a real support line exists; change it here and every screen updates
export const SUPPORT_PHONE = "0700 000 000";

// Opens the phone dialer with the support number filled in
export function callSupport() {
    const digits = SUPPORT_PHONE.replace(/\s/g, "");             // "0700 000 000" -> "0700000000"
    Linking.openURL(`tel:${digits}`).catch(() =>                 // if this phone can't dial...
        Alert.alert("Call support", `Call us on ${SUPPORT_PHONE}`) // ...show the number instead
    );
}
import { Platform } from "react-native"; // dependent on iOS or Android

// React Native has no CSS box-shadow. iOS uses four shadow* properties,
// Android uses one number called elevation, so Platform.select picks per phone.
export const shadows = {
    // small, subtle lift for cards
    sm: Platform.select({
        ios: { shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8 },
        android: { elevation: 2 },
    }),
    // medium lift for floating elements
    md: Platform.select({
        ios: { shadowColor: "#000", shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.1, shadowRadius: 20 },
        android: { elevation: 6 },
    }),
    // red glow under primary buttons
    red: Platform.select({
        ios: { shadowColor: "#FF0000", shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.22, shadowRadius: 25 },
        android: { elevation: 8 },
    }),
};
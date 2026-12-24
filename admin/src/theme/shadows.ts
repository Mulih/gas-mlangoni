import { Platform } from "react-native";

// React Native has no CSS box-shadow on phones. iOS uses four shadow* properties,
// Android uses one number called elevation, and the web takes a real CSS boxShadow,
// so Platform.select picks the right one. Same values as the vendor app.
export const shadows = {
    // small, subtle lift for cards
    sm: Platform.select({
        ios: { shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8 },
        android: { elevation: 2 },
        web: { boxShadow: "0px 2px 8px rgba(0, 0, 0, 0.06)" },
    }),
    // medium lift for floating elements (dialogs)
    md: Platform.select({
        ios: { shadowColor: "#000", shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.1, shadowRadius: 20 },
        android: { elevation: 6 },
        web: { boxShadow: "0px 6px 20px rgba(0, 0, 0, 0.1)" },
    }),
};

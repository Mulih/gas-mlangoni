import { View, ActivityIndicator, StyleSheet } from "react-native";
import { StatusBar } from "expo-status-bar";
import { NavigationContainer } from "@react-navigation/native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import {
    useFonts,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
} from "@expo-google-fonts/plus-jakarta-sans";
import { AuthProvider, useAuth } from "./src/auth/AuthContext";
import { AdminTabs } from "./src/navigation/AdminTabs";
import { SignInScreen } from "./src/screens/SignInScreen";
import { colors } from "./src/theme/colors";

// Picks Sign in or the dashboard from the auth state
function Gate() {
    const { state } = useAuth();

    if (state === "loading") {
        return (
            <View style={styles.center}>
                <ActivityIndicator size="large" color={colors.primaryDark} accessibilityLabel="Loading" />
            </View>
        );
    }
    if (state === "signedOut") return <SignInScreen />;

    return (
        // documentTitle: the browser tab reads "Orders · Gas Mlangoni Admin" (web only; ignored on Android)
        <NavigationContainer documentTitle={{ formatter: (options, route) => `${options?.title ?? route?.name ?? "Admin"} · Gas Mlangoni Admin` }}>
            <StatusBar style="dark" />
            <AdminTabs />
        </NavigationContainer>
    );
}

export default function App() {
    // Register every weight under the exact names theme/typography.ts uses
    const [fontsLoaded] = useFonts({
        PlusJakartaSans_400Regular,
        PlusJakartaSans_500Medium,
        PlusJakartaSans_600SemiBold,
        PlusJakartaSans_700Bold,
        PlusJakartaSans_800ExtraBold,
    });
    if (!fontsLoaded) return null;   // draw nothing until fonts are ready, so text never flashes in the wrong font

    return (
        <SafeAreaProvider>
            <AuthProvider>
                <Gate />
            </AuthProvider>
        </SafeAreaProvider>
    );
}

const styles = StyleSheet.create({
    center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.white },
});

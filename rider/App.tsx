import { useEffect } from "react";
import { View, ActivityIndicator, StyleSheet } from "react-native";
import { StatusBar } from "expo-status-bar";
import { NavigationContainer } from "@react-navigation/native";
import { SafeAreaProvider } from "react-native-safe-area-context";   // safe areas for screens outside navigation too
import {
    useFonts,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
} from "@expo-google-fonts/plus-jakarta-sans";
import { AuthProvider, useAuth } from "./src/auth/AuthContext";
import { RiderTabs } from "./src/navigation/RiderTabs";
import { SignInScreen } from "./src/screens/SignInScreen";
import { CompleteProfileScreen } from "./src/screens/CompleteProfileScreen";
import { WaitingScreen } from "./src/screens/WaitingScreen";
import { OfflineScreen } from "./src/screens/OfflineScreen";
import { registerForPushNotifications } from "./src/notifications/registerPush";
import { colors } from "./src/theme/colors";

// Picks one screen from the auth state
function Gate() {
    const { state, rider } = useAuth();

    // Register for push only once the rider is approved (the backend refuses a token before sign-up)
    useEffect(() => {
        if (state === "approved" && rider) registerForPushNotifications(rider.id);
    }, [state, rider?.id]);   // re-run when the state or the signed-in rider changes

    if (state === "loading") {
        return (
            <View style={styles.center}>
                <ActivityIndicator size="large" color={colors.primaryDark} accessibilityLabel="Loading" />
            </View>
        );
    }
    if (state === "signedOut") return <SignInScreen />;
    if (state === "needsProfile") return <CompleteProfileScreen />;
    if (state === "waiting") return <WaitingScreen />;
    if (state === "offline") return <OfflineScreen />;

    // approved: the tabs, inside navigation
    return (
        <NavigationContainer>
            <RiderTabs />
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
            {/* dark status bar icons on the white pages */}
            <StatusBar style="dark" />
            <AuthProvider>
                <Gate />
            </AuthProvider>
        </SafeAreaProvider>
    );
}

const styles = StyleSheet.create({
    center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.white },
});
import { useEffect } from "react";                                  // runs code once when the app starts
import { StatusBar } from "expo-status-bar";                        // controls the phone's status bar colours
import { NavigationContainer } from "@react-navigation/native";     // holds the navigation state for the whole app
import {
    useFonts,                                                       // loads fonts asynchronously
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
} from "@expo-google-fonts/plus-jakarta-sans";                      // the five weights theme/typography.ts uses
import { RiderTabs } from "./src/navigation/RiderTabs";             // Home / Wallet / Profile
import { registerForPushNotifications } from "./src/notifications/registerPush"; // also installs the notification handler

export default function App() {
    // Register every weight under the exact names theme/typography.ts uses.
    const [fontsLoaded] = useFonts({
        PlusJakartaSans_400Regular,
        PlusJakartaSans_500Medium,
        PlusJakartaSans_600SemiBold,
        PlusJakartaSans_700Bold,
        PlusJakartaSans_800ExtraBold,
    });

    useEffect(() => {
        registerForPushNotifications();                             // ask for permission and send the token, once at startup
    }, []);                                                         // [] = run once

    if (!fontsLoaded) return null;                                  // draw nothing until fonts are ready, so text never flashes in the wrong font

    return (
        <NavigationContainer>
            <StatusBar style="dark" />                              {/* dark icons on the white pages */}
            <RiderTabs />                                           {/* the three tabs */}
        </NavigationContainer>
    );
}
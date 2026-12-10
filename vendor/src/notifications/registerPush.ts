import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import AsyncStorage from "@react-native-async-storage/async-storage";   // fine here: a push token isn't a secret
import { apiFetch } from "../api/client";

// How a notification behaves while the app is open (runs when this file is first imported)
Notifications.setNotificationHandler({
    handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
    }),
});

// Ask permission, get this phone's push token, and send it to the backend once per shop
export async function registerForPushNotifications(vendorId: string) {
    try {
        if (!Device.isDevice) return;                                       // emulators can't get push tokens
        const { status } = await Notifications.requestPermissionsAsync();
        if (status !== "granted") return;                                   // the vendor said no
        const { data: token } = await Notifications.getExpoPushTokenAsync();

        const cacheKey = `push_token_${vendorId}`;                           // per shop, so a new account on this phone re-sends
        if ((await AsyncStorage.getItem(cacheKey)) === token) return;       // already sent this exact token

        await apiFetch("/vendors/me/push-token", { method: "PATCH", body: { pushToken: token } }); // the token says which shop
        await AsyncStorage.setItem(cacheKey, token);                        // only cache what the server accepted
    } catch (err) {
        console.warn("Push registration failed:", err);                     // log, never crash the app
    }
}
import * as Notifications from "expo-notifications";    // push notification API
import * as Device from "expo-device";  // tells if it a real phone
import AsynStorage from "@react-native-async-storage/async-storage";    // small on-device storage
import { API_BASE_URL } from "../api/config";       // backend address
import { RIDER_ID } from "../config/rider";         // which rider owns this token

// Decides how a notification behaves if it arrives while the app is open (runs when this file is imported).
Notifications.setNotificationHandler({
    handleNotification: async () => ({
        shouldShowBanner: true,     // pop a banner at the top
        shouldShowList: true,       // keep it in the notification list
        shouldPlaySound: true,      // play the sound
        shouldSetBadge: false,      // leave the app icon badge alone
    }),
});

// Asks permission, gets this phone's push token and sends it to the backend once.
export async function registerForPushNotifications() {
    try {
        if (!Device.isDevice) return;       // emulators cannot get push tokens
        const { status } = await Notifications.requestPermissionsAsync();   // ask the rider to allow notifications
        if (status !== "granted") return;       // they said no, so stop quietly
        const { data: token } = await Notifications.getExpoPushTokenAsync();    // this phone's Expo push token
        const cached = await AsynStorage.getItem("push_token");     // the token we last sent successfully
        if (cached === token) return;       // unchanged, nothing to send

        const res = await fetch(`${API_BASE_URL}/riders/${RIDER_ID}/push-token`, {
            method: "PATCH",        // update one field on the rider
            headers: { "Content-Type": "application/json" },        // we are sending JSON
            body: JSON.stringify({ pushToken: token }),     // the body the backend expects
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`); // do not cache a token the server rejected
        await AsynStorage.setItem("push-token", token);     // remember it, only send changes
    } catch (err) {
        console.warn("Push registration failed:", err);     // log it instead of crashing the app
    }
}
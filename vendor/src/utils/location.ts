import * as Location from "expo-location";

export interface Position {
    lat: number;
    lng: number;
}

// A position plus how sure the phone is, in metres (null when it can't say)
export interface PositionFix extends Position {
    accuracyM: number | null;
}

// Why a position couldn't be taken, for the screen to explain
export class LocationError extends Error {
    constructor(public reason: "denied" | "unavailable") {
        super(reason);
    }
}

// Where the phone is now. Used to pin the shop, so the vendor should be
// standing in it: customers' orders go to the nearest shop.
export async function currentPosition(): Promise<PositionFix> {
    const { status } = await Location.requestForegroundPermissionsAsync();   // asks once; later calls return the answer
    if (status !== "granted") throw new LocationError("denied");
    try {
        // High accuracy: a shop pinned 200 m off could lose orders to a further shop
        const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        return { lat: coords.latitude, lng: coords.longitude, accuracyM: coords.accuracy ?? null };
    } catch {
        throw new LocationError("unavailable");                              // GPS off, or no fix indoors
    }
}

// The sentence to show when currentPosition fails
export function locationErrorMessage(err: unknown): string {
    if (err instanceof LocationError && err.reason === "denied") {
        return "Allow location for Gas Mlangoni Vendor in your phone's Settings, then try again.";
    }
    return "Couldn't find your location. Turn on location (GPS), stand near a door or window, and try again.";
}

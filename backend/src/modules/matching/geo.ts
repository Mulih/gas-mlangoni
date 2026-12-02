// A point on the map, in degrees
export interface Point {
    lat: number;
    lng: number;
}

const EARTH_RADIUS_KM = 6371;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

// Straight-line distance between two points along the earth's surface
// (the haversine formula). Roads are longer than this, so it's a fair
// "who is nearest" ranking, not a travel time.
export function distanceKm(a: Point, b: Point): number {
    const dLat = toRadians(b.lat - a.lat);
    const dLng = toRadians(b.lng - a.lng);
    const h =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

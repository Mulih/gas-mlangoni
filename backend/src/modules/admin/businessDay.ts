// The business runs on Nairobi time; the server runs on UTC (Railway, Docker).
// "Today" on the dashboard must mean the Nairobi day, or orders placed
// between 00:00 and 03:00 in Nairobi would count as yesterday.
export const BUSINESS_TIME_ZONE = "Africa/Nairobi";

// The instant the current day began in that time zone, e.g. for
// 2026-12-13 10:00 in Nairobi it returns 2026-12-12T21:00:00.000Z.
export function startOfBusinessDay(now: Date = new Date(), timeZone: string = BUSINESS_TIME_ZONE): Date {
    // Ask Intl for the calendar date and UTC offset in that zone, as parts
    // like { year: "2026" }, { month: "12" }, ..., { timeZoneName: "GMT+03:00" }
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        timeZoneName: "longOffset",
    }).formatToParts(now);
    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value;

    // "GMT+03:00" -> "+03:00". A zone at UTC prints plain "GMT", which is "+00:00".
    // The offset is the one in force now, not at midnight; the two only differ
    // on a daylight-saving change day, which Kenya doesn't have.
    const offset = part("timeZoneName")?.replace("GMT", "") || "+00:00";

    // Midnight of that date, written with the zone's offset, read as an exact instant
    return new Date(`${part("year")}-${part("month")}-${part("day")}T00:00:00${offset}`);
}

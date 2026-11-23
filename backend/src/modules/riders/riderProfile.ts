// Rider fields that are safe to send to the app. Leaves out googleId and pushToken.
// `as const` keeps the exact keys, so Prisma knows the shape of what comes back.
export const riderProfileSelect = {
    id: true,               // the rider's id
    name: true,             // shown on Home and Profile
    phone: true,            // shown on Profile, used for payouts later
    email: true,            // shown on Profile
    approvalStatus: true,   // decides which screen the app shows
    status: true,           // OFFLINE / AVAILABLE / ON_DELIVERY
} as const;
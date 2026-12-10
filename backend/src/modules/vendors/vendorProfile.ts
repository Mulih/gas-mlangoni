// Vendor fields that are safe to send to the vendor app. Leaves out
// googleId and pushToken. `as const` keeps the exact keys for Prisma.
export const vendorProfileSelect = {
    id: true,
    businessName: true,
    email: true,
    payoutPhone: true,        // where their payouts go
    epraPermitNumber: true,
    permitStatus: true,       // decides which screen the app shows: PENDING waits for an admin
    isOpen: true,             // the "open for orders" switch
    lat: true,
    lng: true,
} as const;

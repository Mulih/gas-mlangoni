import { disableGoogleAutoSelect } from "./googleIdentityServices";

// Browser: the session lives only in memory, so signing out is just telling
// Google not to pick the same account automatically next time.
// Same name and signature as googleAccount.native.ts, so AuthContext stays shared.
export async function signOutOfGoogle(): Promise<void> {
    disableGoogleAutoSelect();
}

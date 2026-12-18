// A signed-in admin session as the app keeps it
export interface StoredSession {
    token: string;        // the admin access token
    email: string;        // who is signed in, for the Account screen
    expiresAt: number;    // when the token stops working, in ms since 1970 (Date.now() style)
}

// What both tokenStorage.native.ts and tokenStorage.web.ts provide. Each file
// declares `const storage: TokenStorage`, so tsc fails if either drifts.
export interface TokenStorage {
    load(): Promise<StoredSession | null>;
    save(session: StoredSession): Promise<void>;
    clear(): Promise<void>;
}

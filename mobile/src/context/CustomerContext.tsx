import { createContext, useContext, useState, useEffect, type ReactNode } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api, ApiError, setAuthToken, setRefreshHandler } from "../api/client";
import { getStoredRefreshToken, storeRefreshToken, clearStoredRefreshToken } from "../auth/tokenStorage";
import { startLive, stopLive } from "../live/liveSocket";

// The customer as the backend returns it. name is null until they answer "What should we call you?".
export interface Customer {
    id: string;
    phone: string;
    name: string | null;
    email: string | null;
}

// What sign-in and refresh give back
interface Tokens { accessToken: string; refreshToken: string }

interface CustomerContextValue {
    customer: Customer | null;
    isLoading: boolean;
    requestCode: (phone: string) => Promise<number>;             // texts a code; returns seconds until a resend is allowed
    verifyCode: (phone: string, code: string) => Promise<void>;  // a correct code signs the customer in
    saveName: (name: string) => Promise<void>;
    logout: () => Promise<void>;
}

const CustomerContext = createContext<CustomerContextValue | undefined>(undefined);
// The profile (no secrets) is cached in plain storage so the app can still open with no signal.
// The refresh token is the secret, and lives in encrypted storage (auth/tokenStorage.ts).
const PROFILE_KEY = "gasmlangoni_customer";

export function CustomerProvider({ children }: { children: ReactNode }) {
  const [customer, setCustomerState] = useState<Customer | null>(null);
  // Starts true - we don't yet know if a stored cutomer exists, and
  // showing Onboarding for a split second before correcting to Main
  // would be visible flicker, not a clean experience.
  const [isLoading, setIsLoading] = useState(true);

  // Keeps memory and the cached copy in step
  async function setCustomer(next: Customer) {
    await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(next));
    setCustomerState(next);
  }

  // Forget everything on this phone. Used by logout and when the server ends the session.
  async function clearSession() {
    setAuthToken(null);
    await clearStoredRefreshToken();
    await AsyncStorage.removeItem(PROFILE_KEY);
    setCustomerState(null);
  }

  // Swap the saved refresh token for a new access + refresh pair. Returns the new access
  // token, or null when there is no session. Throws only when the network is down.
  async function refreshSession(): Promise<string | null> {
    const refreshToken = await getStoredRefreshToken();
    if (!refreshToken) return null;
    try {
      const tokens = await api.post<Tokens>("/auth/refresh", { refreshToken });
      // Save the new refresh token straight away: the old one is now dead on the server.
      await storeRefreshToken(tokens.refreshToken);
      setAuthToken(tokens.accessToken);
      return tokens.accessToken;
    } catch (err) {
      if (err instanceof ApiError) {
        // The server refused the token (expired, logged out elsewhere, or reused): sign out here too.
        await clearSession();
        return null;
      }
      throw err;   // no connection: the session may still be fine, so keep it
    }
  }

  // Runs once, on mount - restores a signed-in customer before we decide which screen to open on.
  useEffect(() => {
    setRefreshHandler(refreshSession);   // the API client calls this when an access token expires

    async function restore() {
      try {
        const accessToken = await refreshSession();
        if (!accessToken) return;                                    // nobody signed in
        await setCustomer(await api.get<Customer>("/customers/me")); // fresh profile from the server
      } catch (err) {
        if (err instanceof ApiError) return;   // the server answered and said no: stay signed out
        // No connection: open with the cached profile. Screens show their own "couldn't load"
        // states, and the first request that gets through refreshes the token.
        const cached = await AsyncStorage.getItem(PROFILE_KEY).catch(() => null);
        if (cached && (await getStoredRefreshToken())) setCustomerState(JSON.parse(cached));
      }
    }
    restore().finally(() => setIsLoading(false));
  }, []);

  // Live updates while someone is signed in; logout closes the channel
  useEffect(() => {
    if (customer) startLive();
    else stopLive();
  }, [customer]);

  async function requestCode(phone: string) {
    const res = await api.post<{ retryAfterSec: number }>("/auth/otp/request", { phone, purpose: "SIGN_IN" });
    return res.retryAfterSec;
  }

  async function verifyCode(phone: string, code: string) {
    const res = await api.post<Tokens & { customer: Customer }>("/auth/otp/verify", { phone, code });
    await storeRefreshToken(res.refreshToken);
    setAuthToken(res.accessToken);
    await setCustomer(res.customer);   // this flips the app from the sign-in screens to the main app
  }

  async function saveName(name: string) {
    await setCustomer(await api.patch<Customer>("/customers/me", { name }));
  }

  async function logout() {
    const refreshToken = await getStoredRefreshToken();
    // Tell the server to end the session, so the token can't be used again.
    // Best effort: with no signal we still log out on this phone.
    if (refreshToken) await api.post("/auth/logout", { refreshToken }).catch(() => undefined);
    await clearSession();
  }

  return (
    <CustomerContext.Provider value={{ customer, isLoading, requestCode, verifyCode, saveName, logout }}>
      {children}
    </CustomerContext.Provider>
  );
}

// A small wrapper hook rather than expecting CustomerContext directly -
// this throws a clear error if some screen forgets it needs to be
// rendered inside <CustomerProvider>, instead of silently returning
// undefined and failing confusingly two lines later.
export function useCustomer() {
    const context = useContext(CustomerContext);
    if (!context) throw new Error("useCustomer must be used within a CustomerProvider");
    return context;
}

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api, ApiError } from "../api/client";
import { useCustomer } from "./CustomerContext";

// A saved delivery address, as GET /customers/me returns it
export interface Address { id: string; estateName: string }

// What the address search gives back, ready to save
export interface NewAddress { estateName: string; gpsLat: number; gpsLng: number }

interface AddressContextValue {
    addresses: Address[];
    selected: Address | null;       // where orders go and prices are checked; null = no saved address yet
    loading: boolean;               // true until the first load finishes
    error: string | null;
    select: (id: string) => void;
    add: (place: NewAddress) => Promise<Address>;   // saves it and makes it the selected one
}

// Remembers the chosen address across app restarts. Only an id: the address itself comes from the server.
const SELECTED_KEY = "gasmlangoni_address";

const AddressContext = createContext<AddressContextValue | undefined>(undefined);

// One "Delivering to" for the whole app: Home's header, Place Order and the
// address picker all read and change the same selection.
export function AddressProvider({ children }: { children: ReactNode }) {
    const { customer, isLoading: customerLoading } = useCustomer();
    const [addresses, setAddresses] = useState<Address[]>([]);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    // Load whenever a different customer signs in; forget everything when they sign out
    useEffect(() => {
        // While the app is still reading the stored session, "no customer" doesn't mean signed out yet
        if (customerLoading) return;
        if (!customer) {
            setAddresses([]);
            setSelectedId(null);
            AsyncStorage.removeItem(SELECTED_KEY).catch(() => {});
            return;
        }
        let active = true;   // false if the customer changes before the answer arrives
        setLoading(true);
        Promise.all([
            api.get<{ addresses: Address[] }>("/customers/me"),
            AsyncStorage.getItem(SELECTED_KEY).catch(() => null),
        ])
            .then(([me, storedId]) => {
                if (!active) return;
                setAddresses(me.addresses);
                // The remembered one if it still exists, otherwise the first saved address
                const stillThere = me.addresses.some((a) => a.id === storedId);
                setSelectedId(stillThere ? storedId : me.addresses[0]?.id ?? null);
                setError(null);
            })
            .catch((err) => {
                if (active) setError(err instanceof ApiError ? err.message : "Couldn't load your addresses.");
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => { active = false; };
    }, [customer?.id, customerLoading]);

    const select = useCallback((id: string) => {
        setSelectedId(id);
        AsyncStorage.setItem(SELECTED_KEY, id).catch(() => {});   // losing this only means the first address next time
    }, []);

    const add = useCallback(async (place: NewAddress) => {
        const address = await api.post<Address>("/customers/me/addresses", place);
        setAddresses((current) => [...current, address]);
        select(address.id);
        return address;
    }, [select]);

    const selected = addresses.find((a) => a.id === selectedId) ?? null;

    return (
        <AddressContext.Provider value={{ addresses, selected, loading, error, select, add }}>
            {children}
        </AddressContext.Provider>
    );
}

export function useAddresses() {
    const value = useContext(AddressContext);
    if (!value) throw new Error("useAddresses must be used inside AddressProvider");
    return value;
}

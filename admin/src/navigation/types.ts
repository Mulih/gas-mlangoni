import type { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import type { OrderFilter } from "../utils/orderStatus";

// The tabs and what each can be opened with. undefined = no parameters.
// The Overview's "Needs you" tiles use the parameters to open the right view.
export type AdminTabParamList = {
    Overview: undefined;
    Orders: { filter?: OrderFilter } | undefined;                    // e.g. { filter: "needsAction" } from "Stuck orders"
    Approvals: { section?: "vendors" | "riders" } | undefined;      // scrolls the right list into view
    Payouts: undefined;
    Prices: undefined;
    Account: undefined;
};

// Props for each tab screen, typed so navigate("Typo") fails to compile
export type TabScreenProps<T extends keyof AdminTabParamList> = BottomTabScreenProps<AdminTabParamList, T>;

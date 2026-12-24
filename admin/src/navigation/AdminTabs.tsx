import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { Ionicons } from "@expo/vector-icons";
import type { AdminTabParamList } from "./types";
import { useIsWide } from "../hooks/useIsWide";
import { OverviewScreen } from "../screens/OverviewScreen";
import { OrdersScreen } from "../screens/OrdersScreen";
import { ApprovalsScreen } from "../screens/ApprovalsScreen";
import { PayoutsScreen } from "../screens/PayoutsScreen";
import { PricesScreen } from "../screens/PricesScreen";
import { AccountScreen } from "../screens/AccountScreen";
import { colors } from "../theme/colors";
import { fonts } from "../theme/typography";

const Tab = createBottomTabNavigator<AdminTabParamList>();

type IconName = keyof typeof Ionicons.glyphMap;

// Filled icon when the tab is selected, outline when it is not (as in the vendor app)
const TAB_ICONS: Record<keyof AdminTabParamList, { active: IconName; inactive: IconName }> = {
    Overview: { active: "speedometer", inactive: "speedometer-outline" },
    Orders: { active: "receipt", inactive: "receipt-outline" },
    Approvals: { active: "shield-checkmark", inactive: "shield-checkmark-outline" },
    Payouts: { active: "wallet", inactive: "wallet-outline" },
    Prices: { active: "pricetag", inactive: "pricetag-outline" },
    Account: { active: "person", inactive: "person-outline" },
};

// One navigator for every screen size. Under 1024 px the tabs sit at the
// bottom like the other apps; at 1024 px and wider the same tabs become a
// left sidebar (React Navigation's tabBarPosition "left"), so a laptop gets
// a dashboard layout without a second navigation setup to keep in step.
export function AdminTabs() {
    const wide = useIsWide();
    return (
        <Tab.Navigator
            screenOptions={({ route }) => ({
                headerShown: false,                              // each screen draws the brand header itself
                tabBarPosition: wide ? "left" : "bottom",
                tabBarVariant: wide ? "material" : "uikit",      // material = a proper sidebar with labels beside icons
                tabBarLabelPosition: wide ? "beside-icon" : "below-icon",
                tabBarActiveTintColor: colors.primaryDark,       // darker red passes contrast on white
                tabBarInactiveTintColor: colors.textSecondary,
                tabBarActiveBackgroundColor: wide ? colors.primaryTint : undefined,
                tabBarLabelStyle: { fontFamily: fonts.semiBold, fontSize: wide ? 15 : 12 },
                tabBarStyle: wide
                    ? { backgroundColor: colors.white, borderRightColor: colors.borderLight, minWidth: 220 }
                    : { backgroundColor: colors.white, borderTopColor: colors.borderLight },
                tabBarIcon: ({ focused, color, size }) => (
                    <Ionicons
                        name={focused ? TAB_ICONS[route.name].active : TAB_ICONS[route.name].inactive}
                        size={size}
                        color={color}
                    />
                ),
            })}
        >
            <Tab.Screen name="Overview" component={OverviewScreen} />
            <Tab.Screen name="Orders" component={OrdersScreen} />
            <Tab.Screen name="Approvals" component={ApprovalsScreen} />
            <Tab.Screen name="Payouts" component={PayoutsScreen} />
            <Tab.Screen name="Prices" component={PricesScreen} />
            <Tab.Screen name="Account" component={AccountScreen} />
        </Tab.Navigator>
    );
}

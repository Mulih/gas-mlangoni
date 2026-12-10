import { createBottomTabNavigator } from "@react-navigation/bottom-tabs"; // the bottom tab bar
import { Ionicons } from "@expo/vector-icons";                            // icon set
import type { VendorTabParamList } from "./types";                        // tab names, for typo safety
import { HomeScreen } from "../screens/HomeScreen";
import { OrdersScreen } from "../screens/OrdersScreen";
import { StockScreen } from "../screens/StockScreen";
import { ProfileScreen } from "../screens/ProfileScreen";
import { colors } from "../theme/colors";
import { fonts } from "../theme/typography";

const Tab = createBottomTabNavigator<VendorTabParamList>();               // typed, so navigate("Typo") fails to compile

type IconName = keyof typeof Ionicons.glyphMap;                           // only real icon names are allowed

// Filled icon when the tab is selected, outline when it is not.
const TAB_ICONS: Record<keyof VendorTabParamList, { active: IconName; inactive: IconName }> = {
    Home: { active: "storefront", inactive: "storefront-outline" },
    Orders: { active: "receipt", inactive: "receipt-outline" },
    Stock: { active: "cube", inactive: "cube-outline" },
    Profile: { active: "person", inactive: "person-outline" },
};

export function VendorTabs() {
    return (
        <Tab.Navigator
            screenOptions={({ route }) => ({
                headerShown: false,                                       // each screen draws its own header
                tabBarActiveTintColor: colors.primaryDark,                // darker red passes contrast on white
                tabBarInactiveTintColor: colors.textSecondary,
                tabBarLabelStyle: { fontFamily: fonts.semiBold, fontSize: 12 },
                tabBarStyle: { backgroundColor: colors.white, borderTopColor: colors.borderLight },
                tabBarIcon: ({ focused, color, size }) => (
                    <Ionicons name={focused ? TAB_ICONS[route.name].active : TAB_ICONS[route.name].inactive} size={size} color={color} />
                ),
            })}
        >
            <Tab.Screen name="Home" component={HomeScreen} />
            <Tab.Screen name="Orders" component={OrdersScreen} />
            <Tab.Screen name="Stock" component={StockScreen} />
            <Tab.Screen name="Profile" component={ProfileScreen} />
        </Tab.Navigator>
    );
}

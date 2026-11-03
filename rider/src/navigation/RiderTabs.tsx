import { createBottomTabNavigator } from "@react-navigation/bottom-tabs"; // the bottom tab bar
import { Ionicons } from "@expo/vector-icons";                            // icon set
import type { RiderTabParamList } from "./types";                         // tab names, for typo safety
import { HomeScreen } from "../screens/HomeScreen";
import { WalletScreen } from "../screens/WalletScreen";
import { ProfileScreen } from "../screens/ProfileScreen";
import { colors } from "../theme/colors";
import { fonts } from "../theme/typography";

const Tab = createBottomTabNavigator<RiderTabParamList>();                // typed, so navigate("Typo") fails to compile

type IconName = keyof typeof Ionicons.glyphMap;                           // only real icon names are allowed

// Filled icon when the tab is selected, outline when it is not.
const TAB_ICONS: Record<keyof RiderTabParamList, { active: IconName; inactive: IconName }> = {
    Home: { active: "home", inactive: "home-outline" },
    Wallet: { active: "wallet", inactive: "wallet-outline" },
    Profile: { active: "person", inactive: "person-outline" },
};

export function RiderTabs() {
    return (
        <Tab.Navigator
            screenOptions={({ route }) => ({
                headerShown: false,                                       // each screen draws its own header
                tabBarActiveTintColor: colors.primaryDark,                // darker red passes contrast on white
                tabBarInactiveTintColor: colors.textSecondary,            // #666666 passes; the muted grey would not
                tabBarLabelStyle: { fontFamily: fonts.semiBold, fontSize: 12 }, // tab label font
                tabBarStyle: { backgroundColor: colors.white, borderTopColor: colors.borderLight }, // white bar, pale top line
                tabBarIcon: ({ focused, color, size }) => (               // pick filled or outline icon per tab
                    <Ionicons name={focused ? TAB_ICONS[route.name].active : TAB_ICONS[route.name].inactive} size={size} color={color} />
                ),
            })}
        >
            <Tab.Screen name="Home" component={HomeScreen} />
            <Tab.Screen name="Wallet" component={WalletScreen} />
            <Tab.Screen name="Profile" component={ProfileScreen} />
        </Tab.Navigator>
    );
}
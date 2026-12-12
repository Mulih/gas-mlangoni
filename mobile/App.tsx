// NavigationContainer holds the navigation state for the whole app.
import { NavigationContainer } from "@react-navigation/native";
// Builds a stack of screens that slide over one another.
import { createNativeStackNavigator } from "@react-navigation/native-stack";
// The logged-in customer, shared with every screen through context.
import { CustomerProvider, useCustomer } from "./src/context/CustomerContext";
// The selected delivery address, shared by Home, Place Order and the address picker.
import { AddressProvider } from "./src/context/AddressContext";
import { OnboardingScreen } from "./src/screens/OnboardingScreen";
import { SignInScreen } from "./src/screens/SignInScreen";
import { AddPhoneScreen } from "./src/screens/AddPhoneScreen";
import { VerifyCodeScreen } from "./src/screens/VerifyCodeScreen";
import { NameScreen } from "./src/screens/NameScreen";
import { OrderScreen } from "./src/screens/OrderScreen";
import { PaymentScreen } from "./src/screens/PaymentScreen";
import { TrackingScreen } from "./src/screens/TrackingScreen";
import { WeightAuditScreen } from "./src/screens/WeightAuditScreen";   // new
import { ChooseAddressScreen } from "./src/screens/ChooseAddressScreen";
// The bottom-tab navigator (Home, Orders, Wallet, Profile).
import { MainTabs } from "./src/navigation/MainTabs";
// The "menu" of root-stack screens and the params each takes.
import type { RootStackParamList } from "./src/navigation/types";
// Loads the Plus Jakarta Sans weights the theme uses.
import { useFonts, PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold } from "@expo-google-fonts/plus-jakarta-sans";

// The stack is typed with our param list, so navigate("Typo") is a compile error.
const Stack = createNativeStackNavigator<RootStackParamList>();

function Navigation() {
  // customer = who is logged in (null when nobody is); isLoading = still reading storage.
  const { customer, isLoading } = useCustomer();
  // Show nothing while storage is read, so a logged-in user doesn't flash the onboarding screen.
  if (isLoading) return null;

  return (
    <NavigationContainer>
      {/* Screens have no header by default; the ones that want one switch it on below. */}
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {!customer ? (
          // Logged out: onboarding, then phone number (or Google, then phone number), then the SMS code.
          <>
            <Stack.Screen name="Onboarding" component={OnboardingScreen} />
            <Stack.Screen name="SignIn" component={SignInScreen} />
            <Stack.Screen name="AddPhone" component={AddPhoneScreen} />
            <Stack.Screen name="VerifyCode" component={VerifyCodeScreen} />
          </>
        ) : !customer.name ? (
          // Signed in for the first time: we know the phone but not the name yet.
          <Stack.Screen name="Name" component={NameScreen} />
        ) : (
          // Logged in: the main app. Only these screens exist for a logged-in customer.
          <>
            <Stack.Screen name="Main" component={MainTabs} />
            <Stack.Screen name="Order" component={OrderScreen} options={{ headerShown: true, title: "Place Order" }} />
            <Stack.Screen name="Payment" component={PaymentScreen} options={{ headerShown: true, title: "Payment" }} />
            <Stack.Screen name="Tracking" component={TrackingScreen} options={{ headerShown: true, title: "Track Order" }} />
            {/* New: opened from the Home quick action. */}
            <Stack.Screen name="WeightAudit" component={WeightAuditScreen} options={{ headerShown: true, title: "Weight audit" }} />
            {/* Opened from "Delivering to" on Home; slides up because it's a quick choice, not a step forward */}
            <Stack.Screen name="ChooseAddress" component={ChooseAddressScreen} options={{ headerShown: true, title: "Delivery address", presentation: "modal" }} />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  // Register every font weight under the exact names that theme/typography.ts uses.
  // PlusJakartaSans_600SemiBold was missing here before, so semiBold text silently fell back to the system font.
  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  // Render nothing until fonts are ready, so text doesn't flash in the wrong font.
  if (!fontsLoaded) return null;

  return (
    // The provider wraps everything, so any screen can call useCustomer().
    <CustomerProvider>
      {/* Inside CustomerProvider: it loads the signed-in customer's addresses */}
      <AddressProvider>
        <Navigation />
      </AddressProvider>
    </CustomerProvider>
  );
}
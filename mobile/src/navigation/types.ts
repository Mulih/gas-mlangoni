import type { GoogleSignup } from "../context/CustomerContext";

// The types menu of every screen in the root stack , and what data (if
// any) each expects when navigated to. `undefined` means "takes no
// parameters."
export type RootStackParamList = {
    Onboarding: undefined;
    SignIn: undefined;
    // phone in +254 form; seconds until "Resend" is allowed; google when the customer came through Google
    VerifyCode: { phone: string; retryAfterSec: number; google?: GoogleSignup };
    AddPhone: { google: GoogleSignup };                      // a new Google customer adds their number
    Name: undefined;
    Main: undefined;
    Order: { brand: string; size: string } | undefined;      // Home's "Refill now" picks the usual cylinder
    ChooseAddress: undefined;
    Payment: { orderId: string; totalAmount: string };
    Tracking: { orderId: string };
    WeightAudit: undefined;
};

export type MainTabParamList = {
    Home: undefined;
    Orders: undefined;
    Wallet: undefined;
    Profile: undefined;
};
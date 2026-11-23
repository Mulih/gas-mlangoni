// The types menu of every screen in the root stack , and what data (if
// any) each expects when navigated to. `undefined` means "takes no
// parameters."
export type RootStackParamList = {
    Onboarding: undefined;
    SignIn: undefined;
    VerifyCode: { phone: string; retryAfterSec: number };   // phone in +254 form; seconds until "Resend" is allowed
    Name: undefined;
    Main: undefined;
    Order: undefined;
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
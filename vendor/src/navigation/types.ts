// The tabs and the data each one takes when opened. undefined means "no parameters".
export type VendorTabParamList = {
    Home: undefined;      // open/closed switch and new order offers
    Orders: undefined;    // accepted orders: wait for the rider, hand over
    Stock: undefined;     // how many cylinders of each brand + size
    Profile: undefined;   // shop details and settings
};

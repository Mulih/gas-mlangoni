// one offer, shown as the voucher on Home.
// the type is a contract for the backend. GET /offers should return Offer[].
export interface Offer {
    id: string;     // unique id
    amount: string;     // the big figure on the voucher, e.g. "20%"
    title: string;      // what the amount is, e.g. "off your first order"
    description: string;    // one line on how it works
    firstOrderOnly: boolean;    // true: hidden once the customer has ordered
}

// Sample data used until the backend has an offers endpoint.
// TBD: the backend doesn't take the discount off yet; Payment still shows the full price.
const MOCK_OFFERS: Offer[] = [
    {
        id: "first-order-20",
        amount: "20%",
        title: "off your first order",
        description: "Karibu! Taken off at checkout.",
        firstOrderOnly: true,
    },
];

// Screens call this function. When the backend is wired, only this body changes to:
//    returns api.get<Offer[]>("/offers");
export async function getOffers(): Promise<Offer[]> {
    return MOCK_OFFERS;     // async on purpose, so it has the same shape as sthe real API call and callers never change
}

import { it, expect, vi, beforeEach, afterEach } from "vitest";

// Stands in for the global fetch, so no request leaves the machine
const fetchMock = vi.fn();

// A minimal stand-in for fetch's Response
const reply = (body: unknown) => ({
    ok: true,
    json: async () => body,
    text: async () => JSON.stringify(body),
});

// Daraja is called twice: the OAuth token first, then the real call
function darajaAnswers(body: unknown) {
    fetchMock
        .mockResolvedValueOnce(reply({ access_token: "tok", expires_in: "3599" }))
        .mockResolvedValueOnce(reply(body));
}

// The URL of the nth fetch call
const urlOf = (n: number) => fetchMock.mock.calls[n][0] as string;

const pushRequest = { phone: "254712345678", amount: 1200, orderId: "o-1", accountReference: "o-1" };
const pushAccepted = { ResponseCode: "0", MerchantRequestID: "m-1", CheckoutRequestID: "ws_CO_1" };

const DARAJA_VARS = {
    DARAJA_CONSUMER_KEY: "key",
    DARAJA_CONSUMER_SECRET: "secret",
    DARAJA_SHORTCODE: "174379",
    DARAJA_PASSKEY: "passkey",
    DARAJA_CALLBACK_URL: "https://api.example.com/payments/callback",
};

// A fresh copy of the module per test, so its cached token never leaks between tests
async function loadClient() {
    vi.resetModules();
    return import("../src/modules/payments/darajaClient");
}

beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    Object.assign(process.env, DARAJA_VARS);
});

afterEach(() => {
    vi.unstubAllGlobals();
    for (const name of Object.keys(DARAJA_VARS)) delete process.env[name];
    delete process.env.DARAJA_ENV;
    process.env.NODE_ENV = "test";
});

it("uses the sandbox when DARAJA_ENV is not set", async () => {
    const { initiateStkPush } = await loadClient();
    darajaAnswers(pushAccepted);

    await initiateStkPush(pushRequest);

    expect(urlOf(0)).toMatch(/^https:\/\/sandbox\.safaricom\.co\.ke\/oauth\//);
    expect(urlOf(1)).toBe("https://sandbox.safaricom.co.ke/mpesa/stkpush/v1/processrequest");
});

it("uses the live API when DARAJA_ENV=production", async () => {
    process.env.DARAJA_ENV = "production";
    const { initiateStkPush } = await loadClient();
    darajaAnswers(pushAccepted);

    await initiateStkPush(pushRequest);

    expect(urlOf(0)).toMatch(/^https:\/\/api\.safaricom\.co\.ke\/oauth\//);
    expect(urlOf(1)).toBe("https://api.safaricom.co.ke/mpesa/stkpush/v1/processrequest");
});

it("refuses an unknown DARAJA_ENV before calling Daraja", async () => {
    process.env.DARAJA_ENV = "live";
    const { initiateStkPush } = await loadClient();

    await expect(initiateStkPush(pushRequest)).rejects.toThrow(/DARAJA_ENV/);
    expect(fetchMock).not.toHaveBeenCalled();
});

it("refuses the sandbox on a production server", async () => {
    process.env.NODE_ENV = "production";
    const { initiateStkPush } = await loadClient();

    await expect(initiateStkPush(pushRequest)).rejects.toThrow(/DARAJA_ENV must be production/);
    expect(fetchMock).not.toHaveBeenCalled();
});

it("sends CheckoutRequestID, the field name Daraja expects, in the status query", async () => {
    const { queryTransactionStatus } = await loadClient();
    darajaAnswers({ ResultCode: "0", ResultDesc: "The service request is processed successfully." });

    const result = await queryTransactionStatus("ws_CO_1");

    const sent = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(sent.CheckoutRequestID).toBe("ws_CO_1");
    expect(sent).not.toHaveProperty("checkoutRequestId");
    // Daraja's string "0" comes back as the number 0
    expect(result.resultCode).toBe(0);
});

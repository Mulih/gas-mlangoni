import { it, expect, vi, afterEach } from "vitest";
import {
    africasTalkingSender,
    consoleSender,
    smsSenderFromEnv,
    SmsFailedError,
} from "../src/modules/auth/sms";

afterEach(() => vi.unstubAllGlobals());   // put the real fetch back after each test

// Replaces global fetch with one that answers with this status and JSON body
function fakeFetch(status: number, json: unknown) {
    const fn = vi.fn(async () => new Response(JSON.stringify(json), { status }));
    vi.stubGlobal("fetch", fn);
    return fn;
}

const sent = { SMSMessageData: { Recipients: [{ statusCode: 101, status: "Success" }] } };

it("posts the message to the sandbox host with the api key", async () => {
    const fetchMock = fakeFetch(201, sent);
    await africasTalkingSender({ username: "sandbox", apiKey: "k" }).send("+254712345678", "hi");

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.sandbox.africastalking.com/version1/messaging");
    expect((init.headers as Record<string, string>).apiKey).toBe("k");
    expect(String(init.body)).toBe("username=sandbox&to=%2B254712345678&message=hi");
});

it("uses the live host and sender id for a real account", async () => {
    const fetchMock = fakeFetch(201, sent);
    await africasTalkingSender({ username: "gasmlangoni", apiKey: "k", senderId: "GASMLANGONI" })
        .send("+254712345678", "hi");

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.africastalking.com/version1/messaging");
    expect(String(init.body)).toContain("from=GASMLANGONI");
});

it("fails when AT answers 200 but did not send to the recipient", async () => {
    fakeFetch(201, { SMSMessageData: { Recipients: [{ statusCode: 405, status: "InsufficientBalance" }] } });
    await expect(africasTalkingSender({ username: "u", apiKey: "k" }).send("+254712345678", "hi"))
        .rejects.toBeInstanceOf(SmsFailedError);
});

it("fails on an HTTP error", async () => {
    fakeFetch(401, {});
    await expect(africasTalkingSender({ username: "u", apiKey: "k" }).send("+254712345678", "hi"))
        .rejects.toBeInstanceOf(SmsFailedError);
});

it("fails when AT can't be reached", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    await expect(africasTalkingSender({ username: "u", apiKey: "k" }).send("+254712345678", "hi"))
        .rejects.toBeInstanceOf(SmsFailedError);
});

it("defaults to the console sender outside production", () => {
    expect(smsSenderFromEnv({})).toBe(consoleSender);
});

it("refuses the console sender in production", () => {
    expect(() => smsSenderFromEnv({ NODE_ENV: "production" })).toThrow(/not allowed in production/);
});

it("requires credentials for Africa's Talking", () => {
    expect(() => smsSenderFromEnv({ SMS_PROVIDER: "africastalking" })).toThrow(/AT_USERNAME/);
});

it("rejects an unknown provider", () => {
    expect(() => smsSenderFromEnv({ SMS_PROVIDER: "twilio" })).toThrow(/Unknown SMS_PROVIDER/);
});

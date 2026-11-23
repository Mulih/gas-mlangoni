// Anything that can send a text message. The OTP service only knows this interface,
// so tests and local dev can swap in a fake without touching any OTP code.
export interface SmsSender {
    send(to: string, message: string): Promise<void>;
}

// Thrown when the provider refuses or can't be reached; the route turns it into 502 sms_failed
export class SmsFailedError extends Error {}

// Dev-only sender: prints the message in the backend terminal instead of sending it.
// This is how you read the code during local testing and demos.
export const consoleSender: SmsSender = {
    async send(to, message) {
        console.log(`[sms] to ${to}: ${message}`);
    },
};

// Africa's Talking statuses that mean "accepted for delivery": 100 processed, 101 sent, 102 queued
const AT_ACCEPTED = new Set([100, 101, 102]);

interface AfricasTalkingConfig {
    username: string;   // "sandbox" while testing with the AT simulator
    apiKey: string;
    senderId?: string;  // registered alphanumeric sender id; AT's default is used when missing
}

// Real sender using Africa's Talking's REST API with plain fetch (no SDK dependency).
// Docs: https://developers.africastalking.com/docs/sms/sending/bulk_%28legacy%29
export function africasTalkingSender(config: AfricasTalkingConfig): SmsSender {
    const host = config.username === "sandbox"
        ? "https://api.sandbox.africastalking.com"
        : "https://api.africastalking.com";

    return {
        async send(to, message) {
            const body = new URLSearchParams({ username: config.username, to, message });
            if (config.senderId) body.set("from", config.senderId);

            let res: Response;
            try {
                res = await fetch(`${host}/version1/messaging`, {
                    method: "POST",
                    headers: {
                        apiKey: config.apiKey,
                        Accept: "application/json",
                        "Content-Type": "application/x-www-form-urlencoded",
                    },
                    body,
                    signal: AbortSignal.timeout(10_000),   // never leave the user's request hanging on AT
                });
            } catch (err) {
                throw new SmsFailedError(`Africa's Talking unreachable: ${String(err)}`);
            }
            if (!res.ok) throw new SmsFailedError(`Africa's Talking HTTP ${res.status}`);

            // A 200 can still mean "not sent" (e.g. invalid number, no balance): check the recipient
            const data = (await res.json()) as {
                SMSMessageData?: { Recipients?: { statusCode: number; status: string }[] };
            };
            const recipient = data.SMSMessageData?.Recipients?.[0];
            if (!recipient || !AT_ACCEPTED.has(recipient.statusCode)) {
                throw new SmsFailedError(`Africa's Talking refused: ${recipient?.status ?? "no recipient"}`);
            }
        },
    };
}

// Picks the sender from SMS_PROVIDER. Read when called (not at import) so tests can set env first.
// The console sender is refused in production: a real user would never get their code.
export function smsSenderFromEnv(env: NodeJS.ProcessEnv = process.env): SmsSender {
    const provider = env.SMS_PROVIDER ?? "console";

    if (provider === "console") {
        if (env.NODE_ENV === "production") {
            throw new Error("SMS_PROVIDER=console is not allowed in production");
        }
        return consoleSender;
    }
    if (provider === "africastalking") {
        if (!env.AT_USERNAME || !env.AT_API_KEY) {
            throw new Error("AT_USERNAME and AT_API_KEY must be set for SMS_PROVIDER=africastalking");
        }
        return africasTalkingSender({
            username: env.AT_USERNAME,
            apiKey: env.AT_API_KEY,
            senderId: env.AT_SENDER_ID,
        });
    }
    throw new Error(`Unknown SMS_PROVIDER: ${provider}`);
}

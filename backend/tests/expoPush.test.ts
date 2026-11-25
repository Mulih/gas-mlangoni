import { it, expect, vi, afterEach } from "vitest";
import { sendPushNotification } from "../src/modules/notifications/expoPush";

afterEach(() => vi.unstubAllGlobals());

it("sends to Expo over HTTPS", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);

    await sendPushNotification("ExponentPushToken[x]", "New job", "Pick up in Kilimani");

    expect(fetchMock).toHaveBeenCalledWith(
        "https://exp.host/--api/v2/push/send",
        expect.objectContaining({ method: "POST" }),
    );
});

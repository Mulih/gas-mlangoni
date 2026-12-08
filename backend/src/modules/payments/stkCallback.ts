import * as Sentry from "@sentry/node";
import { prisma } from "../../lib/prisma";
import { darajaCallbackSchema } from "./paymentsSchemas";
import { assertValidTransition } from "../orders/orderStateMachine";
import { dispatchOrder } from "../orders/dispatch";
import { reserveCylinder } from "../matching/matching";
import { notifyOrder, notifyPaymentFailed } from "../realtime/realtime";

// What happens when M-Pesa reports a payment result.
// Called by the real Daraja callback route and by fake payment mode,
// so both go through exactly the same steps.
// Throws on database errors; the caller decides how to report them.
export async function processStkCallback(body: unknown): Promise<void> {
    const parsed = darajaCallbackSchema.safeParse(body);
    if (!parsed.success) {
        Sentry.captureMessage("Unrecognized Daraja callback shape", "error");
        return;
    }

    const { CheckoutRequestID, ResultCode, ResultDesc, CallbackMetadata } =
        parsed.data.Body.stkCallback;

    const payment = await prisma.payment.findUnique({
        where: { checkoutRequestId: CheckoutRequestID },
        include: { order: true },
    });

    if (!payment) {
        console.error("Callback for unknown CheckoutRequestID:", CheckoutRequestID);
        return;
    }

    // Idempotency: a payment that isn't PENDING has already been handled,
    // so a repeated callback changes nothing.
    if (payment.status !== "PENDING") return;

    if (ResultCode === 0) {
        // Find the receipt by Name: the array's order isn't guaranteed
        const receiptItem = CallbackMetadata?.Item.find(
            (i) => i.Name === "MpesaReceiptNumber",
        );
        const mpesaReceiptNumber = receiptItem ? String(receiptItem.Value) : null;

        await prisma.payment.update({
            where: { id: payment.id },
            data: { status: "COMPLETED", mpesaReceiptNumber },
        });

        // PLACED -> ESCROW_HELD only once payment is confirmed
        assertValidTransition(payment.order.status, "ESCROW_HELD");
        await prisma.order.update({
            where: { id: payment.orderId },
            data: { status: "ESCROW_HELD" },
        });
        notifyOrder(payment.orderId);   // the payment screen shows "confirmed"

        // The money is in: take the cylinder out of the vendor's stock
        // now. If someone else's paid order took the last one first, no
        // rider is sent; the order waits for an admin (another vendor,
        // or a refund), the same as when no rider is free.
        if (!(await reserveCylinder(payment.order))) {
            Sentry.captureMessage(`Order ${payment.orderId} paid but the vendor's stock ran out`, "warning");
            assertValidTransition("ESCROW_HELD", "DISPATCHING");
            await prisma.order.update({ where: { id: payment.orderId }, data: { status: "DISPATCHING" } });
            assertValidTransition("DISPATCHING", "DISPATCH_TIMEOUT");
            await prisma.order.update({ where: { id: payment.orderId }, data: { status: "DISPATCH_TIMEOUT" } });
            notifyOrder(payment.orderId);
            return;
        }

        await dispatchOrder(payment.orderId);
        return;
    }

    // 1032 is Daraja's "user cancelled"; anything else is a general failure
    console.log("Payment not completed. ResultCode:", ResultCode, "ResultDesc:", ResultDesc);
    const status = ResultCode === 1032 ? "CANCELLED" : "FAILED";
    await prisma.payment.update({ where: { id: payment.id }, data: { status } });
    // The order stays PLACED, so only this message tells the payment
    // screen to stop waiting and offer "Try again"
    notifyPaymentFailed(payment.order.customerId, payment.orderId);
}
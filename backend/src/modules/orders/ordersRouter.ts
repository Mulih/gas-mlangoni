import { Router, type Request } from "express";
import { prisma } from "../../lib/prisma";
import { validate, parseQuery } from "../../middleware/validate";
import { requireRole, requireAdmin } from "../../middleware/roleAuth";
import { assertValidTransition, InvalidOrderTransitionError } from "./orderStateMachine";
// import { initiateStkPush } from "../payments/darajaClient";
import { startStkPush } from "../payments/paymentProvider";
import { createOrderSchema, updateOrderStatusSchema, initiatePaymentSchema, confirmDeliverySchema, assignRiderSchema, assignVendorSchema, listOrdersQuery } from "./ordersSchemas";
import { resolveOrderPricing, OrderPricingError, DELIVERY_FEE, NEW_CYLINDER_SURCHARGE } from "./orderPricing";
import { newDeliveryCode } from "./deliveryCode";
import { nearestVendorWithStock, reserveCylinder } from "../matching/matching";
import { dispatchOrder, offerNextRider } from "./dispatch";
import { notifyOrder } from "../realtime/realtime";


export const ordersRouter = Router();

// Customer routes take the customer id from the checked token (req.auth.sub), never from the URL.
const requireCustomer = requireRole("customer");

// The "where" for one order of the signed-in customer. Filtering on customerId in the same
// query means someone else's order looks exactly like a missing one (404), so order ids can't be probed.
const ownOrder = (req: Request<{ orderId: string }>) => ({ id: req.params.orderId, customerId: req.auth!.sub });

// The only rider fields a customer needs to see; the rest (email, Google id, approval status) stay private
const riderSelect = { name: true, phone: true, photoUrl: true } as const;

// POST /customers/me/orders - the signed-in customer places an order
ordersRouter.post(
    "/customers/me/orders",
    requireCustomer,
    validate(createOrderSchema),
    async (req, res) => {
        const customerId = req.auth!.sub;
        const { addressId, brand, size, deliveryMode, orderType } = req.body;

        // The ownership check the schema itself can't enforce, flagged when
        // we added addressId: confirm this address actually belongs to this
        // customer, not just that it exists somewhere in the database.
        const address = await prisma.address.findUnique({ where: { id: addressId } });
        if (!address || address.customerId != customerId) {
            return res.status(400).json({ error: "AddressId does not belong to this customer" });
        }

        // The nearest open, verified vendor that has this brand + size,
        // within MATCH_RADIUS_KM of the delivery address
        const vendor = await nearestVendorWithStock({ lat: address.gpsLat, lng: address.gpsLng }, brand, size);
        if (!vendor) {
            return res.status(400).json({ error: "not_available_here" });
        }
        const vendorId = vendor.id;

        // Pricing and stock, resolved entirely server-side
        let totalAmount;
        try {
            const pricing = await resolveOrderPricing(vendorId, brand, size);
            totalAmount = Number(pricing.totalAmount) + DELIVERY_FEE + (orderType === "NEW_CYLINDER" ? NEW_CYLINDER_SURCHARGE : 0);
        } catch (err) {
            if (err instanceof OrderPricingError) {
                return res.status(400).json({ error: err.message });
            }
            // Anythin else is unexpected - let it be handled by
            // the error handling middleware rather than swallowing it
            // here
            throw err;
        }

        const order = await prisma.order.create({
            data: {
                customerId,
                vendorId,
                addressId,
                brand,
                size,
                deliveryMode,
                orderType,
                totalAmount,
                // status isn't set here - @default(PLACED) is the only legal
                // starting state, same reasoningas every other enum default
                // in this schema.

            },

        });

        res.status(201).json(order);
    },
);

// PATCH /orders/:orderId/status - admin only. Checks that a transition is VALID per the
// state machine; because it can move an order to any legal state by hand (including
// paid ones), it must never be reachable by a customer or rider.
ordersRouter.patch<{ orderId: string }>(
    "/orders/:orderId/status",
    requireAdmin,
    validate(updateOrderStatusSchema),
    async (req, res) => {
        const { orderId } = req.params;
        const { to } = req.body;

        const order = await prisma.order.findUnique({ where: { id: orderId } });
        if (!order) {
            return res.status(404).json({ error: "order not found" });
        }

        try {
            // orderStateMachine.ts
            assertValidTransition(order.status, to);
        } catch (err) {
            if (err instanceof InvalidOrderTransitionError) {
                return res.status(400).json({ error: err.message });
            }
            throw err;
        }

        const updated = await prisma.order.update({
            where: { id: orderId },
            data: { status: to },
        });
        notifyOrder(orderId);

        res.status(200).json(updated);
    },
);

ordersRouter.post<{ orderId: string}>(
    "/orders/:orderId/pay",
    requireCustomer,
    validate(initiatePaymentSchema),
    async (req, res) => {
        // include: { customer: true } - we need the customer's phone number
        // to actually send the STK push to, which lives on a related table,
        // not on Order itself.
        const order = await prisma.order.findFirst({
            where: ownOrder(req),
            include: { customer: true },
        });

        if (!order) {
            return res.status(404).json({ error: "order not found" });
        }

        // An order can only be paid for once, from its correct starting
        // state - reusing the same state-machine thinking as
        // orderStateMachine.ts even though this specific check lives here
        // rather than in that file, since it's checking Order.status against
        // a fixed value, not a general transition.
        if (order.status !== "PLACED") {
            return res.status(400).json({ error: `Cannot initiate payment for an order in status ${order.status}` });
        }

        // Daraja expects phone numbers without the leading "+" (confirmed
        // testing by hand with the sandbox number, 254708374149) but our
        // own Customer.phone is stored with one ("+254700000001"), per the
        // strips exactly the first character.
        const phoneForDaraja = order.customer.phone.slice(1);

        const result = await startStkPush({
            phone: phoneForDaraja,
            amount: Number(order.totalAmount),
            orderId: order.id,
            accountReference: order.id,
        });

        const payment = await prisma.payment.upsert({
            where: { orderId: order.id },
            update: {
                merchantRequestId: result.merchantRequestId,
                checkoutRequestId: result.checkoutRequestId,
                status: "PENDING",
                mpesaReceiptNumber: null,
            },
            create: {
                orderId: order.id,
                merchantRequestId: result.merchantRequestId,
                checkoutRequestId: result.checkoutRequestId,
                amount: order.totalAmount,
            },
        });

        res.status(201).json(payment);
    },
);

// GET /customers/me/orders - every order the signed-in customer has
// placed, newest first. This is what the Orders tab and "My Orders"
// actually list.
ordersRouter.get("/customers/me/orders", requireCustomer, async (req, res) => {
    const orders = await prisma.order.findMany({
        where: { customerId: req.auth!.sub },
        orderBy: { createdAt: "desc" },
    });

    res.json(orders);
});

// What an admin sees of an order in the list. Leaves out deliveryCode: it is
// the customer's proof of delivery, and nobody else may ever read it.
const adminOrderSelect = {
    id: true,
    status: true,
    brand: true,
    size: true,
    orderType: true,
    deliveryMode: true,
    totalAmount: true,
    createdAt: true,
    updatedAt: true,
    customer: { select: { name: true, phone: true } },     // to phone them about a problem
    vendor: { select: { id: true, businessName: true } },
    rider: { select: { id: true, name: true, phone: true } },
    address: { select: { estateName: true } },
    payment: { select: { status: true, mpesaReceiptNumber: true } },
} as const;

// GET /orders?status=NO_VENDOR,DISPATCH_TIMEOUT&cursor=<id> - admin: every order,
// newest first, one page at a time. Answers { items, nextCursor }; send
// nextCursor back as ?cursor= for the next page. null means there are no more.
ordersRouter.get("/orders", requireAdmin, async (req, res) => {
    const query = parseQuery(listOrdersQuery, req, res);
    if (!query) return;   // 400 already sent
    const { status, cursor, limit } = query;

    const orders = await prisma.order.findMany({
        where: status ? { status: { in: status } } : {},
        // id breaks ties between orders placed in the same millisecond, so
        // pages never repeat or skip an order
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        // One extra row tells us whether another page exists, without a count query
        take: limit + 1,
        // Start after the last order of the previous page
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        select: adminOrderSelect,
    });

    const hasMore = orders.length > limit;
    const items = hasMore ? orders.slice(0, limit) : orders;
    res.json({ items, nextCursor: hasMore ? items[items.length - 1].id : null });
});

ordersRouter.get<{ orderId: string}>("/orders/:orderId", requireCustomer, async (req, res) => {
    const order = await prisma.order.findFirst({
        where: ownOrder(req),
        include: { rider: { select: riderSelect }, address: true },
    });
    if (!order) return res.status(404).json({ error: "order not found" });
    res.json(order);
});

// POST /orders/:orderId/debug-dispatch - admin only: asks riders again
// for an order nobody took (DISPATCH_TIMEOUT)
ordersRouter.post<{ orderId: string }>("/orders/:orderId/debug-dispatch", requireAdmin, async (req, res) => {
    if (!(await dispatchOrder(req.params.orderId))) {
        return res.status(400).json({ error: "not_dispatch_timeout" });
    }
    res.json({ ok: true });
});

// POST /orders/:orderId/assign - admin only: nobody accepted the offers,
// so an admin phones a rider and gives them the job by hand. The rider
// may be offline (not watching the app); one already on a job or with
// an offer on screen is refused.
ordersRouter.post<{ orderId: string }>("/orders/:orderId/assign", requireAdmin, validate(assignRiderSchema), async (req, res) => {
    const { orderId } = req.params;
    const { riderId } = req.body;

    const order = await prisma.order.findUnique({ where: { id: orderId }, select: { status: true } });
    if (!order) return res.status(404).json({ error: "order not found" });
    if (order.status !== "DISPATCH_TIMEOUT") {
        return res.status(400).json({ error: `Cannot assign a rider to an order in status ${order.status}` });
    }
    const rider = await prisma.rider.findUnique({ where: { id: riderId }, select: { approvalStatus: true } });
    if (!rider) return res.status(404).json({ error: "rider not found" });
    if (rider.approvalStatus !== "APPROVED") return res.status(400).json({ error: "rider_not_approved" });

    assertValidTransition("DISPATCH_TIMEOUT", "ASSIGNED");
    // Same claim-in-one-statement as dispatch, for the rider and the
    // order both: if either changed since we looked, nothing is written.
    // The order stays ASSIGNED: the rider collects from the vendor, and
    // the vendor's "Handed to rider" sends it on its way.
    const result = await prisma.$transaction(async (tx) => {
        const claimed = await tx.rider.updateMany({
            where: { id: riderId, status: { in: ["OFFLINE", "AVAILABLE"] } },
            data: { status: "ON_DELIVERY" },
        });
        if (claimed.count === 0) return "rider_busy" as const;
        const moved = await tx.order.updateMany({
            where: { id: orderId, status: "DISPATCH_TIMEOUT" },
            data: { status: "ASSIGNED", riderId },
        });
        if (moved.count === 0) throw new Error(`Order ${orderId} left DISPATCH_TIMEOUT during assignment`);
        return tx.order.findUnique({ where: { id: orderId } });
    });
    if (result === "rider_busy") return res.status(409).json({ error: "rider_busy" });
    // The rider's app shows the job, the customer's shows the rider
    notifyOrder(orderId);
    res.json(result);
});

// Thrown inside the assign-vendor transaction to undo it
class OrderChanged extends Error {}

// POST /orders/:orderId/assign-vendor - admin only: no shop accepted the
// offers (NO_VENDOR), so an admin phones one and gives it the order by
// hand, even a shop that declined earlier. Then riders are asked, as
// when a shop accepts in the app.
ordersRouter.post<{ orderId: string }>("/orders/:orderId/assign-vendor", requireAdmin, validate(assignVendorSchema), async (req, res) => {
    const { orderId } = req.params;
    const { vendorId } = req.body;

    const order = await prisma.order.findUnique({ where: { id: orderId }, select: { status: true, brand: true, size: true } });
    if (!order) return res.status(404).json({ error: "order not found" });
    if (order.status !== "NO_VENDOR") {
        return res.status(400).json({ error: `Cannot assign a vendor to an order in status ${order.status}` });
    }
    const vendor = await prisma.vendor.findUnique({ where: { id: vendorId }, select: { permitStatus: true, lat: true } });
    if (!vendor) return res.status(404).json({ error: "vendor not found" });
    if (vendor.permitStatus !== "VERIFIED") return res.status(400).json({ error: "vendor_not_verified" });
    // Riders are ranked by distance to the shop, so it must be on the map.
    // It needn't be open: the admin has just spoken to them.
    if (vendor.lat === null) return res.status(400).json({ error: "vendor_no_location" });

    assertValidTransition("NO_VENDOR", "DISPATCHING");
    // The cylinder and the order change together or not at all
    const result = await prisma.$transaction(async (tx) => {
        if (!(await reserveCylinder({ vendorId, brand: order.brand, size: order.size }, tx))) return "out_of_stock" as const;
        const moved = await tx.order.updateMany({
            where: { id: orderId, status: "NO_VENDOR" },
            data: { status: "DISPATCHING", vendorId },
        });
        // Refunded or assigned by another admin meanwhile: undo the reservation too
        if (moved.count === 0) throw new OrderChanged();
        return "ok" as const;
    }).catch((err: unknown) => {
        if (err instanceof OrderChanged) return "order_changed" as const;
        throw err;
    });
    if (result !== "ok") return res.status(409).json({ error: result });

    // The customer sees "Finding a rider", the shop sees the order
    notifyOrder(orderId);
    await offerNextRider(orderId);
    res.json(await prisma.order.findUnique({ where: { id: orderId } }));
});

ordersRouter.patch<{ orderId: string }>("/orders/:orderId/cancel", requireCustomer, async (req, res) => {
    const order = await prisma.order.findFirst({ where: ownOrder(req) });
    if (!order) return res.status(404).json({ error: "order not found" });

    try {
        assertValidTransition(order.status, "CANCELLED");
    } catch (err) {
        if (err instanceof InvalidOrderTransitionError) return res.status(400).json({ error: err.message });
        throw err;
    }

    const cancelled = await prisma.order.update({ where: { id: order.id }, data: { status: "CANCELLED" } });
    notifyOrder(order.id);   // the customer's other screens and phones
    res.json(cancelled);
});

// PATCH /orders/:orderId/confirm-delivery - the customer enters the
// weight shown on the rider's scale and confirms it. The order waits in
// AUDIT_IN_PROGRESS with a fresh 4-digit code, which the customer reads
// out to the rider; the rider typing it (POST /riders/me/current-order/complete)
// is what completes the delivery. There's no weight tolerance check or
// dispute path yet, so every confirmation is accepted.
ordersRouter.patch<{ orderId: string }>(
    "/orders/:orderId/confirm-delivery",
    requireCustomer,
    validate(confirmDeliverySchema),
    async (req, res) => {
        const { measuredWeight } = req.body;
        const order = await prisma.order.findFirst({ where: ownOrder(req) });
        if (!order) return res.status(404).json({ error: "order not found" });

        // Confirming again while the rider hasn't typed the code yet is
        // allowed: it replaces the weight and gives a new code, which is
        // how a customer unlocks a code the rider got wrong 5 times.
        if (order.status !== "AUDIT_IN_PROGRESS") {
            try {
                assertValidTransition(order.status, "AUDIT_IN_PROGRESS");
            } catch (err) {
                if (err instanceof InvalidOrderTransitionError) return res.status(400).json({ error: err.message });
                throw err;
            }
        }

        const updated = await prisma.$transaction(async (tx) => {
            // Only if the status is still the one we just checked: if the
            // rider completed the delivery a moment ago, this changes nothing
            // instead of pulling a DELIVERED order back
            const { count } = await tx.order.updateMany({
                where: { id: order.id, status: order.status },
                data: { status: "AUDIT_IN_PROGRESS", deliveryCode: newDeliveryCode(), deliveryCodeAttempts: 0 },
            });
            if (count === 0) return null;

            // One weight per order: a second confirmation replaces the first
            await tx.weightAuditLog.upsert({
                where: { orderId: order.id },
                create: { orderId: order.id, measuredWeight, customerConfirmed: true },
                update: { measuredWeight, recordedAt: new Date() },
            });

            return tx.order.findUnique({ where: { id: order.id }, include: { rider: { select: riderSelect } } });
        });
        if (!updated) return res.status(409).json({ error: "order_changed" });
        // The rider's app switches to "Enter code"
        notifyOrder(order.id);

        // The code is in the answer: this is the order's own customer
        res.json(updated);
    },
);

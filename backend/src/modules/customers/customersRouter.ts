import { Router } from "express";
import { prisma } from "../../lib/prisma";
import { validate } from "../../middleware/validate";
import { requireRole } from "../../middleware/roleAuth";
import { createAddressSchema, updateCustomerSchema } from "./customersSchema";

export const customersRouter = Router();

// Every route here is "me": the customer id comes from the checked token (req.auth.sub),
// never from the URL or body, so one customer can't read or change another's data.
const requireCustomer = requireRole("customer");

// Fields of a customer that are safe to send to the app
const customerSelect = { id: true, phone: true, name: true, email: true } as const;

// GET /customers/me - the signed-in customer and their saved addresses
customersRouter.get("/me", requireCustomer, async (req, res) => {
    const customer = await prisma.customer.findUnique({
        where: { id: req.auth!.sub },   // "!" is safe: requireCustomer ran first
        select: { ...customerSelect, addresses: true },
    });
    // a valid token for a customer that no longer exists: treat as signed out
    if (!customer) return res.status(401).json({ error: "Customer not found" });
    res.json(customer);
});

// PATCH /customers/me - set the name ("What should we call you?")
customersRouter.patch("/me", requireCustomer, validate(updateCustomerSchema), async (req, res) => {
    const customer = await prisma.customer.update({
        where: { id: req.auth!.sub },
        data: { name: req.body.name },
        select: customerSelect,
    });
    res.json(customer);
});

// POST /customers/me/addresses - save a delivery address for the signed-in customer
customersRouter.post("/me/addresses", requireCustomer, validate(createAddressSchema), async (req, res) => {
    const { estateName, gpsLat, gpsLng } = req.body;
    const address = await prisma.address.create({
        data: { customerId: req.auth!.sub, estateName, gpsLat, gpsLng },
    });
    res.status(201).json(address);
});

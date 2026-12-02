import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma";
import { requireRole } from "../../middleware/roleAuth";
import { catalogueNear } from "./matching";

export const catalogueRouter = Router();

// ?addressId=<one of the customer's saved addresses>
export const catalogueQuery = z.object({ addressId: z.uuid() });

// GET /catalogue?addressId=... - what this customer can order for
// delivery to that address: brand + size + price, only where an open,
// verified vendor within MATCH_RADIUS_KM has it in stock.
// A saved address (not raw coordinates) so the answer matches what
// ordering will check, and the customer can only ask about their own.
catalogueRouter.get("/", requireRole("customer"), async (req, res) => {
    const query = catalogueQuery.safeParse(req.query);
    if (!query.success) {
        return res.status(400).json({ error: "validation failed", details: z.flattenError(query.error) });
    }

    // Filtering on customerId too: someone else's address looks like a missing one
    const address = await prisma.address.findFirst({ where: { id: query.data.addressId, customerId: req.auth!.sub } });
    if (!address) return res.status(404).json({ error: "address not found" });

    res.json(await catalogueNear({ lat: address.gpsLat, lng: address.gpsLng }));
});

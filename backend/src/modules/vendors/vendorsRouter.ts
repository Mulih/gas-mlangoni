import { Router } from "express";
import { prisma } from "../../lib/prisma";
import { validate } from "../../middleware/validate";
import { requireAdmin } from "../../middleware/roleAuth";
import { createVendorSchema, setInventorySchema, updateVendorSchema } from "./vendorsSchemas";
import { normalisePhone } from "../auth/phone";
import { vendorProfileSelect } from "./vendorProfile";

export const vendorsRouter = Router();

const PERMIT_STATUSES = ["PENDING", "VERIFIED", "REJECTED", "EXPIRED"] as const;
type PermitFilter = (typeof PERMIT_STATUSES)[number];

// GET /vendors - admin: every vendor, newest first (?permitStatus=PENDING
// for the ones waiting for their permit to be checked)
vendorsRouter.get("/", requireAdmin, async (req, res) => {
    const status = req.query.permitStatus;
    if (status !== undefined && !PERMIT_STATUSES.includes(status as PermitFilter)) {
        return res.status(400).json({ error: "unknown permitStatus" });
    }
    const vendors = await prisma.vendor.findMany({
        where: status ? { permitStatus: status as PermitFilter } : {},
        orderBy: { createdAt: "desc" },
        select: { ...vendorProfileSelect, createdAt: true },
    });
    res.json(vendors);
});

// Admin only: requireAdmin runs before validate, so a stranger learns nothing about the body shape
vendorsRouter.post("/", requireAdmin, validate(createVendorSchema), async (req, res) => {
    const { businessName, epraPermitNumber } = req.body;

    // Stored as +254..., the format payouts send to
    let payoutPhone: string | undefined;
    if (req.body.payoutPhone !== undefined) {
        const phone = normalisePhone(req.body.payoutPhone);
        if (!phone) return res.status(400).json({ error: "invalid_phone" });
        payoutPhone = phone;
    }

    // permitStatus isn't set here. It uses the schema's @default(PENDING)
    // from schema.prisma, which is the only valid starting state for a 
    // brand-new vendor.
    const vendor = await prisma.vendor.create({
        data: { businessName, epraPermitNumber, payoutPhone },
    });

    res.status(201).json(vendor);
})

// PATCH /vendors/:vendorId - admin sets what matching needs: location,
// open or closed, verified permit, payout number. Only the fields sent change.
vendorsRouter.patch<{ vendorId: string }>("/:vendorId", requireAdmin, validate(updateVendorSchema), async (req, res) => {
    const { vendorId } = req.params;
    const { lat, lng, isOpen, permitStatus } = req.body;

    let payoutPhone: string | undefined;
    if (req.body.payoutPhone !== undefined) {
        const phone = normalisePhone(req.body.payoutPhone);
        if (!phone) return res.status(400).json({ error: "invalid_phone" });
        payoutPhone = phone;
    }

    if (!(await prisma.vendor.findUnique({ where: { id: vendorId } }))) {
        return res.status(404).json({ error: "vendor not found" });
    }

    // undefined fields are left out of the update by Prisma, so they keep their value
    const vendor = await prisma.vendor.update({
        where: { id: vendorId },
        data: { lat, lng, isOpen, permitStatus, payoutPhone },
    });
    res.json(vendor);
});

// POST /vendors/:vendorId/inventory - a vendor reports their current
// stock for a brand+size. Also an upsert, same reasoning as cylinder
// prices: restocking updates the existing. row rather than erroring.
// Admin: vendors set their own stock with POST /vendors/me/inventory.
vendorsRouter.post<{ vendorId: string }>(
    "/:vendorId/inventory",
    requireAdmin,
    validate(setInventorySchema),
    async (req, res) => {
        const { vendorId } = req.params;
        const { brand, size, quantity } = req.body;

        const stock = await prisma.inventoryStock.upsert({
            // Same auto-generated naming pattern as CylinderPrice's
            // "brand_size", just with vendorId added - and note this uses the
            // Prisma *field* name (vendorId), not the mapped column name
            // (vendor_id).
            where: { vendorId_brand_size: { vendorId, brand, size } },
            update: { quantity },
            create: { vendorId, brand, size, quantity },
        });

        res.status(200).json(stock);
    },
);

// GET /vendors/:vendorId/inventory - what a customer actually sees when
// browsing this vendor: only brand+size combos with real price AND real
// stock. A vendor could technically stock something with no platform
// price set yet, or have a price set with zero stock - neither should
// ever appear as orderable, so this is an inner join in spirit, not a
// left join: only rows present in BOTH tables.
vendorsRouter.get<{ vendorId: string }>("/:vendorId/inventory", async (req, res) => {
    const { vendorId } = req.params;

    const stock = await prisma.inventoryStock.findMany({
        where: { vendorId, quantity: { gt: 0 } },
    });

    // Prisma has no native cross-table join and filter for two unrelated
    // models like this (InventoryStock and CylinderPrice share no foreign
    // key), so we fetch both and match them in application code - fine at
    // current scale, worth revisiting only if this vendor ever stocks
    // hundreds of distinct brand/size combinations.
    const prices = await prisma.cylinderPrice.findMany();

    const catalog = stock
      .map((item) => {
        const price = prices.find((p) => p.brand === item.brand && p.size === item.size);
        if (!price) return null;
        return { brand: item.brand, size: item.size, quantity: item.quantity, price: price.price };
      })
      .filter((item) => item !== null);

    res.json(catalog);
});
import { prisma } from "../../lib/prisma";
import { distanceKm, type Point } from "./geo";

// How far from the customer a vendor may be, in km. MATCH_RADIUS_KM in
// .env; 3 when it isn't set.
export function matchRadiusKm(): number {
    const raw = process.env.MATCH_RADIUS_KM;
    if (raw === undefined || raw.trim() === "") return 3;
    const value = Number(raw);
    if (!Number.isFinite(value) || value <= 0) throw new Error("MATCH_RADIUS_KM must be a number above 0");
    return value;
}

// Vendors that can take an order right now: verified permit, open, and a
// location set. Their stock comes along, only rows with something left.
//
// Distance is worked out here in code, not in the database: with tens of
// vendors that's instant. With thousands, this moves into Postgres
// (PostGIS) so the database only returns the nearby ones.
async function openVendorsNear(customer: Point) {
    const vendors = await prisma.vendor.findMany({
        where: { permitStatus: "VERIFIED", isOpen: true, lat: { not: null }, lng: { not: null } },
        select: { id: true, lat: true, lng: true, inventory: { where: { quantity: { gt: 0 } } } },
    });
    const radius = matchRadiusKm();
    return vendors
        .map((v) => ({ ...v, distance: distanceKm(customer, { lat: v.lat!, lng: v.lng! }) }))
        .filter((v) => v.distance <= radius)
        .sort((a, b) => a.distance - b.distance);   // nearest first
}

// What the customer can order at this point: each brand + size that at
// least one nearby vendor has in stock AND that has a platform price.
// Vendors and quantities are not revealed.
export async function catalogueNear(customer: Point) {
    const [vendors, prices] = await Promise.all([openVendorsNear(customer), prisma.cylinderPrice.findMany()]);

    // "K-Gas|13kg" for every combination someone nearby stocks
    const inStock = new Set(vendors.flatMap((v) => v.inventory.map((i) => `${i.brand}|${i.size}`)));

    return prices
        .filter((p) => inStock.has(`${p.brand}|${p.size}`))
        .map((p) => ({ brand: p.brand, size: p.size, price: p.price }));
}

// Every open vendor within range with this brand + size in stock,
// nearest first. Vendor offers go down this list.
export async function vendorsWithStockNear(customer: Point, brand: string, size: string) {
    const vendors = await openVendorsNear(customer);
    return vendors.filter((v) => v.inventory.some((i) => i.brand === brand && i.size === size));
}

// The nearest open vendor with this brand + size in stock, or null
export async function nearestVendorWithStock(customer: Point, brand: string, size: string) {
    return (await vendorsWithStockNear(customer, brand, size))[0] ?? null;
}

// Takes one cylinder out of the order's vendor's stock. One conditional
// update, so two paid orders can't both take the last cylinder: the
// second finds quantity 0 and gets false.
// Pass a transaction client to make it part of a bigger change.
export async function reserveCylinder(
    order: { vendorId: string; brand: string; size: string },
    db: Pick<typeof prisma, "inventoryStock"> = prisma,
): Promise<boolean> {
    const { count } = await db.inventoryStock.updateMany({
        where: { vendorId: order.vendorId, brand: order.brand, size: order.size, quantity: { gt: 0 } },
        data: { quantity: { decrement: 1 } },
    });
    return count === 1;
}

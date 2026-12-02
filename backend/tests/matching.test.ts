import { it, expect, vi, beforeEach, afterEach } from "vitest";

// Fake database: the calls the matching functions make
vi.mock("../src/lib/prisma", () => ({
    prisma: {
        vendor: { findMany: vi.fn() },
        cylinderPrice: { findMany: vi.fn() },
        inventoryStock: { updateMany: vi.fn() },
    },
}));

import { prisma } from "../src/lib/prisma";
import { distanceKm } from "../src/modules/matching/geo";
import { catalogueNear, nearestVendorWithStock, reserveCylinder, matchRadiusKm } from "../src/modules/matching/matching";

const findVendors = vi.mocked(prisma.vendor.findMany);   // typed handles on the fakes
const findPrices = vi.mocked(prisma.cylinderPrice.findMany);
const takeStock = vi.mocked(prisma.inventoryStock.updateMany);

beforeEach(() => vi.resetAllMocks());
afterEach(() => vi.unstubAllEnvs());

// The customer is at Yaya Centre; vendors at known distances from there
const CUSTOMER = { lat: -1.2921, lng: 36.7856 };
const vendor = (id: string, lat: number, lng: number, inventory: { brand: string; size: string }[]) =>
    ({ id, lat, lng, inventory: inventory.map((i) => ({ ...i, quantity: 3 })) });
const NEAR = vendor("near", -1.2950, 36.7900, [{ brand: "K-Gas", size: "13kg" }]);      // about 0.6 km
const NEARER = vendor("nearer", -1.2925, 36.7860, [{ brand: "Total", size: "6kg" }]);   // about 0.06 km
const FAR = vendor("far", -1.2200, 36.8900, [{ brand: "Pro Gas", size: "13kg" }]);      // about 14 km

// ---- Distance ----

it("measures distance along the earth's surface", () => {
    expect(distanceKm(CUSTOMER, CUSTOMER)).toBe(0);
    // Nairobi CBD to JKIA: about 13 km in a straight line (the road is longer)
    expect(distanceKm({ lat: -1.2864, lng: 36.8172 }, { lat: -1.3192, lng: 36.9278 })).toBeCloseTo(12.8, 0);
});

// ---- Radius ----

it("uses 3 km when MATCH_RADIUS_KM isn't set, and refuses nonsense", () => {
    vi.stubEnv("MATCH_RADIUS_KM", "");
    expect(matchRadiusKm()).toBe(3);
    vi.stubEnv("MATCH_RADIUS_KM", "5");
    expect(matchRadiusKm()).toBe(5);
    vi.stubEnv("MATCH_RADIUS_KM", "-1");
    expect(() => matchRadiusKm()).toThrow("MATCH_RADIUS_KM");
});

// ---- Which vendors count ----

it("only looks at verified, open vendors with a location and stock left", async () => {
    findVendors.mockResolvedValue([]);
    findPrices.mockResolvedValue([]);
    await catalogueNear(CUSTOMER);
    expect(findVendors).toHaveBeenCalledWith({
        where: { permitStatus: "VERIFIED", isOpen: true, lat: { not: null }, lng: { not: null } },
        select: { id: true, lat: true, lng: true, inventory: { where: { quantity: { gt: 0 } } } },
    });
});

// ---- Catalogue ----

it("lists priced brands and sizes stocked within the radius, without vendors or quantities", async () => {
    findVendors.mockResolvedValue([NEAR, FAR] as never);
    findPrices.mockResolvedValue([
        { brand: "K-Gas", size: "13kg", price: "3200" },
        { brand: "Pro Gas", size: "13kg", price: "3100" },   // only the far vendor has it
        { brand: "Total", size: "6kg", price: "1300" },      // nobody nearby has it
    ] as never);
    expect(await catalogueNear(CUSTOMER)).toEqual([{ brand: "K-Gas", size: "13kg", price: "3200" }]);
});

it("leaves out stock that has no platform price", async () => {
    findVendors.mockResolvedValue([NEAR] as never);
    findPrices.mockResolvedValue([]);
    expect(await catalogueNear(CUSTOMER)).toEqual([]);
});

// ---- Nearest vendor ----

it("picks the nearest vendor that has the brand and size", async () => {
    findVendors.mockResolvedValue([NEAR, NEARER, FAR] as never);
    // NEARER is closer but only sells Total 6kg
    expect((await nearestVendorWithStock(CUSTOMER, "K-Gas", "13kg"))?.id).toBe("near");
    expect((await nearestVendorWithStock(CUSTOMER, "Total", "6kg"))?.id).toBe("nearer");
});

it("finds nobody when the only vendor with it is too far", async () => {
    findVendors.mockResolvedValue([NEAR, FAR] as never);
    expect(await nearestVendorWithStock(CUSTOMER, "Pro Gas", "13kg")).toBeNull();
});

it("reaches further when MATCH_RADIUS_KM is raised", async () => {
    vi.stubEnv("MATCH_RADIUS_KM", "20");
    findVendors.mockResolvedValue([NEAR, FAR] as never);
    expect((await nearestVendorWithStock(CUSTOMER, "Pro Gas", "13kg"))?.id).toBe("far");
});

// ---- Reserving stock ----

it("takes one cylinder, only while there is one left", async () => {
    takeStock.mockResolvedValue({ count: 1 });
    expect(await reserveCylinder({ vendorId: "v-1", brand: "K-Gas", size: "13kg" })).toBe(true);
    expect(takeStock).toHaveBeenCalledWith({
        where: { vendorId: "v-1", brand: "K-Gas", size: "13kg", quantity: { gt: 0 } },
        data: { quantity: { decrement: 1 } },
    });
});

it("reports false when another order took the last cylinder", async () => {
    takeStock.mockResolvedValue({ count: 0 });
    expect(await reserveCylinder({ vendorId: "v-1", brand: "K-Gas", size: "13kg" })).toBe(false);
});

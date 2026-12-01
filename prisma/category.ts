import "dotenv/config";
import { PrismaClient, UnitDimension } from "@prisma/client";
const prisma = new PrismaClient();
async function main() {
  const units = [
    { name: "Piece", shortName: "pcs", dimension: UnitDimension.COUNT },
    { name: "Square Foot", shortName: "sq.ft", dimension: UnitDimension.AREA },
    { name: "Square Meter", shortName: "sq.m", dimension: UnitDimension.AREA },
    { name: "Running Foot", shortName: "r.ft", dimension: UnitDimension.LENGTH },
    { name: "Kilogram", shortName: "kg", dimension: UnitDimension.WEIGHT },
    { name: "Litre", shortName: "L", dimension: UnitDimension.VOLUME },
    { name: "Day", shortName: "day", dimension: UnitDimension.TIME },
    { name: "Lump Sum", shortName: "LS", dimension: UnitDimension.OTHER },
  ];
  for (const unit of units) await prisma.unit.upsert({ where: { shortName: unit.shortName }, update: { name: unit.name, dimension: unit.dimension }, create: unit });
  const categories = ["Civil Work", "Interior Work", "Electrical Work", "Plumbing Work", "Painting Work", "Miscellaneous"];
  const organizations = await prisma.organization.findMany({ select: { id: true } });
  for (const organization of organizations) for (const name of categories) {
    const code = name.toUpperCase().replace(/[^A-Z0-9]+/g, "_");
    await prisma.category.upsert({ where: { organizationId_code: { organizationId: organization.id, code } }, update: {}, create: { organizationId: organization.id, name, code } });
  }
}
main().catch((error) => { console.error(error); process.exit(1); }).finally(async () => { await prisma.$disconnect(); });

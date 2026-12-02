import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeLine, computeTotals, round2 } from "../../src/utils/money.js";

describe("round2", () => {
  it("rounds half away from float noise", () => {
    assert.equal(round2(1.005), 1.01);
    assert.equal(round2(0.1 + 0.2), 0.3);
  });
});

describe("computeLine", () => {
  it("applies GST per line on top of quantity x rate", () => {
    const line = computeLine({ quantity: 10, price: 100, taxRate: 18 });
    assert.deepEqual(line, {
      quantity: 10,
      unitPrice: 100,
      taxRate: 18,
      lineSubtotal: 1000,
      taxAmount: 180,
      lineTotal: 1180,
    });
  });

  it("supports fractional quantities up to 3 decimals", () => {
    const line = computeLine({ quantity: 12.5, price: 80.5, taxRate: 0 });
    assert.equal(line.quantity, 12.5);
    assert.equal(line.lineTotal, 1006.25);
    assert.equal(computeLine({ quantity: 0.0012, price: 1000 }).quantity, 0.001);
    // A quantity that rounds to zero at 3 decimals is rejected, not stored as 0.
    assert.throws(() => computeLine({ quantity: 0.0004, price: 1000 }));
  });

  it("accepts numeric strings like the form posts", () => {
    assert.equal(computeLine({ quantity: "2", price: "49.99", taxRate: "5" }).lineTotal, 104.98);
  });

  it("treats a lump-sum line as one fixed amount", () => {
    const line = computeLine({ pricingMode: "LUMP_SUM", price: 4500, taxRate: 18 });
    assert.equal(line.quantity, 1);
    assert.equal(line.lineSubtotal, 4500);
    assert.equal(line.lineTotal, 5310);
    // A stray quantity is ignored rather than multiplied in.
    assert.equal(computeLine({ pricingMode: "LUMP_SUM", quantity: 7, price: 100 }).lineTotal, 100);
  });

  it("rejects zero, negative and non-numeric values", () => {
    assert.throws(() => computeLine({ quantity: 0, price: 10 }));
    assert.throws(() => computeLine({ quantity: -1, price: 10 }));
    assert.throws(() => computeLine({ quantity: 1, price: -10 }));
    assert.throws(() => computeLine({ quantity: "abc", price: 10 }));
    assert.throws(() => computeLine({ quantity: 1, price: 10, taxRate: -5 }));
  });
});

describe("computeTotals", () => {
  const lines = [
    computeLine({ quantity: 10, price: 100, taxRate: 0 }),
    computeLine({ quantity: 2, price: 50.5, taxRate: 0 }),
  ];

  it("adds document GST and subtracts a flat discount", () => {
    const totals = computeTotals(lines, { taxRate: 5, discount: 100 });
    assert.equal(totals.subtotal, 1101);
    assert.equal(totals.taxAmount, 55.05);
    assert.equal(totals.discountAmount, 100);
    assert.equal(totals.total, 1056.05);
  });

  it("rejects a discount above the subtotal", () => {
    assert.throws(() => computeTotals(lines, { discount: 5000 }), /Discount/);
  });

  it("rejects GST outside 0-100", () => {
    assert.throws(() => computeTotals(lines, { taxRate: 101 }));
  });

  it("refuses to charge GST both per line and on the document", () => {
    const taxed = [computeLine({ quantity: 1, price: 100, taxRate: 18 })];
    assert.throws(() => computeTotals(taxed, { taxRate: 5 }), /either on each line or on the whole document/);
    assert.equal(computeTotals(taxed, { taxRate: 0 }).total, 118);
  });
});

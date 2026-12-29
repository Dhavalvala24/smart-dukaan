import assert from 'node:assert/strict';
import { computeBillTotals, formatINR, rupeesToPaise } from './money';
import type { Product } from '../types/models';

const sampleAtta: Product = {
  id: 'p1',
  shopId: 's1',
  ownerId: 'u1',
  name: 'Chakki Atta',
  categoryName: 'Grocery',
  purchasePricePaise: 20000,
  sellingPricePaise: 25000,
  mrpPaise: 26000,
  unit: 'Packet',
  currentStock: 10,
  minStock: 2,
  gstRate: 5,
};

const sampleRice: Product = {
  id: 'p2',
  shopId: 's1',
  ownerId: 'u1',
  name: 'Basmati Rice',
  categoryName: 'Grocery',
  purchasePricePaise: 10000,
  sellingPricePaise: 12000,
  mrpPaise: 13000,
  unit: 'KG',
  currentStock: 20,
  minStock: 5,
  gstRate: 12,
};

// Test 1: Paise conversion & Indian currency formatting
assert.equal(rupeesToPaise('1245.50'), 124550);
assert.equal(formatINR(124550), '₹1,245.50');
assert.equal(formatINR(12450000), '₹1,24,500.00');

// Test 2: Fractional quantity + item discount + overall discount + CGST/SGST split
const intra = computeBillTotals(
  [
    { product: sampleAtta, quantity: 2, discountPaise: 1000 }, // gross 500.00 - 10.00 = 490.00
    { product: sampleRice, quantity: 0.5, discountPaise: 0 }, // gross 60.00
  ],
  500, // Rs 5 overall discount
  true,
  false
);

assert.equal(intra.subtotalPaise, 56000);
assert.equal(intra.itemDiscountPaise, 1000);
assert.equal(intra.overallDiscountPaise, 500);
assert.equal(intra.taxablePaise, 54500);
assert.equal(intra.cgstPaise + intra.sgstPaise, intra.totalGstPaise);
assert.equal(intra.igstPaise, 0);
assert.equal(intra.grandTotalPaise, intra.taxablePaise + intra.totalGstPaise);
assert.equal(intra.estimatedCostPaise, 45000);
assert.equal(intra.estimatedProfitPaise, 54500 - 45000);

// Test 3: Interstate IGST calculation
const inter = computeBillTotals(
  [{ product: sampleRice, quantity: 1, discountPaise: 0 }],
  0,
  true,
  true
);
assert.equal(inter.cgstPaise, 0);
assert.equal(inter.sgstPaise, 0);
assert.equal(inter.igstPaise, 1440); // 12% of 120.00 = 14.40
assert.equal(inter.grandTotalPaise, 13440);

// Test 4: Non-GST shop calculation
const nonGst = computeBillTotals(
  [{ product: sampleRice, quantity: 1, discountPaise: 0 }],
  0,
  false,
  false
);
assert.equal(nonGst.totalGstPaise, 0);
assert.equal(nonGst.grandTotalPaise, 12000);

console.log('All Smart Dukaan billing, GST, discount & profit unit tests passed!');

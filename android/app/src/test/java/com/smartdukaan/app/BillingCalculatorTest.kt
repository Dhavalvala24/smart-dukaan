package com.smartdukaan.app

import com.smartdukaan.app.models.CartItem
import com.smartdukaan.app.models.Product
import com.smartdukaan.app.models.TaxMode
import com.smartdukaan.app.utils.BillingCalculator
import org.junit.Assert.assertEquals
import org.junit.Test

class BillingCalculatorTest {

    @Test
    fun intraStateGstSplitsCgstAndSgstAccurately() {
        val product = Product(
            id = "p1",
            name = "Basmati Rice",
            unit = "kg",
            isLooseItem = true,
            sellingPricePaise = 12000L, // ₹120.00
            purchasePricePaise = 9500L, // ₹95.00
            gstRate = 5.0
        )
        val result = BillingCalculator.calculateCart(
            cartItems = listOf(CartItem(product = product, quantity = 2.5)),
            overallDiscountPaise = 0L,
            taxMode = TaxMode.INTRA_STATE,
            gstEnabled = true
        )

        assertEquals(30000L, result.subtotalPaise)      // ₹300.00
        assertEquals(30000L, result.taxableAmountPaise)
        assertEquals(750L, result.cgstPaise)            // ₹7.50
        assertEquals(750L, result.sgstPaise)            // ₹7.50
        assertEquals(0L, result.igstPaise)
        assertEquals(31500L, result.grandTotalPaise)    // ₹315.00
        assertEquals(23750L, result.estimatedCostPaise) // ₹237.50
        assertEquals(6250L, result.estimatedProfitPaise)// ₹62.50
    }

    @Test
    fun interStateGstAssignsFullTaxToIgstWithDiscounts() {
        val product = Product(
            id = "p2",
            name = "Cooking Oil 1L",
            sellingPricePaise = 15000L, // ₹150.00
            purchasePricePaise = 13000L,
            gstRate = 12.0
        )
        val result = BillingCalculator.calculateCart(
            cartItems = listOf(CartItem(product = product, quantity = 2.0, discountPaise = 1000L)),
            overallDiscountPaise = 1000L,
            taxMode = TaxMode.INTER_STATE,
            gstEnabled = true
        )

        assertEquals(30000L, result.subtotalPaise)
        assertEquals(2000L, result.discountPaise)
        assertEquals(28000L, result.taxableAmountPaise)
        assertEquals(0L, result.cgstPaise)
        assertEquals(0L, result.sgstPaise)
        assertEquals(3360L, result.igstPaise)           // 12% of ₹280.00 = ₹33.60
        assertEquals(31360L, result.grandTotalPaise)
    }

    @Test
    fun nonGstModeZeroesAllTaxes() {
        val product = Product(
            id = "p3",
            name = "Loose Sugar",
            sellingPricePaise = 4600L,
            purchasePricePaise = 4000L,
            gstRate = 18.0
        )
        val result = BillingCalculator.calculateCart(
            cartItems = listOf(CartItem(product = product, quantity = 1.0)),
            taxMode = TaxMode.NON_GST,
            gstEnabled = false
        )

        assertEquals(0L, result.totalTaxPaise)
        assertEquals(4600L, result.grandTotalPaise)
        assertEquals(600L, result.estimatedProfitPaise)
    }

    @Test
    fun invoiceNumberFormattingIsSequentialAndPadded() {
        assertEquals("SD-00001", BillingCalculator.formatInvoiceNumber("sd", 1L))
        assertEquals("INV-00142", BillingCalculator.formatInvoiceNumber("", 142L))
    }
}

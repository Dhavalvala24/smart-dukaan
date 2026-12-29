package com.smartdukaan.app.utils

import com.smartdukaan.app.models.CartItem
import com.smartdukaan.app.models.InvoiceItem
import com.smartdukaan.app.models.TaxMode
import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.max
import kotlin.math.roundToLong

data class CartCalculationResult(
    val items: List<InvoiceItem>,
    val totalItemCount: Double,
    val subtotalPaise: Long,
    val discountPaise: Long,
    val taxableAmountPaise: Long,
    val cgstPaise: Long,
    val sgstPaise: Long,
    val igstPaise: Long,
    val totalTaxPaise: Long,
    val grandTotalPaise: Long,
    val estimatedCostPaise: Long,
    val estimatedProfitPaise: Long
)

object BillingCalculator {

    private val indiaLocale = Locale("en", "IN")

    fun rupeesToPaise(rupees: Double): Long {
        if (!rupees.isFinite()) return 0L
        return (rupees * 100.0).roundToLong()
    }

    fun formatInr(paise: Long): String {
        val formatter = NumberFormat.getCurrencyInstance(indiaLocale)
        return formatter.format(paise / 100.0)
    }

    fun todayDateKey(timeMillis: Long = System.currentTimeMillis()): String {
        val sdf = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        return sdf.format(Date(timeMillis))
    }

    fun formatInvoiceNumber(prefix: String, sequence: Long): String {
        val cleanPrefix = prefix.trim().uppercase(Locale.US).ifEmpty { "INV" }
        return "$cleanPrefix-${sequence.toString().padStart(5, '0')}"
    }

    fun calculateCart(
        cartItems: List<CartItem>,
        overallDiscountPaise: Long = 0L,
        taxMode: TaxMode = TaxMode.INTRA_STATE,
        gstEnabled: Boolean = true
    ): CartCalculationResult {
        var rawSubtotal = 0L
        var itemDiscountTotal = 0L
        var totalQty = 0.0
        var totalCost = 0L

        val baseLines = cartItems.map { item ->
            val qty = max(0.0, item.quantity)
            val gross = (item.product.sellingPricePaise * qty).roundToLong()
            val disc = item.discountPaise.coerceIn(0L, gross)
            val afterItemDisc = gross - disc
            val cost = (item.product.purchasePricePaise * qty).roundToLong()

            rawSubtotal += gross
            itemDiscountTotal += disc
            totalQty += qty
            totalCost += cost

            Triple(item, afterItemDisc, disc)
        }

        val afterItemDiscountsSum = max(0L, rawSubtotal - itemDiscountTotal)
        val clampedOverallDisc = overallDiscountPaise.coerceIn(0L, afterItemDiscountsSum)
        var remainingOverallDisc = clampedOverallDisc

        var taxableTotal = 0L
        var cgstTotal = 0L
        var sgstTotal = 0L
        var igstTotal = 0L

        val invoiceItems = baseLines.mapIndexed { index, (cartItem, afterItemDisc, itemDisc) ->
            val proportionalOverall = if (afterItemDiscountsSum > 0L) {
                if (index == baseLines.lastIndex) {
                    remainingOverallDisc
                } else {
                    val share = ((clampedOverallDisc.toDouble() * afterItemDisc) / afterItemDiscountsSum).roundToLong()
                    remainingOverallDisc -= share
                    share
                }
            } else {
                0L
            }

            val lineTaxable = max(0L, afterItemDisc - proportionalOverall)
            val effectiveGstRate = if (gstEnabled && taxMode != TaxMode.NON_GST) cartItem.product.gstRate else 0.0
            val lineTax = (lineTaxable * (effectiveGstRate / 100.0)).roundToLong()

            val cgst: Long
            val sgst: Long
            val igst: Long
            when {
                effectiveGstRate <= 0.0 -> {
                    cgst = 0L; sgst = 0L; igst = 0L
                }
                taxMode == TaxMode.INTER_STATE -> {
                    cgst = 0L; sgst = 0L; igst = lineTax
                }
                else -> {
                    cgst = lineTax / 2L
                    sgst = lineTax - cgst
                    igst = 0L
                }
            }

            taxableTotal += lineTaxable
            cgstTotal += cgst
            sgstTotal += sgst
            igstTotal += igst

            InvoiceItem(
                productId = cartItem.product.id,
                productName = cartItem.product.name,
                unit = cartItem.product.unit,
                quantity = cartItem.quantity,
                unitPricePaise = cartItem.product.sellingPricePaise,
                purchasePricePaise = cartItem.product.purchasePricePaise,
                discountPaise = itemDisc + proportionalOverall,
                gstRate = effectiveGstRate,
                taxableAmountPaise = lineTaxable,
                cgstPaise = cgst,
                sgstPaise = sgst,
                igstPaise = igst,
                totalTaxPaise = lineTax,
                lineTotalPaise = lineTaxable + lineTax
            )
        }

        val totalTax = cgstTotal + sgstTotal + igstTotal
        val grandTotal = taxableTotal + totalTax
        val estimatedProfit = taxableTotal - totalCost

        return CartCalculationResult(
            items = invoiceItems,
            totalItemCount = totalQty,
            subtotalPaise = rawSubtotal,
            discountPaise = itemDiscountTotal + clampedOverallDisc,
            taxableAmountPaise = taxableTotal,
            cgstPaise = cgstTotal,
            sgstPaise = sgstTotal,
            igstPaise = igstTotal,
            totalTaxPaise = totalTax,
            grandTotalPaise = grandTotal,
            estimatedCostPaise = totalCost,
            estimatedProfitPaise = estimatedProfit
        )
    }
}

package com.smartdukaan.app.models

import com.google.firebase.firestore.IgnoreExtraProperties

enum class ProductUnit(val label: String) {
    PCS("PCS"),
    PACKET("Packet"),
    KG("KG"),
    G("G"),
    LITRE("Litre"),
    ML("ML"),
    BOX("Box"),
    DOZEN("Dozen"),
    BOTTLE("Bottle"),
    BUNDLE("Bundle");

    companion object {
        private val allowed = values().map { it.label }
        fun normalize(raw: String?): String {
            val clean = raw?.trim().orEmpty()
            val direct = allowed.firstOrNull { it.equals(clean, ignoreCase = true) }
            if (direct != null) return direct
            return when (clean.lowercase()) {
                "piece", "pc" -> "PCS"
                "gram", "grams" -> "G"
                "liter", "liters", "l" -> "Litre"
                "bag" -> "Packet"
                else -> "PCS"
            }
        }
    }
}

enum class PaymentMethod {
    CASH, UPI, CREDIT, SPLIT, OTHER
}

enum class PaymentStatus {
    PAID, PARTIAL, UNPAID
}

enum class InvoiceStatus {
    COMPLETED, PAID, PARTIAL, UNPAID, CANCELLED, HELD, REFUNDED
}

enum class TaxMode {
    INTRA_STATE, INTER_STATE, NON_GST
}

@IgnoreExtraProperties
data class Shop(
    val id: String = "",
    val ownerId: String = "",
    val shopName: String = "",
    val ownerName: String = "",
    val phone: String = "",
    val email: String = "",
    val address: String = "",
    val city: String = "",
    val state: String = "",
    val pincode: String = "",
    val gstEnabled: Boolean = false,
    val gstin: String = "",
    val invoicePrefix: String = "INV",
    val invoiceCounter: Long = 0L,
    val upiId: String = "",
    val upiName: String = "",
    val language: String = "en",
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis()
)

@IgnoreExtraProperties
data class Product(
    val id: String = "",
    val shopId: String = "",
    val name: String = "",
    val brand: String = "",
    val categoryName: String = "",
    val barcode: String = "",
    val sku: String = "",
    val unit: String = ProductUnit.PCS.label,
    val isLooseItem: Boolean = false,
    val mrpPaise: Long = 0L,
    val sellingPricePaise: Long = 0L,
    val purchasePricePaise: Long = 0L,
    val gstRate: Double = 0.0,
    val hsnCode: String = "",
    val stockQuantity: Double = 0.0,
    val minStockAlert: Double = 5.0,
    val expiryDate: String = "",
    val imageUrl: String = "",
    val isActive: Boolean = true,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis()
)

@IgnoreExtraProperties
data class Customer(
    val id: String = "",
    val shopId: String = "",
    val name: String = "",
    val phone: String = "",
    val address: String = "",
    val gstin: String = "",
    val creditLimitPaise: Long = 0L,
    val balancePaise: Long = 0L,
    val totalPurchasesPaise: Long = 0L,
    val totalPaidPaise: Long = 0L,
    val totalBills: Long = 0L,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis()
)

data class CartItem(
    val product: Product,
    val quantity: Double = 1.0,
    val discountPaise: Long = 0L
)

@IgnoreExtraProperties
data class InvoiceItem(
    val productId: String = "",
    val productName: String = "",
    val unit: String = ProductUnit.PCS.label,
    val quantity: Double = 0.0,
    val unitPricePaise: Long = 0L,
    val purchasePricePaise: Long = 0L,
    val discountPaise: Long = 0L,
    val gstRate: Double = 0.0,
    val taxableAmountPaise: Long = 0L,
    val cgstPaise: Long = 0L,
    val sgstPaise: Long = 0L,
    val igstPaise: Long = 0L,
    val totalTaxPaise: Long = 0L,
    val lineTotalPaise: Long = 0L
)

@IgnoreExtraProperties
data class Invoice(
    val id: String = "",
    val shopId: String = "",
    val invoiceNumber: String = "",
    val invoiceSequence: Long = 0L,
    val dateKey: String = "",
    val customerId: String = "",
    val customerName: String = "Walk-in Customer",
    val customerPhone: String = "",
    val items: List<InvoiceItem> = emptyList(),
    val totalItemCount: Double = 0.0,
    val subtotalPaise: Long = 0L,
    val discountPaise: Long = 0L,
    val taxableAmountPaise: Long = 0L,
    val cgstPaise: Long = 0L,
    val sgstPaise: Long = 0L,
    val igstPaise: Long = 0L,
    val totalTaxPaise: Long = 0L,
    val grandTotalPaise: Long = 0L,
    val estimatedCostPaise: Long = 0L,
    val estimatedProfitPaise: Long = 0L,
    val paymentMethod: String = PaymentMethod.CASH.name,
    val paymentStatus: String = PaymentStatus.PAID.name,
    val paidAmountPaise: Long = 0L,
    val dueAmountPaise: Long = 0L,
    val cashAmountPaise: Long = 0L,
    val upiAmountPaise: Long = 0L,
    val creditAmountPaise: Long = 0L,
    val otherAmountPaise: Long = 0L,
    val upiReferenceId: String = "",
    val status: String = "paid",
    val createdAt: Long = System.currentTimeMillis()
)

@IgnoreExtraProperties
data class PaymentRecord(
    val id: String = "",
    val shopId: String = "",
    val invoiceId: String = "",
    val invoiceNumber: String = "",
    val customerId: String = "",
    val customerName: String = "",
    val type: String = "SALE",
    val method: String = PaymentMethod.CASH.name,
    val amountPaise: Long = 0L,
    val referenceId: String = "",
    val dateKey: String = "",
    val createdAt: Long = System.currentTimeMillis()
)

@IgnoreExtraProperties
data class InventoryMovement(
    val id: String = "",
    val shopId: String = "",
    val productId: String = "",
    val productName: String = "",
    val type: String = "sale",
    val quantityDelta: Double = 0.0,
    val previousStock: Double = 0.0,
    val newStock: Double = 0.0,
    val referenceId: String = "",
    val reason: String = "",
    val createdAt: Long = System.currentTimeMillis()
)

@IgnoreExtraProperties
data class Expense(
    val id: String = "",
    val shopId: String = "",
    val category: String = "",
    val title: String = "",
    val amountPaise: Long = 0L,
    val paymentMethod: String = "cash",
    val dateKey: String = "",
    val notes: String = "",
    val createdAt: Long = System.currentTimeMillis()
)

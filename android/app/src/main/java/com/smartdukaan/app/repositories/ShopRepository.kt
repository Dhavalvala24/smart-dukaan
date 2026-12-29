package com.smartdukaan.app.repositories

import com.smartdukaan.app.database.CustomerDao
import com.smartdukaan.app.database.CustomerEntity
import com.smartdukaan.app.database.InvoiceDao
import com.smartdukaan.app.database.InvoiceEntity
import com.smartdukaan.app.database.ProductDao
import com.smartdukaan.app.database.ProductEntity
import com.smartdukaan.app.firebase.FirestoreService
import com.smartdukaan.app.models.Customer
import com.smartdukaan.app.models.Expense
import com.smartdukaan.app.models.InventoryMovement
import com.smartdukaan.app.models.Invoice
import com.smartdukaan.app.models.Product
import com.smartdukaan.app.models.Shop
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.onEach
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class ShopRepository @Inject constructor(
    private val firestore: FirestoreService,
    private val productDao: ProductDao,
    private val customerDao: CustomerDao,
    private val invoiceDao: InvoiceDao
) {
    private val _activeShop = MutableStateFlow<Shop?>(null)
    val activeShop: StateFlow<Shop?> = _activeShop.asStateFlow()

    suspend fun loadActiveShop(uid: String): Shop? {
        val shop = firestore.getActiveShopForUser(uid)
        _activeShop.value = shop
        return shop
    }

    suspend fun createShop(uid: String, shop: Shop): Shop {
        val created = firestore.createCleanShop(uid, shop)
        _activeShop.value = created
        return created
    }

    suspend fun updateShop(shop: Shop) {
        firestore.updateShop(shop)
        _activeShop.value = shop
    }

    fun clearSession() {
        _activeShop.value = null
    }

    fun observeProducts(shopId: String): Flow<List<Product>> =
        firestore.observeProducts(shopId).onEach { products ->
            try { productDao.upsertAll(products.map { it.toEntity() }) } catch (_: Exception) {}
        }

    suspend fun saveProduct(shopId: String, product: Product): Product {
        val saved = firestore.saveProduct(shopId, product)
        try { productDao.upsert(saved.toEntity()) } catch (_: Exception) {}
        return saved
    }

    suspend fun deleteProduct(shopId: String, productId: String) {
        firestore.deleteProduct(shopId, productId)
        try { productDao.deleteById(productId) } catch (_: Exception) {}
    }

    fun observeCustomers(shopId: String): Flow<List<Customer>> =
        firestore.observeCustomers(shopId).onEach { customers ->
            try { customerDao.upsertAll(customers.map { it.toEntity() }) } catch (_: Exception) {}
        }

    suspend fun saveCustomer(shopId: String, customer: Customer): Customer {
        val saved = firestore.saveCustomer(shopId, customer)
        try { customerDao.upsert(saved.toEntity()) } catch (_: Exception) {}
        return saved
    }

    fun observeInvoices(shopId: String): Flow<List<Invoice>> =
        firestore.observeInvoices(shopId).onEach { invoices ->
            try { invoiceDao.upsertAll(invoices.map { it.toEntity() }) } catch (_: Exception) {}
        }

    fun observeMovements(shopId: String): Flow<List<InventoryMovement>> =
        firestore.observeMovements(shopId)

    fun observeExpenses(shopId: String): Flow<List<Expense>> =
        firestore.observeExpenses(shopId)

    suspend fun saveExpense(shopId: String, expense: Expense) =
        firestore.saveExpense(shopId, expense)

    suspend fun finalizeSale(shopId: String, draft: Invoice): Invoice {
        val finalized = firestore.finalizeSaleTransaction(shopId, draft)
        try { invoiceDao.upsert(finalized.toEntity()) } catch (_: Exception) {}
        return finalized
    }

    suspend fun collectUdhaar(
        shopId: String,
        customerId: String,
        customerName: String,
        amountPaise: Long,
        method: String
    ) = firestore.collectUdhaarPayment(shopId, customerId, customerName, amountPaise, method)

    private fun Product.toEntity() = ProductEntity(
        id = id,
        shopId = shopId,
        name = name,
        brand = brand,
        categoryName = categoryName,
        barcode = barcode,
        unit = unit,
        isLooseItem = isLooseItem,
        mrpPaise = mrpPaise,
        sellingPricePaise = sellingPricePaise,
        purchasePricePaise = purchasePricePaise,
        gstRate = gstRate,
        stockQuantity = stockQuantity,
        minStockAlert = minStockAlert,
        expiryDate = expiryDate,
        imageUrl = imageUrl,
        updatedAt = updatedAt
    )

    private fun Customer.toEntity() = CustomerEntity(
        id = id,
        shopId = shopId,
        name = name,
        phone = phone,
        address = address,
        balancePaise = balancePaise,
        totalPurchasesPaise = totalPurchasesPaise,
        totalPaidPaise = totalPaidPaise,
        updatedAt = updatedAt
    )

    private fun Invoice.toEntity() = InvoiceEntity(
        id = id,
        shopId = shopId,
        invoiceNumber = invoiceNumber,
        dateKey = dateKey,
        customerName = customerName,
        grandTotalPaise = grandTotalPaise,
        estimatedProfitPaise = estimatedProfitPaise,
        paymentMethod = paymentMethod,
        paymentStatus = paymentStatus,
        cashAmountPaise = cashAmountPaise,
        upiAmountPaise = upiAmountPaise,
        creditAmountPaise = creditAmountPaise,
        status = status,
        createdAt = createdAt
    )
}

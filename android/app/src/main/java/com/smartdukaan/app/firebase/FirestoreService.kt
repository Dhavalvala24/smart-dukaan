package com.smartdukaan.app.firebase

import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Query
import com.smartdukaan.app.models.Customer
import com.smartdukaan.app.models.Expense
import com.smartdukaan.app.models.InventoryMovement
import com.smartdukaan.app.models.Invoice
import com.smartdukaan.app.models.InvoiceItem
import com.smartdukaan.app.models.Product
import com.smartdukaan.app.models.ProductUnit
import com.smartdukaan.app.models.Shop
import com.smartdukaan.app.utils.BillingCalculator
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await
import java.util.Calendar
import java.util.Locale
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.math.max

@Singleton
class FirestoreService @Inject constructor(
    private val db: FirebaseFirestore,
    private val auth: FirebaseAuth
) {
    private fun shopRef(shopId: String) = db.collection("shops").document(shopId)

    private fun requireUid(): String =
        auth.currentUser?.uid ?: throw IllegalStateException("Session expired. Please sign in again.")

    private fun DocumentSnapshot.readTimestampMs(field: String): Long {
        return try {
            getTimestamp(field)?.toDate()?.time
                ?: getLong(field)
                ?: System.currentTimeMillis()
        } catch (_: Exception) {
            System.currentTimeMillis()
        }
    }

    private fun DocumentSnapshot.readLong(vararg keys: String): Long {
        for (k in keys) {
            val v = get(k)
            if (v is Number) return v.toLong()
        }
        return 0L
    }

    private fun DocumentSnapshot.readDouble(vararg keys: String): Double {
        for (k in keys) {
            val v = get(k)
            if (v is Number) return v.toDouble()
        }
        return 0.0
    }

    private fun DocumentSnapshot.readStr(vararg keys: String): String {
        for (k in keys) {
            val s = getString(k)
            if (!s.isNullOrBlank()) return s
        }
        return ""
    }

    /**
     * Creates a completely clean shop profile with ZERO default/sample products or categories.
     * Uses FieldValue.serverTimestamp() so Firestore Rules `incoming().createdAt == request.time` passes reliably.
     */
    suspend fun createCleanShop(ownerId: String, shop: Shop): Shop {
        val shopId = shop.id.ifEmpty { "shop_${UUID.randomUUID().toString().take(8)}" }
        val nowMs = System.currentTimeMillis()
        val serverNow = FieldValue.serverTimestamp()

        val cleanShop = shop.copy(
            id = shopId,
            ownerId = ownerId,
            invoiceCounter = 0L,
            createdAt = nowMs,
            updatedAt = nowMs
        )

        val shopPayload = mapOf(
            "ownerId" to ownerId,
            "name" to cleanShop.shopName.take(120),
            "ownerName" to cleanShop.ownerName.take(120),
            "storeType" to "General Store / Kirana",
            "phone" to cleanShop.phone.take(20),
            "address" to cleanShop.address.take(300),
            "city" to cleanShop.city.take(80),
            "state" to cleanShop.state.take(80),
            "pincode" to cleanShop.pincode.take(12),
            "gstEnabled" to cleanShop.gstEnabled,
            "gstin" to cleanShop.gstin.take(20),
            "defaultGstRate" to 0,
            "upiId" to cleanShop.upiId.take(100),
            "upiMerchantName" to cleanShop.upiName.ifBlank { cleanShop.shopName }.take(120),
            "invoicePrefix" to cleanShop.invoicePrefix.ifBlank { "INV" }.take(16),
            "invoiceCounter" to 0L,
            "setupComplete" to true,
            "createdAt" to serverNow,
            "updatedAt" to serverNow
        )

        val userPayload = mapOf(
            "uid" to ownerId,
            "displayName" to cleanShop.ownerName.ifBlank { "Shop Owner" }.take(120),
            "email" to cleanShop.email.ifBlank { "$ownerId@smartdukaan.app" }.take(200),
            "phone" to cleanShop.phone.take(20),
            "activeShopId" to shopId,
            "language" to cleanShop.language.ifBlank { "en" },
            "createdAt" to serverNow,
            "updatedAt" to serverNow
        )

        val batch = db.batch()
        batch.set(shopRef(shopId), shopPayload)
        batch.set(db.collection("users").document(ownerId), userPayload)
        batch.commit().await()
        return cleanShop
    }

    suspend fun getActiveShopForUser(uid: String): Shop? {
        val userSnap = db.collection("users").document(uid).get().await()
        val activeShopId = userSnap.getString("activeShopId") ?: return null
        val shopSnap = shopRef(activeShopId).get().await()
        if (!shopSnap.exists()) return null
        return Shop(
            id = shopSnap.id,
            ownerId = shopSnap.readStr("ownerId"),
            shopName = shopSnap.readStr("name", "shopName"),
            ownerName = shopSnap.readStr("ownerName"),
            phone = shopSnap.readStr("phone"),
            email = userSnap.readStr("email"),
            address = shopSnap.readStr("address"),
            city = shopSnap.readStr("city"),
            state = shopSnap.readStr("state"),
            pincode = shopSnap.readStr("pincode"),
            gstEnabled = shopSnap.getBoolean("gstEnabled") ?: false,
            gstin = shopSnap.readStr("gstin"),
            invoicePrefix = shopSnap.readStr("invoicePrefix").ifBlank { "INV" },
            invoiceCounter = shopSnap.readLong("invoiceCounter"),
            upiId = shopSnap.readStr("upiId"),
            upiName = shopSnap.readStr("upiMerchantName", "upiName"),
            language = userSnap.readStr("language").ifBlank { "en" },
            createdAt = shopSnap.readTimestampMs("createdAt"),
            updatedAt = shopSnap.readTimestampMs("updatedAt")
        )
    }

    suspend fun updateShop(shop: Shop) {
        shopRef(shop.id).update(
            mapOf(
                "name" to shop.shopName.take(120),
                "ownerName" to shop.ownerName.take(120),
                "phone" to shop.phone.take(20),
                "address" to shop.address.take(300),
                "gstEnabled" to shop.gstEnabled,
                "gstin" to shop.gstin.take(20),
                "upiId" to shop.upiId.take(100),
                "upiMerchantName" to shop.upiName.ifBlank { shop.shopName }.take(120),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        ).await()
    }

    fun observeProducts(shopId: String): Flow<List<Product>> = callbackFlow {
        val ownerId = auth.currentUser?.uid.orEmpty()
        val listener = shopRef(shopId).collection("products")
            .whereEqualTo("ownerId", ownerId)
            .addSnapshotListener { snapshot, error ->
                if (error != null) {
                    trySend(emptyList())
                    return@addSnapshotListener
                }
                val list = snapshot?.documents.orEmpty().mapNotNull { doc ->
                    try {
                        val unitStr = ProductUnit.normalize(doc.readStr("unit"))
                        Product(
                            id = doc.id,
                            shopId = doc.readStr("shopId").ifBlank { shopId },
                            name = doc.readStr("name"),
                            brand = doc.readStr("brand"),
                            categoryName = doc.readStr("categoryName").ifBlank { "General" },
                            barcode = doc.readStr("barcode"),
                            sku = doc.readStr("sku"),
                            unit = unitStr,
                            isLooseItem = unitStr in setOf("KG", "G", "Litre", "ML"),
                            mrpPaise = doc.readLong("mrpPaise"),
                            sellingPricePaise = doc.readLong("sellingPricePaise"),
                            purchasePricePaise = doc.readLong("purchasePricePaise"),
                            gstRate = doc.readDouble("gstRate"),
                            hsnCode = doc.readStr("hsn", "hsnCode"),
                            stockQuantity = doc.readDouble("currentStock", "stockQuantity"),
                            minStockAlert = doc.readDouble("minStock", "minStockAlert").let { if (it <= 0.0) 5.0 else it },
                            expiryDate = doc.readStr("expiryDate"),
                            imageUrl = doc.readStr("imageUrl"),
                            isActive = true,
                            createdAt = doc.readTimestampMs("createdAt"),
                            updatedAt = doc.readTimestampMs("updatedAt")
                        )
                    } catch (_: Exception) {
                        null
                    }
                }.sortedBy { it.name.lowercase(Locale.US) }
                trySend(list)
            }
        awaitClose { listener.remove() }
    }

    suspend fun saveProduct(shopId: String, product: Product): Product {
        val ownerId = requireUid()
        val isCreate = product.id.isBlank()
        val docRef = if (isCreate) shopRef(shopId).collection("products").document()
        else shopRef(shopId).collection("products").document(product.id)

        val normalizedUnit = ProductUnit.normalize(product.unit)
        val safeCategory = product.categoryName.trim().ifBlank { "General" }.take(60)
        val safeMinStock = max(0.0, product.minStockAlert)
        val safeStock = max(0.0, product.stockQuantity)
        val safeMrp = max(product.mrpPaise, product.sellingPricePaise)
        val serverNow = FieldValue.serverTimestamp()

        if (isCreate) {
            val payload = hashMapOf<String, Any>(
                "shopId" to shopId,
                "ownerId" to ownerId,
                "name" to product.name.trim().take(140),
                "categoryName" to safeCategory,
                "purchasePricePaise" to max(0L, product.purchasePricePaise),
                "sellingPricePaise" to max(0L, product.sellingPricePaise),
                "mrpPaise" to max(0L, safeMrp),
                "unit" to normalizedUnit,
                "currentStock" to safeStock,
                "minStock" to safeMinStock,
                "gstRate" to product.gstRate.coerceIn(0.0, 28.0),
                "createdAt" to serverNow,
                "updatedAt" to serverNow
            )
            if (product.barcode.isNotBlank()) payload["barcode"] = product.barcode.trim().take(64)
            if (product.sku.isNotBlank()) payload["sku"] = product.sku.trim().take(64)
            if (product.brand.isNotBlank()) payload["brand"] = product.brand.trim().take(80)
            if (product.hsnCode.isNotBlank()) payload["hsn"] = product.hsnCode.trim().take(20)
            if (product.expiryDate.isNotBlank()) payload["expiryDate"] = product.expiryDate.trim().take(20)
            if (product.imageUrl.isNotBlank()) payload["imageUrl"] = product.imageUrl.trim().take(500)
            docRef.set(payload).await()
        } else {
            val updates = hashMapOf<String, Any>(
                "name" to product.name.trim().take(140),
                "categoryName" to safeCategory,
                "purchasePricePaise" to max(0L, product.purchasePricePaise),
                "sellingPricePaise" to max(0L, product.sellingPricePaise),
                "mrpPaise" to max(0L, safeMrp),
                "unit" to normalizedUnit,
                "currentStock" to safeStock,
                "minStock" to safeMinStock,
                "gstRate" to product.gstRate.coerceIn(0.0, 28.0),
                "barcode" to product.barcode.trim().take(64),
                "sku" to product.sku.trim().take(64),
                "brand" to product.brand.trim().take(80),
                "hsn" to product.hsnCode.trim().take(20),
                "expiryDate" to product.expiryDate.trim().take(20),
                "imageUrl" to product.imageUrl.trim().take(500),
                "updatedAt" to serverNow
            )
            docRef.update(updates).await()
        }

        return product.copy(
            id = docRef.id,
            shopId = shopId,
            categoryName = safeCategory,
            unit = normalizedUnit,
            mrpPaise = safeMrp,
            stockQuantity = safeStock,
            minStockAlert = safeMinStock,
            updatedAt = System.currentTimeMillis()
        )
    }

    suspend fun deleteProduct(shopId: String, productId: String) {
        shopRef(shopId).collection("products").document(productId).delete().await()
    }

    fun observeCustomers(shopId: String): Flow<List<Customer>> = callbackFlow {
        val ownerId = auth.currentUser?.uid.orEmpty()
        val listener = shopRef(shopId).collection("customers")
            .whereEqualTo("ownerId", ownerId)
            .addSnapshotListener { snapshot, error ->
                if (error != null) {
                    trySend(emptyList())
                    return@addSnapshotListener
                }
                val list = snapshot?.documents.orEmpty().mapNotNull { doc ->
                    try {
                        Customer(
                            id = doc.id,
                            shopId = doc.readStr("shopId").ifBlank { shopId },
                            name = doc.readStr("name"),
                            phone = doc.readStr("phone"),
                            address = doc.readStr("address"),
                            balancePaise = doc.readLong("outstandingPaise", "balancePaise"),
                            totalPurchasesPaise = doc.readLong("totalPurchasesPaise"),
                            totalPaidPaise = doc.readLong("totalPaidPaise"),
                            totalBills = doc.readLong("totalBills"),
                            createdAt = doc.readTimestampMs("createdAt"),
                            updatedAt = doc.readTimestampMs("updatedAt")
                        )
                    } catch (_: Exception) {
                        null
                    }
                }.sortedBy { it.name.lowercase(Locale.US) }
                trySend(list)
            }
        awaitClose { listener.remove() }
    }

    suspend fun saveCustomer(shopId: String, customer: Customer): Customer {
        val ownerId = requireUid()
        val isCreate = customer.id.isBlank()
        val docRef = if (isCreate) shopRef(shopId).collection("customers").document()
        else shopRef(shopId).collection("customers").document(customer.id)

        val serverNow = FieldValue.serverTimestamp()
        if (isCreate) {
            val payload = hashMapOf<String, Any>(
                "shopId" to shopId,
                "ownerId" to ownerId,
                "name" to customer.name.trim().take(120),
                "outstandingPaise" to max(0L, customer.balancePaise),
                "totalPurchasesPaise" to max(0L, customer.totalPurchasesPaise),
                "totalBills" to max(0L, customer.totalBills),
                "createdAt" to serverNow,
                "updatedAt" to serverNow
            )
            if (customer.phone.isNotBlank()) payload["phone"] = customer.phone.trim().take(20)
            if (customer.address.isNotBlank()) payload["address"] = customer.address.trim().take(300)
            docRef.set(payload).await()
        } else {
            docRef.update(
                mapOf(
                    "name" to customer.name.trim().take(120),
                    "phone" to customer.phone.trim().take(20),
                    "address" to customer.address.trim().take(300),
                    "updatedAt" to serverNow
                )
            ).await()
        }
        return customer.copy(id = docRef.id, shopId = shopId, updatedAt = System.currentTimeMillis())
    }

    fun observeInvoices(shopId: String): Flow<List<Invoice>> = callbackFlow {
        val ownerId = auth.currentUser?.uid.orEmpty()
        val listener = shopRef(shopId).collection("invoices")
            .whereEqualTo("ownerId", ownerId)
            .limit(200)
            .addSnapshotListener { snapshot, error ->
                if (error != null) {
                    trySend(emptyList())
                    return@addSnapshotListener
                }
                val list = snapshot?.documents.orEmpty().mapNotNull { doc ->
                    try {
                        @Suppress("UNCHECKED_CAST")
                        val rawItems = (doc.get("items") as? List<Map<String, Any?>>).orEmpty()
                        val parsedItems = rawItems.map { m ->
                            InvoiceItem(
                                productId = m["productId"]?.toString().orEmpty(),
                                productName = m["productName"]?.toString().orEmpty(),
                                unit = ProductUnit.normalize(m["unit"]?.toString()),
                                quantity = (m["quantity"] as? Number)?.toDouble() ?: 0.0,
                                unitPricePaise = (m["unitPricePaise"] as? Number)?.toLong() ?: 0L,
                                purchasePricePaise = (m["purchasePricePaise"] as? Number)?.toLong() ?: 0L,
                                discountPaise = (m["discountPaise"] as? Number)?.toLong() ?: 0L,
                                gstRate = (m["gstRate"] as? Number)?.toDouble() ?: 0.0,
                                taxableAmountPaise = (m["taxableAmountPaise"] as? Number)?.toLong() ?: 0L,
                                cgstPaise = (m["cgstPaise"] as? Number)?.toLong() ?: 0L,
                                sgstPaise = (m["sgstPaise"] as? Number)?.toLong() ?: 0L,
                                igstPaise = (m["igstPaise"] as? Number)?.toLong() ?: 0L,
                                totalTaxPaise = (m["totalTaxPaise"] as? Number)?.toLong() ?: 0L,
                                lineTotalPaise = (m["lineTotalPaise"] as? Number)?.toLong() ?: 0L
                            )
                        }
                        Invoice(
                            id = doc.id,
                            shopId = doc.readStr("shopId").ifBlank { shopId },
                            invoiceNumber = doc.readStr("invoiceNumber"),
                            invoiceSequence = doc.readLong("invoiceSequence"),
                            dateKey = doc.readStr("dateKey"),
                            customerId = doc.readStr("customerId"),
                            customerName = doc.readStr("customerName").ifBlank { "Walk-in Customer" },
                            customerPhone = doc.readStr("customerPhone"),
                            items = parsedItems,
                            totalItemCount = doc.readDouble("itemCount", "totalItemCount"),
                            subtotalPaise = doc.readLong("subtotalPaise"),
                            discountPaise = doc.readLong("overallDiscountPaise", "discountPaise") + doc.readLong("itemDiscountPaise"),
                            taxableAmountPaise = doc.readLong("taxablePaise", "taxableAmountPaise"),
                            cgstPaise = doc.readLong("cgstPaise"),
                            sgstPaise = doc.readLong("sgstPaise"),
                            igstPaise = doc.readLong("igstPaise"),
                            totalTaxPaise = doc.readLong("totalGstPaise", "totalTaxPaise"),
                            grandTotalPaise = doc.readLong("grandTotalPaise"),
                            estimatedCostPaise = doc.readLong("estimatedCostPaise"),
                            estimatedProfitPaise = doc.readLong("estimatedProfitPaise"),
                            paymentMethod = doc.readStr("paymentMode", "paymentMethod").uppercase(Locale.US),
                            paymentStatus = doc.readStr("status", "paymentStatus").uppercase(Locale.US),
                            paidAmountPaise = doc.readLong("paidPaise", "paidAmountPaise"),
                            dueAmountPaise = doc.readLong("balanceDuePaise", "dueAmountPaise"),
                            cashAmountPaise = doc.readLong("cashPaidPaise", "cashAmountPaise"),
                            upiAmountPaise = doc.readLong("upiPaidPaise", "upiAmountPaise"),
                            creditAmountPaise = doc.readLong("creditPaise", "creditAmountPaise"),
                            otherAmountPaise = doc.readLong("otherPaidPaise", "otherAmountPaise"),
                            upiReferenceId = doc.readStr("upiRef", "upiReferenceId"),
                            status = doc.readStr("status").ifBlank { "paid" }.lowercase(Locale.US),
                            createdAt = doc.readTimestampMs("createdAt")
                        )
                    } catch (_: Exception) {
                        null
                    }
                }.sortedByDescending { it.createdAt }
                trySend(list)
            }
        awaitClose { listener.remove() }
    }

    fun observeMovements(shopId: String): Flow<List<InventoryMovement>> = callbackFlow {
        val ownerId = auth.currentUser?.uid.orEmpty()
        val listener = shopRef(shopId).collection("inventory_movements")
            .whereEqualTo("ownerId", ownerId)
            .limit(150)
            .addSnapshotListener { snapshot, error ->
                if (error != null) {
                    trySend(emptyList())
                    return@addSnapshotListener
                }
                val list = snapshot?.documents.orEmpty().mapNotNull { doc ->
                    try {
                        InventoryMovement(
                            id = doc.id,
                            shopId = doc.readStr("shopId").ifBlank { shopId },
                            productId = doc.readStr("productId"),
                            productName = doc.readStr("productName"),
                            type = doc.readStr("type").ifBlank { "sale" },
                            quantityDelta = doc.readDouble("quantityDelta"),
                            previousStock = doc.readDouble("previousStock"),
                            newStock = doc.readDouble("newStock"),
                            referenceId = doc.readStr("referenceId"),
                            reason = doc.readStr("notes", "reason"),
                            createdAt = doc.readTimestampMs("createdAt")
                        )
                    } catch (_: Exception) {
                        null
                    }
                }.sortedByDescending { it.createdAt }
                trySend(list)
            }
        awaitClose { listener.remove() }
    }

    fun observeExpenses(shopId: String): Flow<List<Expense>> = callbackFlow {
        val ownerId = auth.currentUser?.uid.orEmpty()
        val listener = shopRef(shopId).collection("expenses")
            .whereEqualTo("ownerId", ownerId)
            .addSnapshotListener { snapshot, error ->
                if (error != null) {
                    trySend(emptyList())
                    return@addSnapshotListener
                }
                val list = snapshot?.documents.orEmpty().mapNotNull { doc ->
                    try {
                        Expense(
                            id = doc.id,
                            shopId = doc.readStr("shopId").ifBlank { shopId },
                            category = doc.readStr("category").ifBlank { "General" },
                            title = doc.readStr("name", "title"),
                            amountPaise = doc.readLong("amountPaise"),
                            paymentMethod = doc.readStr("paymentMethod").ifBlank { "cash" },
                            dateKey = doc.readStr("dateKey"),
                            notes = doc.readStr("notes"),
                            createdAt = doc.readTimestampMs("createdAt")
                        )
                    } catch (_: Exception) {
                        null
                    }
                }.sortedByDescending { it.createdAt }
                trySend(list)
            }
        awaitClose { listener.remove() }
    }

    suspend fun saveExpense(shopId: String, expense: Expense) {
        val ownerId = requireUid()
        val docRef = if (expense.id.isBlank()) shopRef(shopId).collection("expenses").document()
        else shopRef(shopId).collection("expenses").document(expense.id)

        val serverNow = FieldValue.serverTimestamp()
        val safeMethod = when (expense.paymentMethod.lowercase(Locale.US)) {
            "cash", "upi", "bank", "other" -> expense.paymentMethod.lowercase(Locale.US)
            else -> "cash"
        }
        val payload = hashMapOf<String, Any>(
            "shopId" to shopId,
            "ownerId" to ownerId,
            "name" to expense.title.trim().take(140),
            "category" to expense.category.trim().ifBlank { "General" }.take(60),
            "amountPaise" to max(1L, expense.amountPaise),
            "dateKey" to expense.dateKey.ifBlank { BillingCalculator.todayDateKey() },
            "paymentMethod" to safeMethod,
            "createdAt" to serverNow,
            "updatedAt" to serverNow
        )
        if (expense.notes.isNotBlank()) payload["notes"] = expense.notes.trim().take(300)
        docRef.set(payload).await()
    }

    /**
     * Atomic Firestore Transaction strictly aligned with deployed firestore.rules.
     */
    suspend fun finalizeSaleTransaction(shopId: String, draftInvoice: Invoice): Invoice {
        val ownerId = requireUid()
        val shopDoc = shopRef(shopId)
        val invoiceId = draftInvoice.id.ifEmpty { shopDoc.collection("invoices").document().id }
        val serverNow = FieldValue.serverTimestamp()
        val nowHour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
        val safeDateKey = draftInvoice.dateKey.ifEmpty { BillingCalculator.todayDateKey() }

        return db.runTransaction { tx ->
            val shopSnap = tx.get(shopDoc)
            val currentCounter = shopSnap.getLong("invoiceCounter") ?: 0L
            val prefix = shopSnap.getString("invoicePrefix") ?: "INV"
            val nextSeq = currentCounter + 1L
            val invoiceNumber = BillingCalculator.formatInvoiceNumber(prefix, nextSeq)

            val productSnaps = draftInvoice.items.map { item ->
                val ref = shopDoc.collection("products").document(item.productId)
                Triple(item, ref, tx.get(ref))
            }

            val customerSnap = if (draftInvoice.customerId.isNotBlank()) {
                val cRef = shopDoc.collection("customers").document(draftInvoice.customerId)
                cRef to tx.get(cRef)
            } else null

            val normalizedStatus = when (draftInvoice.paymentStatus.lowercase(Locale.US)) {
                "paid" -> "paid"
                "partial" -> "partial"
                else -> "unpaid"
            }
            val normalizedMode = when (draftInvoice.paymentMethod.lowercase(Locale.US)) {
                "cash" -> "cash"
                "upi" -> "upi"
                "credit" -> "credit"
                "split" -> "split"
                else -> "other"
            }

            // 1. Update shop invoice counter
            tx.update(
                shopDoc,
                mapOf(
                    "invoiceCounter" to nextSeq,
                    "updatedAt" to serverNow
                )
            )

            // 2. Deduct stock & record audit movements
            productSnaps.forEach { (item, ref, snap) ->
                if (snap.exists()) {
                    val prevStock = (snap.get("currentStock") as? Number)?.toDouble()
                        ?: (snap.get("stockQuantity") as? Number)?.toDouble()
                        ?: 0.0
                    val newStock = max(0.0, prevStock - item.quantity)
                    tx.update(
                        ref,
                        mapOf(
                            "currentStock" to newStock,
                            "updatedAt" to serverNow
                        )
                    )

                    val movRef = shopDoc.collection("inventory_movements").document()
                    tx.set(
                        movRef,
                        mapOf(
                            "shopId" to shopId,
                            "ownerId" to ownerId,
                            "productId" to item.productId,
                            "productName" to item.productName.take(140),
                            "type" to "sale",
                            "quantityDelta" to -item.quantity,
                            "previousStock" to prevStock,
                            "newStock" to newStock,
                            "unit" to ProductUnit.normalize(item.unit),
                            "referenceId" to invoiceNumber,
                            "notes" to "POS Sale $invoiceNumber",
                            "dateKey" to safeDateKey,
                            "createdAt" to serverNow
                        )
                    )
                }
            }

            // 3. Write invoice document conforming strictly to isValidInvoice()
            val itemMaps = draftInvoice.items.map { item ->
                mapOf(
                    "productId" to item.productId,
                    "productName" to item.productName,
                    "unit" to ProductUnit.normalize(item.unit),
                    "quantity" to item.quantity,
                    "unitPricePaise" to item.unitPricePaise,
                    "purchasePricePaise" to item.purchasePricePaise,
                    "discountPaise" to item.discountPaise,
                    "gstRate" to item.gstRate,
                    "taxableAmountPaise" to item.taxableAmountPaise,
                    "cgstPaise" to item.cgstPaise,
                    "sgstPaise" to item.sgstPaise,
                    "igstPaise" to item.igstPaise,
                    "totalTaxPaise" to item.totalTaxPaise,
                    "lineTotalPaise" to item.lineTotalPaise
                )
            }

            val invoicePayload = hashMapOf<String, Any>(
                "shopId" to shopId,
                "ownerId" to ownerId,
                "invoiceNumber" to invoiceNumber,
                "dateKey" to safeDateKey,
                "hour" to nowHour,
                "customerName" to draftInvoice.customerName.ifBlank { "Walk-in Customer" }.take(120),
                "status" to normalizedStatus,
                "items" to itemMaps,
                "itemCount" to draftInvoice.totalItemCount,
                "subtotalPaise" to draftInvoice.subtotalPaise,
                "itemDiscountPaise" to 0L,
                "overallDiscountPaise" to draftInvoice.discountPaise,
                "taxablePaise" to draftInvoice.taxableAmountPaise,
                "cgstPaise" to draftInvoice.cgstPaise,
                "sgstPaise" to draftInvoice.sgstPaise,
                "igstPaise" to draftInvoice.igstPaise,
                "totalGstPaise" to draftInvoice.totalTaxPaise,
                "grandTotalPaise" to draftInvoice.grandTotalPaise,
                "paidPaise" to draftInvoice.paidAmountPaise,
                "balanceDuePaise" to draftInvoice.dueAmountPaise,
                "estimatedCostPaise" to draftInvoice.estimatedCostPaise,
                "estimatedProfitPaise" to draftInvoice.estimatedProfitPaise,
                "paymentMode" to normalizedMode,
                "cashPaidPaise" to draftInvoice.cashAmountPaise,
                "upiPaidPaise" to draftInvoice.upiAmountPaise,
                "creditPaise" to draftInvoice.creditAmountPaise,
                "otherPaidPaise" to draftInvoice.otherAmountPaise,
                "isInterstate" to (draftInvoice.igstPaise > 0L),
                "createdAt" to serverNow,
                "updatedAt" to serverNow
            )
            if (draftInvoice.customerId.isNotBlank()) invoicePayload["customerId"] = draftInvoice.customerId
            if (draftInvoice.customerPhone.isNotBlank()) invoicePayload["customerPhone"] = draftInvoice.customerPhone.take(20)
            if (draftInvoice.upiReferenceId.isNotBlank()) invoicePayload["upiRef"] = draftInvoice.upiReferenceId.take(80)

            tx.set(shopDoc.collection("invoices").document(invoiceId), invoicePayload)

            // 4. Write separate append-only payment records
            if (draftInvoice.cashAmountPaise > 0L) {
                val pRef = shopDoc.collection("payments").document()
                val pMap = hashMapOf<String, Any>(
                    "shopId" to shopId,
                    "ownerId" to ownerId,
                    "invoiceId" to invoiceId,
                    "invoiceNumber" to invoiceNumber,
                    "customerName" to draftInvoice.customerName.ifBlank { "Walk-in Customer" }.take(120),
                    "amountPaise" to draftInvoice.cashAmountPaise,
                    "mode" to "cash",
                    "status" to "confirmed",
                    "dateKey" to safeDateKey,
                    "createdAt" to serverNow
                )
                if (draftInvoice.customerId.isNotBlank()) pMap["customerId"] = draftInvoice.customerId
                tx.set(pRef, pMap)
            }
            if (draftInvoice.upiAmountPaise > 0L) {
                val pRef = shopDoc.collection("payments").document()
                val pMap = hashMapOf<String, Any>(
                    "shopId" to shopId,
                    "ownerId" to ownerId,
                    "invoiceId" to invoiceId,
                    "invoiceNumber" to invoiceNumber,
                    "customerName" to draftInvoice.customerName.ifBlank { "Walk-in Customer" }.take(120),
                    "amountPaise" to draftInvoice.upiAmountPaise,
                    "mode" to "upi",
                    "status" to "manual_upi_confirmed",
                    "dateKey" to safeDateKey,
                    "createdAt" to serverNow
                )
                if (draftInvoice.customerId.isNotBlank()) pMap["customerId"] = draftInvoice.customerId
                if (draftInvoice.upiReferenceId.isNotBlank()) pMap["reference"] = draftInvoice.upiReferenceId.take(80)
                tx.set(pRef, pMap)
            }

            // 5. Update customer Udhaar balance conforming to isValidCustomer()
            customerSnap?.let { (cRef, snap) ->
                if (snap.exists()) {
                    tx.update(
                        cRef,
                        mapOf(
                            "outstandingPaise" to FieldValue.increment(draftInvoice.dueAmountPaise),
                            "totalPurchasesPaise" to FieldValue.increment(draftInvoice.grandTotalPaise),
                            "totalBills" to FieldValue.increment(1L),
                            "updatedAt" to serverNow
                        )
                    )
                }
            }

            draftInvoice.copy(
                id = invoiceId,
                shopId = shopId,
                invoiceNumber = invoiceNumber,
                invoiceSequence = nextSeq,
                dateKey = safeDateKey,
                status = normalizedStatus,
                createdAt = System.currentTimeMillis()
            )
        }.await()
    }

    suspend fun collectUdhaarPayment(
        shopId: String,
        customerId: String,
        customerName: String,
        amountPaise: Long,
        method: String
    ) {
        val ownerId = requireUid()
        val shopDoc = shopRef(shopId)
        val serverNow = FieldValue.serverTimestamp()
        val safeDateKey = BillingCalculator.todayDateKey()
        val safeMethod = if (method.equals("UPI", ignoreCase = true)) "upi" else "cash"

        db.runTransaction { tx ->
            val cRef = shopDoc.collection("customers").document(customerId)
            val snap = tx.get(cRef)
            val currentBal = (snap.get("outstandingPaise") as? Number)?.toLong()
                ?: (snap.get("balancePaise") as? Number)?.toLong()
                ?: 0L
            val nextBal = max(0L, currentBal - amountPaise)
            tx.update(
                cRef,
                mapOf(
                    "outstandingPaise" to nextBal,
                    "updatedAt" to serverNow
                )
            )
            val pRef = shopDoc.collection("payments").document()
            tx.set(
                pRef,
                mapOf(
                    "shopId" to shopId,
                    "ownerId" to ownerId,
                    "customerId" to customerId,
                    "customerName" to customerName.ifBlank { "Customer" }.take(120),
                    "amountPaise" to max(1L, amountPaise),
                    "mode" to safeMethod,
                    "status" to if (safeMethod == "upi") "manual_upi_confirmed" else "confirmed",
                    "notes" to "Udhaar collection",
                    "dateKey" to safeDateKey,
                    "createdAt" to serverNow
                )
            )
        }.await()
    }
}

package com.smartdukaan.app.database

import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.RoomDatabase
import kotlinx.coroutines.flow.Flow

@Entity(tableName = "products")
data class ProductEntity(
    @PrimaryKey val id: String,
    val shopId: String,
    val name: String,
    val brand: String,
    val categoryName: String,
    val barcode: String,
    val unit: String,
    val isLooseItem: Boolean,
    val mrpPaise: Long,
    val sellingPricePaise: Long,
    val purchasePricePaise: Long,
    val gstRate: Double,
    val stockQuantity: Double,
    val minStockAlert: Double,
    val expiryDate: String,
    val imageUrl: String,
    val updatedAt: Long
)

@Entity(tableName = "customers")
data class CustomerEntity(
    @PrimaryKey val id: String,
    val shopId: String,
    val name: String,
    val phone: String,
    val address: String,
    val balancePaise: Long,
    val totalPurchasesPaise: Long,
    val totalPaidPaise: Long,
    val updatedAt: Long
)

@Entity(tableName = "invoices")
data class InvoiceEntity(
    @PrimaryKey val id: String,
    val shopId: String,
    val invoiceNumber: String,
    val dateKey: String,
    val customerName: String,
    val grandTotalPaise: Long,
    val estimatedProfitPaise: Long,
    val paymentMethod: String,
    val paymentStatus: String,
    val cashAmountPaise: Long,
    val upiAmountPaise: Long,
    val creditAmountPaise: Long,
    val status: String,
    val createdAt: Long
)

@Entity(tableName = "pending_sync_ops")
data class PendingSyncEntity(
    @PrimaryKey val opId: String,
    val shopId: String,
    val entityType: String,
    val payloadJson: String,
    val createdAt: Long
)

@Dao
interface ProductDao {
    @Query("SELECT * FROM products WHERE shopId = :shopId ORDER BY name ASC")
    fun observeProducts(shopId: String): Flow<List<ProductEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(items: List<ProductEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(item: ProductEntity)

    @Query("DELETE FROM products WHERE id = :id")
    suspend fun deleteById(id: String)
}

@Dao
interface CustomerDao {
    @Query("SELECT * FROM customers WHERE shopId = :shopId ORDER BY name ASC")
    fun observeCustomers(shopId: String): Flow<List<CustomerEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(items: List<CustomerEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(item: CustomerEntity)
}

@Dao
interface InvoiceDao {
    @Query("SELECT * FROM invoices WHERE shopId = :shopId ORDER BY createdAt DESC")
    fun observeInvoices(shopId: String): Flow<List<InvoiceEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(items: List<InvoiceEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(item: InvoiceEntity)
}

@Dao
interface PendingSyncDao {
    @Query("SELECT * FROM pending_sync_ops ORDER BY createdAt ASC")
    suspend fun getAllPending(): List<PendingSyncEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun enqueue(op: PendingSyncEntity)

    @Query("DELETE FROM pending_sync_ops WHERE opId = :opId")
    suspend fun remove(opId: String)
}

@Database(
    entities = [
        ProductEntity::class,
        CustomerEntity::class,
        InvoiceEntity::class,
        PendingSyncEntity::class
    ],
    version = 1,
    exportSchema = false
)
abstract class SmartDukaanDatabase : RoomDatabase() {
    abstract fun productDao(): ProductDao
    abstract fun customerDao(): CustomerDao
    abstract fun invoiceDao(): InvoiceDao
    abstract fun pendingSyncDao(): PendingSyncDao
}

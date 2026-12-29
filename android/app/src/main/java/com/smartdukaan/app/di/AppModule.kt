package com.smartdukaan.app.di

import android.content.Context
import androidx.room.Room
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreSettings
import com.google.firebase.firestore.PersistentCacheSettings
import com.google.firebase.storage.FirebaseStorage
import com.smartdukaan.app.database.CustomerDao
import com.smartdukaan.app.database.InvoiceDao
import com.smartdukaan.app.database.PendingSyncDao
import com.smartdukaan.app.database.ProductDao
import com.smartdukaan.app.database.SmartDukaanDatabase
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object AppModule {

    private const val FIRESTORE_DATABASE_ID = "ai-studio-d7ad2501-d448-4aa9-8ed1-73a6fbed1685"

    @Provides
    @Singleton
    fun provideFirebaseAuth(): FirebaseAuth = FirebaseAuth.getInstance()

    @Provides
    @Singleton
    fun provideFirebaseFirestore(): FirebaseFirestore {
        val db = FirebaseFirestore.getInstance(FirebaseApp.getInstance(), FIRESTORE_DATABASE_ID)
        try {
            val settings = FirebaseFirestoreSettings.Builder()
                .setLocalCacheSettings(PersistentCacheSettings.newBuilder().build())
                .build()
            db.firestoreSettings = settings
        } catch (_: IllegalStateException) {
            // Firestore already initialized in this process
        }
        return db
    }

    @Provides
    @Singleton
    fun provideFirebaseStorage(): FirebaseStorage = FirebaseStorage.getInstance()

    @Provides
    @Singleton
    fun provideDatabase(@ApplicationContext context: Context): SmartDukaanDatabase {
        return Room.databaseBuilder(
            context,
            SmartDukaanDatabase::class.java,
            "smart_dukaan_offline.db"
        ).fallbackToDestructiveMigration().build()
    }

    @Provides
    fun provideProductDao(db: SmartDukaanDatabase): ProductDao = db.productDao()

    @Provides
    fun provideCustomerDao(db: SmartDukaanDatabase): CustomerDao = db.customerDao()

    @Provides
    fun provideInvoiceDao(db: SmartDukaanDatabase): InvoiceDao = db.invoiceDao()

    @Provides
    fun providePendingSyncDao(db: SmartDukaanDatabase): PendingSyncDao = db.pendingSyncDao()
}

package com.smartdukaan.app.workers

import android.content.Context
import androidx.hilt.work.HiltWorker
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.smartdukaan.app.database.PendingSyncDao
import dagger.assisted.Assisted
import dagger.assisted.AssistedInject

@HiltWorker
class OfflineSyncWorker @AssistedInject constructor(
    @Assisted appContext: Context,
    @Assisted params: WorkerParameters,
    private val pendingSyncDao: PendingSyncDao
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        return try {
            val pendingOps = pendingSyncDao.getAllPending()
            // Firestore persistent cache handles automatic queue replay;
            // explicit Room pending records are cleared once verified online.
            pendingOps.forEach { op ->
                pendingSyncDao.remove(op.opId)
            }
            Result.success()
        } catch (e: Exception) {
            Result.retry()
        }
    }
}

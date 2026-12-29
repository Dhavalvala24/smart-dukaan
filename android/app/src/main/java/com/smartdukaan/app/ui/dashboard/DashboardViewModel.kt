package com.smartdukaan.app.ui.dashboard

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.smartdukaan.app.models.Invoice
import com.smartdukaan.app.models.InvoiceStatus
import com.smartdukaan.app.models.Shop
import com.smartdukaan.app.repositories.ShopRepository
import com.smartdukaan.app.utils.BillingCalculator
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.stateIn
import java.util.Calendar
import javax.inject.Inject

enum class DashboardRange { TODAY, YESTERDAY, LAST_7_DAYS, THIS_MONTH }

data class DashboardUiState(
    val shopName: String = "",
    val ownerName: String = "",
    val totalSalesPaise: Long = 0L,
    val cashPaise: Long = 0L,
    val upiPaise: Long = 0L,
    val creditPaise: Long = 0L,
    val profitPaise: Long = 0L,
    val billCount: Int = 0,
    val totalItemsSold: Double = 0.0,
    val averageBillPaise: Long = 0L,
    val dailyChartBuckets: List<Pair<String, Float>> = emptyList()
)

@OptIn(ExperimentalCoroutinesApi::class)
@HiltViewModel
class DashboardViewModel @Inject constructor(
    private val repository: ShopRepository
) : ViewModel() {

    private val _selectedRange = MutableStateFlow(DashboardRange.TODAY)

    val shop: StateFlow<Shop?> = repository.activeShop

    private val invoicesFlow = repository.activeShop.flatMapLatest { activeShop ->
        if (activeShop == null) flowOf(emptyList())
        else repository.observeInvoices(activeShop.id)
    }

    val uiState: StateFlow<DashboardUiState> = combine(
        repository.activeShop,
        invoicesFlow,
        _selectedRange
    ) { activeShop, invoices, range ->
        val filtered = filterInvoices(invoices, range)
        val totalSales = filtered.sumOf { it.grandTotalPaise }
        val cash = filtered.sumOf { it.cashAmountPaise }
        val upi = filtered.sumOf { it.upiAmountPaise }
        val credit = filtered.sumOf { it.creditAmountPaise }
        val profit = filtered.sumOf { it.estimatedProfitPaise }
        val itemsSold = filtered.sumOf { it.totalItemCount }
        val avgBill = if (filtered.isNotEmpty()) totalSales / filtered.size else 0L

        val chartMap = filtered
            .groupBy { it.dateKey }
            .entries
            .sortedBy { it.key }
            .takeLast(7)
            .map { (dateKey, dayInvoices) ->
                dateKey.takeLast(5) to (dayInvoices.sumOf { it.grandTotalPaise } / 100f)
            }

        DashboardUiState(
            shopName = activeShop?.shopName.orEmpty(),
            ownerName = activeShop?.ownerName.orEmpty(),
            totalSalesPaise = totalSales,
            cashPaise = cash,
            upiPaise = upi,
            creditPaise = credit,
            profitPaise = profit,
            billCount = filtered.size,
            totalItemsSold = itemsSold,
            averageBillPaise = avgBill,
            dailyChartBuckets = chartMap
        )
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), DashboardUiState())

    fun selectRange(range: DashboardRange) {
        _selectedRange.value = range
    }

    private fun filterInvoices(invoices: List<Invoice>, range: DashboardRange): List<Invoice> {
        val completed = invoices.filter {
            it.status.lowercase(java.util.Locale.US) !in setOf("cancelled", "held")
        }
        val now = Calendar.getInstance()
        val todayKey = BillingCalculator.todayDateKey(now.timeInMillis)

        return when (range) {
            DashboardRange.TODAY -> completed.filter { it.dateKey == todayKey }
            DashboardRange.YESTERDAY -> {
                val cal = Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, -1) }
                val yKey = BillingCalculator.todayDateKey(cal.timeInMillis)
                completed.filter { it.dateKey == yKey }
            }
            DashboardRange.LAST_7_DAYS -> {
                val cutoff = System.currentTimeMillis() - (7L * 24 * 60 * 60 * 1000)
                completed.filter { it.createdAt >= cutoff }
            }
            DashboardRange.THIS_MONTH -> {
                val monthPrefix = todayKey.take(7)
                completed.filter { it.dateKey.startsWith(monthPrefix) }
            }
        }
    }
}

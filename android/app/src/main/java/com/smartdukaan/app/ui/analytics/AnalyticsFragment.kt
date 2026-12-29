package com.smartdukaan.app.ui.analytics

import android.graphics.Color
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.fragment.app.Fragment
import androidx.fragment.app.viewModels
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.viewModelScope
import androidx.recyclerview.widget.LinearLayoutManager
import com.github.mikephil.charting.data.PieData
import com.github.mikephil.charting.data.PieDataSet
import com.github.mikephil.charting.data.PieEntry
import com.smartdukaan.app.adapters.SimpleRowAdapter
import com.smartdukaan.app.adapters.SimpleRowItem
import com.smartdukaan.app.databinding.FragmentAnalyticsBinding
import com.smartdukaan.app.models.Invoice
import com.smartdukaan.app.models.InvoiceStatus
import com.smartdukaan.app.repositories.ShopRepository
import com.smartdukaan.app.utils.BillingCalculator
import dagger.hilt.android.AndroidEntryPoint
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import javax.inject.Inject

@OptIn(ExperimentalCoroutinesApi::class)
@HiltViewModel
class AnalyticsViewModel @Inject constructor(
    private val repository: ShopRepository
) : ViewModel() {

    val invoices: StateFlow<List<Invoice>> = repository.activeShop.flatMapLatest { shop ->
        if (shop == null) flowOf(emptyList()) else repository.observeInvoices(shop.id)
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
}

@AndroidEntryPoint
class AnalyticsFragment : Fragment() {

    private var _binding: FragmentAnalyticsBinding? = null
    private val binding get() = _binding!!
    private val viewModel: AnalyticsViewModel by viewModels()
    private val invoiceAdapter = SimpleRowAdapter()

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?
    ): View {
        _binding = FragmentAnalyticsBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        super.onViewCreated(view, savedInstanceState)
        binding.rvInvoices.layoutManager = LinearLayoutManager(requireContext())
        binding.rvInvoices.adapter = invoiceAdapter

        viewLifecycleOwner.lifecycleScope.launch {
            viewLifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
                viewModel.invoices.collect { invoices ->
                    val completed = invoices.filter {
                        it.status.lowercase(java.util.Locale.US) !in setOf("cancelled", "held")
                    }
                    val revenue = completed.sumOf { it.grandTotalPaise }
                    val profit = completed.sumOf { it.estimatedProfitPaise }
                    val taxable = completed.sumOf { it.taxableAmountPaise }
                    val cgst = completed.sumOf { it.cgstPaise }
                    val sgst = completed.sumOf { it.sgstPaise }
                    val igst = completed.sumOf { it.igstPaise }

                    binding.tvReportRevenue.text = BillingCalculator.formatInr(revenue)
                    binding.tvReportProfit.text = BillingCalculator.formatInr(profit)
                    binding.tvGstBreakdown.text =
                        "Taxable: ${BillingCalculator.formatInr(taxable)} | CGST: ${BillingCalculator.formatInr(cgst)} | SGST: ${BillingCalculator.formatInr(sgst)} | IGST: ${BillingCalculator.formatInr(igst)}"

                    renderPaymentPie(
                        cash = completed.sumOf { it.cashAmountPaise },
                        upi = completed.sumOf { it.upiAmountPaise },
                        credit = completed.sumOf { it.creditAmountPaise }
                    )

                    invoiceAdapter.submitList(
                        completed.take(25).map { inv ->
                            SimpleRowItem(
                                id = inv.id,
                                title = "${inv.invoiceNumber} · ${inv.customerName}",
                                subtitle = "${inv.dateKey} · ${inv.paymentMethod} (${inv.paymentStatus})",
                                valueText = BillingCalculator.formatInr(inv.grandTotalPaise)
                            )
                        }
                    )
                }
            }
        }
    }

    private fun renderPaymentPie(cash: Long, upi: Long, credit: Long) {
        val entries = mutableListOf<PieEntry>()
        if (cash > 0L) entries.add(PieEntry(cash / 100f, "Cash"))
        if (upi > 0L) entries.add(PieEntry(upi / 100f, "UPI"))
        if (credit > 0L) entries.add(PieEntry(credit / 100f, "Udhaar"))

        if (entries.isEmpty()) {
            binding.piePaymentModes.clear()
            binding.piePaymentModes.setNoDataText("No completed sales yet.")
            binding.piePaymentModes.invalidate()
            return
        }

        val dataSet = PieDataSet(entries, "").apply {
            colors = listOf(
                Color.parseColor("#15803D"),
                Color.parseColor("#22C55E"),
                Color.parseColor("#D97706")
            )
            valueTextColor = Color.WHITE
            valueTextSize = 11f
        }
        binding.piePaymentModes.apply {
            data = PieData(dataSet)
            description.isEnabled = false
            centerText = "Payments"
            invalidate()
        }
    }

    override fun onDestroyView() {
        super.onDestroyView()
        _binding = null
    }
}

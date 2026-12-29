package com.smartdukaan.app.ui.dashboard

import android.graphics.Color
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.fragment.app.Fragment
import androidx.fragment.app.viewModels
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.navigation.fragment.findNavController
import com.github.mikephil.charting.data.BarData
import com.github.mikephil.charting.data.BarDataSet
import com.github.mikephil.charting.data.BarEntry
import com.github.mikephil.charting.formatter.IndexAxisValueFormatter
import com.smartdukaan.app.R
import com.smartdukaan.app.databinding.FragmentDashboardBinding
import com.smartdukaan.app.utils.BillingCalculator
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.launch

@AndroidEntryPoint
class DashboardFragment : Fragment() {

    private var _binding: FragmentDashboardBinding? = null
    private val binding get() = _binding!!
    private val viewModel: DashboardViewModel by viewModels()

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?
    ): View {
        _binding = FragmentDashboardBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        super.onViewCreated(view, savedInstanceState)

        binding.chipGroupDateFilter.setOnCheckedStateChangeListener { _, checkedIds ->
            when (checkedIds.firstOrNull()) {
                R.id.chipToday -> viewModel.selectRange(DashboardRange.TODAY)
                R.id.chipYesterday -> viewModel.selectRange(DashboardRange.YESTERDAY)
                R.id.chipLast7 -> viewModel.selectRange(DashboardRange.LAST_7_DAYS)
                R.id.chipThisMonth -> viewModel.selectRange(DashboardRange.THIS_MONTH)
            }
        }

        binding.btnQuickNewBill.setOnClickListener {
            findNavController().navigate(R.id.posBillingFragment)
        }
        binding.btnQuickInventory.setOnClickListener {
            findNavController().navigate(R.id.inventoryFragment)
        }

        viewLifecycleOwner.lifecycleScope.launch {
            viewLifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
                viewModel.uiState.collect { state ->
                    binding.tvGreeting.text = "Namaste, ${state.ownerName.ifEmpty { "Shop Owner" }} · ${BillingCalculator.todayDateKey()}"
                    binding.tvShopName.text = state.shopName.ifEmpty { getString(R.string.app_name) }
                    binding.tvTotalSales.text = BillingCalculator.formatInr(state.totalSalesPaise)
                    binding.tvSalesMeta.text = "${state.billCount} Bills · ${"%.1f".format(state.totalItemsSold)} Items · Avg ${BillingCalculator.formatInr(state.averageBillPaise)}"
                    binding.tvCashTotal.text = BillingCalculator.formatInr(state.cashPaise)
                    binding.tvUpiTotal.text = BillingCalculator.formatInr(state.upiPaise)
                    binding.tvCreditTotal.text = BillingCalculator.formatInr(state.creditPaise)
                    binding.tvProfitTotal.text = BillingCalculator.formatInr(state.profitPaise)
                    renderSalesChart(state.dailyChartBuckets)
                }
            }
        }
    }

    private fun renderSalesChart(buckets: List<Pair<String, Float>>) {
        if (buckets.isEmpty()) {
            binding.barChartSales.clear()
            binding.barChartSales.setNoDataText("No sales recorded for this period yet.")
            binding.barChartSales.invalidate()
            return
        }
        val entries = buckets.mapIndexed { index, pair -> BarEntry(index.toFloat(), pair.second) }
        val dataSet = BarDataSet(entries, "Sales (₹)").apply {
            color = Color.parseColor("#15803D")
            valueTextColor = Color.parseColor("#172033")
            valueTextSize = 10f
        }
        binding.barChartSales.apply {
            data = BarData(dataSet)
            xAxis.valueFormatter = IndexAxisValueFormatter(buckets.map { it.first })
            xAxis.granularity = 1f
            description.isEnabled = false
            axisRight.isEnabled = false
            animateY(300)
            invalidate()
        }
    }

    override fun onDestroyView() {
        super.onDestroyView()
        _binding = null
    }
}

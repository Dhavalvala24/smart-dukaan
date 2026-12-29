package com.smartdukaan.app.ui.expenses

import android.os.Bundle
import android.text.InputType
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.EditText
import android.widget.LinearLayout
import androidx.fragment.app.Fragment
import androidx.fragment.app.viewModels
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.viewModelScope
import androidx.recyclerview.widget.LinearLayoutManager
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.smartdukaan.app.adapters.SimpleRowAdapter
import com.smartdukaan.app.adapters.SimpleRowItem
import com.smartdukaan.app.databinding.FragmentExpensesBinding
import com.smartdukaan.app.models.Expense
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
class ExpensesViewModel @Inject constructor(
    private val repository: ShopRepository
) : ViewModel() {

    val expenses: StateFlow<List<Expense>> = repository.activeShop.flatMapLatest { shop ->
        if (shop == null) flowOf(emptyList()) else repository.observeExpenses(shop.id)
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    fun addExpense(title: String, category: String, amountPaise: Long, onError: (String) -> Unit = {}) {
        val shopId = repository.activeShop.value?.id
        if (shopId == null) {
            onError("Shop not loaded yet. Please try again.")
            return
        }
        viewModelScope.launch {
            try {
                repository.saveExpense(
                    shopId,
                    Expense(
                        shopId = shopId,
                        title = title.trim(),
                        category = category.trim().ifEmpty { "General" },
                        amountPaise = amountPaise,
                        dateKey = BillingCalculator.todayDateKey()
                    )
                )
            } catch (e: Exception) {
                onError(e.localizedMessage ?: "Failed to record expense")
            }
        }
    }
}

@AndroidEntryPoint
class ExpensesFragment : Fragment() {

    private var _binding: FragmentExpensesBinding? = null
    private val binding get() = _binding!!
    private val viewModel: ExpensesViewModel by viewModels()
    private val adapter = SimpleRowAdapter()

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?
    ): View {
        _binding = FragmentExpensesBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        super.onViewCreated(view, savedInstanceState)
        binding.rvExpenses.layoutManager = LinearLayoutManager(requireContext())
        binding.rvExpenses.adapter = adapter

        binding.fabAddExpense.setOnClickListener { showAddExpenseDialog() }

        viewLifecycleOwner.lifecycleScope.launch {
            viewLifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
                viewModel.expenses.collect { list ->
                    val total = list.sumOf { it.amountPaise }
                    binding.tvTotalExpenses.text = "Total Expenses: ${BillingCalculator.formatInr(total)}"
                    binding.tvEmptyExpenses.visibility = if (list.isEmpty()) View.VISIBLE else View.GONE
                    adapter.submitList(
                        list.map { exp ->
                            SimpleRowItem(
                                id = exp.id,
                                title = exp.title,
                                subtitle = "${exp.category} · ${exp.dateKey}",
                                valueText = BillingCalculator.formatInr(exp.amountPaise)
                            )
                        }
                    )
                }
            }
        }
    }

    private fun showAddExpenseDialog() {
        val ctx = requireContext()
        val container = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 24, 48, 12)
        }
        val etTitle = EditText(ctx).apply { hint = "Expense Title (e.g. Shop Rent)" }
        val etCategory = EditText(ctx).apply { hint = "Category (Rent, Electricity, Staff, Transport)" }
        val etAmount = EditText(ctx).apply {
            hint = "Amount (₹)"
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
        }
        container.addView(etTitle)
        container.addView(etCategory)
        container.addView(etAmount)

        MaterialAlertDialogBuilder(ctx)
            .setTitle("Record Expense")
            .setView(container)
            .setPositiveButton("Save") { _, _ ->
                val title = etTitle.text.toString().trim()
                val paise = BillingCalculator.rupeesToPaise(etAmount.text.toString().toDoubleOrNull() ?: 0.0)
                if (title.isNotEmpty() && paise > 0L) {
                    viewModel.addExpense(title, etCategory.text.toString(), paise) { err ->
                        context?.let { android.widget.Toast.makeText(it, err, android.widget.Toast.LENGTH_LONG).show() }
                    }
                }
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    override fun onDestroyView() {
        super.onDestroyView()
        _binding = null
    }
}

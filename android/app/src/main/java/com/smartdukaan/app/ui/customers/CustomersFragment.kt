package com.smartdukaan.app.ui.customers

import android.os.Bundle
import android.text.InputType
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.Toast
import androidx.fragment.app.Fragment
import androidx.fragment.app.viewModels
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.recyclerview.widget.LinearLayoutManager
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.smartdukaan.app.databinding.FragmentCustomersBinding
import com.smartdukaan.app.models.Customer
import com.smartdukaan.app.utils.BillingCalculator
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.launch

@AndroidEntryPoint
class CustomersFragment : Fragment() {

    private var _binding: FragmentCustomersBinding? = null
    private val binding get() = _binding!!
    private val viewModel: CustomersViewModel by viewModels()

    private lateinit var adapter: CustomerAdapter

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?
    ): View {
        _binding = FragmentCustomersBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        super.onViewCreated(view, savedInstanceState)

        adapter = CustomerAdapter { customer -> showCollectUdhaarDialog(customer) }
        binding.rvCustomers.layoutManager = LinearLayoutManager(requireContext())
        binding.rvCustomers.adapter = adapter

        binding.fabAddCustomer.setOnClickListener { showAddCustomerDialog() }

        viewLifecycleOwner.lifecycleScope.launch {
            viewLifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
                viewModel.customers.collect { list ->
                    adapter.submitList(list)
                    val totalUdhaar = list.sumOf { it.balancePaise }
                    binding.tvTotalUdhaar.text = "Total Udhaar: ${BillingCalculator.formatInr(totalUdhaar)}"
                    binding.tvEmptyCustomers.visibility = if (list.isEmpty()) View.VISIBLE else View.GONE
                }
            }
        }
    }

    private fun showAddCustomerDialog() {
        val ctx = requireContext()
        val container = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 24, 48, 12)
        }
        val etName = EditText(ctx).apply { hint = "Customer Name *" }
        val etPhone = EditText(ctx).apply {
            hint = "Mobile Number"
            inputType = InputType.TYPE_CLASS_PHONE
        }
        val etAddress = EditText(ctx).apply { hint = "Address (Optional)" }
        container.addView(etName)
        container.addView(etPhone)
        container.addView(etAddress)

        MaterialAlertDialogBuilder(ctx)
            .setTitle("Add Customer")
            .setView(container)
            .setPositiveButton("Save") { _, _ ->
                val name = etName.text.toString().trim()
                if (name.isNotEmpty()) {
                    viewModel.saveCustomer(name, etPhone.text.toString(), etAddress.text.toString()) { err ->
                        context?.let { Toast.makeText(it, err, Toast.LENGTH_LONG).show() }
                    }
                }
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun showCollectUdhaarDialog(customer: Customer) {
        if (customer.balancePaise <= 0L) {
            Toast.makeText(requireContext(), "${customer.name} has no pending Udhaar", Toast.LENGTH_SHORT).show()
            return
        }
        val etAmount = EditText(requireContext()).apply {
            hint = "Amount received (₹)"
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
            setText("%.2f".format(customer.balancePaise / 100.0))
        }
        MaterialAlertDialogBuilder(requireContext())
            .setTitle("Collect Udhaar · ${customer.name}")
            .setMessage("Pending Balance: ${BillingCalculator.formatInr(customer.balancePaise)}")
            .setView(etAmount)
            .setPositiveButton("Received Cash") { _, _ ->
                val paise = BillingCalculator.rupeesToPaise(etAmount.text.toString().toDoubleOrNull() ?: 0.0)
                if (paise > 0L) {
                    viewModel.collectUdhaar(customer, paise, "CASH") { err ->
                        context?.let { Toast.makeText(it, err, Toast.LENGTH_LONG).show() }
                    }
                }
            }
            .setNeutralButton("Received UPI") { _, _ ->
                val paise = BillingCalculator.rupeesToPaise(etAmount.text.toString().toDoubleOrNull() ?: 0.0)
                if (paise > 0L) {
                    viewModel.collectUdhaar(customer, paise, "UPI") { err ->
                        context?.let { Toast.makeText(it, err, Toast.LENGTH_LONG).show() }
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

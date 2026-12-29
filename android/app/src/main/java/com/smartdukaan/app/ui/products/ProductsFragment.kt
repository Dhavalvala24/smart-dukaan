package com.smartdukaan.app.ui.products

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ArrayAdapter
import android.widget.Toast
import androidx.fragment.app.Fragment
import androidx.fragment.app.viewModels
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.recyclerview.widget.LinearLayoutManager
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.smartdukaan.app.databinding.DialogAddProductBinding
import com.smartdukaan.app.databinding.FragmentProductsBinding
import com.smartdukaan.app.models.Product
import com.smartdukaan.app.models.ProductUnit
import com.smartdukaan.app.utils.BillingCalculator
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.launch

@AndroidEntryPoint
class ProductsFragment : Fragment() {

    private var _binding: FragmentProductsBinding? = null
    private val binding get() = _binding!!
    private val viewModel: ProductsViewModel by viewModels()

    private lateinit var adapter: ProductAdapter

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?
    ): View {
        _binding = FragmentProductsBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        super.onViewCreated(view, savedInstanceState)

        adapter = ProductAdapter { product -> showProductDialog(product) }
        binding.rvProducts.layoutManager = LinearLayoutManager(requireContext())
        binding.rvProducts.adapter = adapter

        binding.fabAddProduct.setOnClickListener { showProductDialog(null) }

        viewLifecycleOwner.lifecycleScope.launch {
            viewLifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
                viewModel.products.collect { list ->
                    adapter.submitList(list)
                    binding.tvEmptyProducts.visibility = if (list.isEmpty()) View.VISIBLE else View.GONE
                }
            }
        }
    }

    private fun showProductDialog(existing: Product?) {
        val dlgBinding = DialogAddProductBinding.inflate(layoutInflater)
        val unitLabels = ProductUnit.values().map { it.label }
        dlgBinding.spinnerProdUnit.adapter = ArrayAdapter(
            requireContext(),
            android.R.layout.simple_spinner_dropdown_item,
            unitLabels
        )

        if (existing != null) {
            dlgBinding.etProdName.setText(existing.name)
            dlgBinding.etProdCategory.setText(existing.categoryName)
            dlgBinding.etProdBarcode.setText(existing.barcode)
            dlgBinding.etProdSellingPrice.setText("%.2f".format(existing.sellingPricePaise / 100.0))
            dlgBinding.etProdPurchasePrice.setText("%.2f".format(existing.purchasePricePaise / 100.0))
            dlgBinding.etProdStock.setText(existing.stockQuantity.toString())
            dlgBinding.etProdGst.setText(existing.gstRate.toString())
            dlgBinding.cbLooseFractional.isChecked = existing.isLooseItem
            val idx = unitLabels.indexOf(existing.unit)
            if (idx >= 0) dlgBinding.spinnerProdUnit.setSelection(idx)
        }

        val builder = MaterialAlertDialogBuilder(requireContext())
            .setTitle(if (existing == null) "Add Product" else "Edit Product")
            .setView(dlgBinding.root)
            .setPositiveButton("Save") { _, _ ->
                val name = dlgBinding.etProdName.text?.toString()?.trim().orEmpty()
                val selling = dlgBinding.etProdSellingPrice.text?.toString()?.toDoubleOrNull() ?: 0.0
                if (name.isEmpty() || selling <= 0.0) {
                    Toast.makeText(requireContext(), "Enter valid name and selling price", Toast.LENGTH_SHORT).show()
                    return@setPositiveButton
                }
                val purchase = dlgBinding.etProdPurchasePrice.text?.toString()?.toDoubleOrNull() ?: 0.0
                val stock = dlgBinding.etProdStock.text?.toString()?.toDoubleOrNull() ?: 0.0
                val gst = dlgBinding.etProdGst.text?.toString()?.toDoubleOrNull() ?: 0.0
                val unit = dlgBinding.spinnerProdUnit.selectedItem?.toString() ?: ProductUnit.PCS.label
                val category = dlgBinding.etProdCategory.text?.toString()?.trim().orEmpty().ifBlank { "General" }

                val product = (existing ?: Product()).copy(
                    name = name,
                    categoryName = category,
                    barcode = dlgBinding.etProdBarcode.text?.toString()?.trim().orEmpty(),
                    unit = unit,
                    isLooseItem = unit in setOf("KG", "G", "Litre", "ML") || dlgBinding.cbLooseFractional.isChecked,
                    sellingPricePaise = BillingCalculator.rupeesToPaise(selling),
                    mrpPaise = BillingCalculator.rupeesToPaise(selling),
                    purchasePricePaise = BillingCalculator.rupeesToPaise(purchase),
                    gstRate = gst,
                    stockQuantity = stock
                )
                viewModel.saveProduct(product) { err ->
                    context?.let { Toast.makeText(it, err, Toast.LENGTH_LONG).show() }
                }
            }
            .setNegativeButton("Cancel", null)

        if (existing != null) {
            builder.setNeutralButton("Delete") { _, _ ->
                viewModel.deleteProduct(existing.id) { err ->
                    context?.let { Toast.makeText(it, err, Toast.LENGTH_LONG).show() }
                }
            }
        }
        builder.show()
    }

    override fun onDestroyView() {
        super.onDestroyView()
        _binding = null
    }
}

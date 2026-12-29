package com.smartdukaan.app.ui.billing

import android.Manifest
import android.content.pm.PackageManager
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.widget.doAfterTextChanged
import androidx.fragment.app.Fragment
import androidx.fragment.app.viewModels
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.recyclerview.widget.LinearLayoutManager
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.smartdukaan.app.R
import com.smartdukaan.app.databinding.DialogPaymentBinding
import com.smartdukaan.app.databinding.FragmentPosBillingBinding
import com.smartdukaan.app.models.PaymentMethod
import com.smartdukaan.app.models.Product
import com.smartdukaan.app.ui.products.ProductAdapter
import com.smartdukaan.app.utils.BillingCalculator
import com.smartdukaan.app.utils.PdfInvoiceGenerator
import com.smartdukaan.app.utils.UpiQrGenerator
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.launch

@AndroidEntryPoint
class PosBillingFragment : Fragment() {

    private var _binding: FragmentPosBillingBinding? = null
    private val binding get() = _binding!!
    private val viewModel: BillingViewModel by viewModels()

    private var allProducts: List<Product> = emptyList()
    private lateinit var productAdapter: ProductAdapter
    private lateinit var cartAdapter: CartAdapter

    private val cameraPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            openBarcodeScanner()
        } else {
            Toast.makeText(requireContext(), "Camera permission required to scan barcodes", Toast.LENGTH_SHORT).show()
        }
    }

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?
    ): View {
        _binding = FragmentPosBillingBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        super.onViewCreated(view, savedInstanceState)

        productAdapter = ProductAdapter { product ->
            viewModel.addProductToCart(product)
        }
        binding.rvPosProducts.layoutManager = LinearLayoutManager(requireContext())
        binding.rvPosProducts.adapter = productAdapter

        cartAdapter = CartAdapter(
            onIncrement = { item -> viewModel.addProductToCart(item.product) },
            onDecrement = { item -> viewModel.decrementCartItem(item) }
        )
        binding.rvCartItems.layoutManager = LinearLayoutManager(requireContext())
        binding.rvCartItems.adapter = cartAdapter

        binding.etSearchProduct.doAfterTextChanged { text ->
            val q = text?.toString()?.trim().orEmpty()
            val filtered = if (q.isEmpty()) allProducts else allProducts.filter {
                it.name.contains(q, ignoreCase = true) || it.barcode.contains(q, ignoreCase = true)
            }
            productAdapter.submitList(filtered)
        }

        binding.btnScanBarcode.setOnClickListener {
            if (ContextCompat.checkSelfPermission(requireContext(), Manifest.permission.CAMERA) ==
                PackageManager.PERMISSION_GRANTED
            ) {
                openBarcodeScanner()
            } else {
                cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
            }
        }

        binding.btnSelectCustomer.setOnClickListener {
            showCustomerPicker()
        }

        binding.btnHoldBill.setOnClickListener {
            val message = viewModel.holdOrResumeBill()
            Toast.makeText(requireContext(), message, Toast.LENGTH_SHORT).show()
        }

        binding.btnCheckout.setOnClickListener {
            val totalPaise = viewModel.cartCalculation.value.grandTotalPaise
            if (totalPaise <= 0L) {
                Toast.makeText(requireContext(), "Tap products above to add to bill first", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            showPaymentDialog(totalPaise)
        }

        viewLifecycleOwner.lifecycleScope.launch {
            viewLifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
                launch {
                    viewModel.products.collect { list ->
                        allProducts = list
                        productAdapter.submitList(list)
                    }
                }
                launch {
                    viewModel.cart.collect { items ->
                        cartAdapter.submitList(items)
                        binding.rvCartItems.visibility = if (items.isEmpty()) View.GONE else View.VISIBLE
                    }
                }
                launch {
                    viewModel.selectedCustomer.collect { customer ->
                        binding.btnSelectCustomer.text = if (customer == null) {
                            "Customer: Walk-in Customer (Tap to link)"
                        } else {
                            "Customer: ${customer.name} · Udhaar ${BillingCalculator.formatInr(customer.balancePaise)}"
                        }
                    }
                }
                launch {
                    viewModel.cartCalculation.collect { calc ->
                        binding.tvCartSummary.text =
                            "${"%.1f".format(calc.totalItemCount)} items · GST ${BillingCalculator.formatInr(calc.totalTaxPaise)}"
                        binding.tvCartGrandTotal.text = BillingCalculator.formatInr(calc.grandTotalPaise)
                    }
                }
                launch {
                    viewModel.lastCompletedInvoice.collect { invoice ->
                        val shop = viewModel.activeShop.value
                        if (invoice != null && shop != null) {
                            try {
                                val pdfFile = PdfInvoiceGenerator.generateInvoicePdf(requireContext(), shop, invoice)
                                MaterialAlertDialogBuilder(requireContext())
                                    .setTitle("Invoice ${invoice.invoiceNumber} Saved")
                                    .setMessage("Total: ${BillingCalculator.formatInr(invoice.grandTotalPaise)}\nPDF generated & stock updated.")
                                    .setPositiveButton("Share on WhatsApp") { _, _ ->
                                        PdfInvoiceGenerator.shareInvoiceOnWhatsApp(requireContext(), pdfFile, shop, invoice)
                                    }
                                    .setNegativeButton("Done", null)
                                    .show()
                            } catch (e: Exception) {
                                Toast.makeText(
                                    requireContext(),
                                    "Invoice ${invoice.invoiceNumber} saved, PDF error: ${e.localizedMessage}",
                                    Toast.LENGTH_LONG
                                ).show()
                            }
                            viewModel.clearLastInvoice()
                        }
                    }
                }
            }
        }
    }

    private fun openBarcodeScanner() {
        BarcodeScannerDialogFragment { scannedCode ->
            if (!viewModel.addByBarcode(scannedCode)) {
                Toast.makeText(requireContext(), "No product found for barcode: $scannedCode", Toast.LENGTH_SHORT).show()
            } else {
                Toast.makeText(requireContext(), "Scanned & added: $scannedCode", Toast.LENGTH_SHORT).show()
            }
        }.show(childFragmentManager, "barcode_scanner")
    }

    private fun showCustomerPicker() {
        val list = viewModel.customers.value
        val names = (listOf("Walk-in Customer") + list.map { "${it.name} (${it.phone})" }).toTypedArray()
        MaterialAlertDialogBuilder(requireContext())
            .setTitle("Link Customer to Bill")
            .setItems(names) { _, which ->
                viewModel.selectCustomer(if (which == 0) null else list[which - 1])
            }
            .show()
    }

    private fun showPaymentDialog(grandTotalPaise: Long) {
        val dialogBinding = DialogPaymentBinding.inflate(layoutInflater)
        dialogBinding.tvPayGrandTotal.text = "Payable: ${BillingCalculator.formatInr(grandTotalPaise)}"
        dialogBinding.etCashReceived.setText("%.2f".format(grandTotalPaise / 100.0))

        val shop = viewModel.activeShop.value
        val upiId = shop?.upiId.orEmpty()
        if (upiId.isNotBlank()) {
            try {
                val uri = UpiQrGenerator.buildUpiUri(upiId, shop?.shopName.orEmpty(), grandTotalPaise, "Smart Dukaan Bill")
                dialogBinding.ivUpiQr.setImageBitmap(UpiQrGenerator.generateQrBitmap(uri))
            } catch (_: Exception) {
            }
        }

        dialogBinding.etCashReceived.doAfterTextChanged { text ->
            val rec = BillingCalculator.rupeesToPaise(text?.toString()?.toDoubleOrNull() ?: 0.0)
            val change = maxOf(0L, rec - grandTotalPaise)
            dialogBinding.tvCashChange.text = "Change to Return: ${BillingCalculator.formatInr(change)}"
        }

        dialogBinding.rgPaymentMethod.setOnCheckedChangeListener { _, checkedId ->
            dialogBinding.layoutCash.visibility = if (checkedId == R.id.rbCash) View.VISIBLE else View.GONE
            dialogBinding.layoutUpi.visibility = if (checkedId == R.id.rbUpi) View.VISIBLE else View.GONE
            dialogBinding.layoutSplit.visibility = if (checkedId == R.id.rbSplit) View.VISIBLE else View.GONE
        }

        val dialog = MaterialAlertDialogBuilder(requireContext())
            .setTitle("Collect Payment")
            .setView(dialogBinding.root)
            .create()

        dialogBinding.btnConfirmSale.setOnClickListener {
            when (dialogBinding.rgPaymentMethod.checkedRadioButtonId) {
                R.id.rbCash -> {
                    viewModel.completeSale(PaymentMethod.CASH, grandTotalPaise, 0L, 0L) { err ->
                        Toast.makeText(requireContext(), err, Toast.LENGTH_LONG).show()
                    }
                    dialog.dismiss()
                }
                R.id.rbUpi -> {
                    if (!dialogBinding.cbUpiConfirmed.isChecked) {
                        Toast.makeText(requireContext(), "Please confirm UPI payment received first", Toast.LENGTH_SHORT).show()
                        return@setOnClickListener
                    }
                    val utr = dialogBinding.etUpiRef.text?.toString()?.trim().orEmpty()
                    viewModel.completeSale(PaymentMethod.UPI, 0L, grandTotalPaise, 0L, upiReferenceId = utr) { err ->
                        Toast.makeText(requireContext(), err, Toast.LENGTH_LONG).show()
                    }
                    dialog.dismiss()
                }
                R.id.rbUdhaar -> {
                    if (viewModel.selectedCustomer.value == null) {
                        Toast.makeText(requireContext(), "Link a registered customer above to bill on Udhaar", Toast.LENGTH_LONG).show()
                        return@setOnClickListener
                    }
                    viewModel.completeSale(PaymentMethod.CREDIT, 0L, 0L, grandTotalPaise) { err ->
                        Toast.makeText(requireContext(), err, Toast.LENGTH_LONG).show()
                    }
                    dialog.dismiss()
                }
                R.id.rbSplit -> {
                    val cashPart = BillingCalculator.rupeesToPaise(dialogBinding.etSplitCash.text?.toString()?.toDoubleOrNull() ?: 0.0)
                    val upiPart = BillingCalculator.rupeesToPaise(dialogBinding.etSplitUpi.text?.toString()?.toDoubleOrNull() ?: 0.0)
                    val creditPart = maxOf(0L, grandTotalPaise - cashPart - upiPart)
                    if (creditPart > 0L && viewModel.selectedCustomer.value == null) {
                        Toast.makeText(requireContext(), "Link a customer for the remaining Udhaar balance", Toast.LENGTH_LONG).show()
                        return@setOnClickListener
                    }
                    viewModel.completeSale(PaymentMethod.SPLIT, cashPart, upiPart, creditPart) { err ->
                        Toast.makeText(requireContext(), err, Toast.LENGTH_LONG).show()
                    }
                    dialog.dismiss()
                }
            }
        }
        dialog.show()
    }

    override fun onDestroyView() {
        super.onDestroyView()
        _binding = null
    }
}

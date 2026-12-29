package com.smartdukaan.app.ui.authentication

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.Toast
import androidx.fragment.app.Fragment
import androidx.fragment.app.viewModels
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.navigation.fragment.findNavController
import com.smartdukaan.app.R
import com.smartdukaan.app.databinding.FragmentShopSetupBinding
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.launch

@AndroidEntryPoint
class ShopSetupFragment : Fragment() {

    private var _binding: FragmentShopSetupBinding? = null
    private val binding get() = _binding!!
    private val viewModel: AuthViewModel by viewModels()

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?
    ): View {
        _binding = FragmentShopSetupBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        super.onViewCreated(view, savedInstanceState)

        if (binding.etOwnerName.text.isNullOrBlank() && viewModel.currentUserDisplayName.isNotBlank()) {
            binding.etOwnerName.setText(viewModel.currentUserDisplayName)
        }

        binding.btnCompleteSetup.setOnClickListener {
            val shopName = binding.etShopName.text?.toString()?.trim().orEmpty()
            val ownerName = binding.etOwnerName.text?.toString()?.trim().orEmpty()
            if (shopName.isEmpty() || ownerName.isEmpty()) {
                Toast.makeText(requireContext(), "Shop Name and Owner Name are required", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            viewModel.createCleanShop(
                shopName = shopName,
                ownerName = ownerName,
                address = binding.etAddress.text?.toString().orEmpty(),
                gstEnabled = binding.switchGst.isChecked,
                gstin = binding.etGstin.text?.toString().orEmpty(),
                upiId = binding.etUpiId.text?.toString().orEmpty(),
                invoicePrefix = binding.etInvoicePrefix.text?.toString().orEmpty()
            )
        }

        viewLifecycleOwner.lifecycleScope.launch {
            viewLifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
                viewModel.route.collect { route ->
                    when (route) {
                        AuthRoute.Dashboard -> {
                            val navController = try { findNavController() } catch (_: Exception) { null }
                            if (navController?.currentDestination?.id == R.id.shopSetupFragment) {
                                navController.navigate(R.id.action_shopSetup_to_dashboard)
                            }
                        }
                        is AuthRoute.Error -> Toast.makeText(requireContext(), route.message, Toast.LENGTH_LONG).show()
                        else -> Unit
                    }
                }
            }
        }
    }

    override fun onDestroyView() {
        super.onDestroyView()
        _binding = null
    }
}

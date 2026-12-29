package com.smartdukaan.app.ui.settings

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.Toast
import androidx.appcompat.app.AppCompatDelegate
import androidx.core.os.LocaleListCompat
import androidx.fragment.app.Fragment
import androidx.fragment.app.viewModels
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.viewModelScope
import androidx.navigation.NavOptions
import androidx.navigation.fragment.findNavController
import com.google.firebase.auth.FirebaseAuth
import com.smartdukaan.app.R
import com.smartdukaan.app.databinding.FragmentSettingsBinding
import com.smartdukaan.app.repositories.ShopRepository
import dagger.hilt.android.AndroidEntryPoint
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class SettingsViewModel @Inject constructor(
    private val repository: ShopRepository,
    private val auth: FirebaseAuth
) : ViewModel() {

    val activeShop = repository.activeShop

    fun updateShopDetails(
        shopName: String,
        gstin: String,
        upiId: String,
        onSuccess: () -> Unit,
        onError: (String) -> Unit
    ) {
        val current = repository.activeShop.value ?: return
        val cleanName = shopName.trim()
        if (cleanName.isEmpty()) {
            onError("Shop name cannot be empty")
            return
        }
        viewModelScope.launch {
            try {
                repository.updateShop(
                    current.copy(
                        shopName = cleanName,
                        gstin = gstin.trim().uppercase(),
                        upiId = upiId.trim()
                    )
                )
                onSuccess()
            } catch (e: Exception) {
                onError(e.localizedMessage ?: "Failed to update settings")
            }
        }
    }

    fun signOut() {
        repository.clearSession()
        auth.signOut()
    }
}

@AndroidEntryPoint
class SettingsFragment : Fragment() {

    private var _binding: FragmentSettingsBinding? = null
    private val binding get() = _binding!!
    private val viewModel: SettingsViewModel by viewModels()

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?
    ): View {
        _binding = FragmentSettingsBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        super.onViewCreated(view, savedInstanceState)

        binding.btnOpenInventory.setOnClickListener { findNavController().navigate(R.id.inventoryFragment) }
        binding.btnOpenAnalytics.setOnClickListener { findNavController().navigate(R.id.analyticsFragment) }
        binding.btnOpenExpenses.setOnClickListener { findNavController().navigate(R.id.expensesFragment) }

        binding.btnSaveSettings.setOnClickListener {
            viewModel.updateShopDetails(
                shopName = binding.etSettingsShopName.text?.toString().orEmpty(),
                gstin = binding.etSettingsGstin.text?.toString().orEmpty(),
                upiId = binding.etSettingsUpiId.text?.toString().orEmpty(),
                onSuccess = {
                    context?.let { Toast.makeText(it, "Shop settings updated", Toast.LENGTH_SHORT).show() }
                },
                onError = { err ->
                    context?.let { Toast.makeText(it, err, Toast.LENGTH_LONG).show() }
                }
            )
        }

        binding.btnLangEn.setOnClickListener { setAppLocale("en") }
        binding.btnLangHi.setOnClickListener { setAppLocale("hi") }
        binding.btnLangGu.setOnClickListener { setAppLocale("gu") }

        binding.btnSignOut.setOnClickListener {
            viewLifecycleOwner.lifecycleScope.launch {
                try {
                    androidx.credentials.CredentialManager.create(requireContext())
                        .clearCredentialState(androidx.credentials.ClearCredentialStateRequest())
                } catch (_: Exception) {
                }
                viewModel.signOut()
                val navOptions = NavOptions.Builder()
                    .setPopUpTo(R.id.nav_graph, true)
                    .build()
                findNavController().navigate(R.id.loginFragment, null, navOptions)
            }
        }

        viewLifecycleOwner.lifecycleScope.launch {
            viewLifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
                viewModel.activeShop.collect { shop ->
                    if (shop != null) {
                        binding.etSettingsShopName.setText(shop.shopName)
                        binding.etSettingsGstin.setText(shop.gstin)
                        binding.etSettingsUpiId.setText(shop.upiId)
                    }
                }
            }
        }
    }

    private fun setAppLocale(langCode: String) {
        AppCompatDelegate.setApplicationLocales(LocaleListCompat.forLanguageTags(langCode))
    }

    override fun onDestroyView() {
        super.onDestroyView()
        _binding = null
    }
}

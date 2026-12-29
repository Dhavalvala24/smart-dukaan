package com.smartdukaan.app.ui.customers

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.smartdukaan.app.models.Customer
import com.smartdukaan.app.repositories.ShopRepository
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
class CustomersViewModel @Inject constructor(
    private val repository: ShopRepository
) : ViewModel() {

    val customers: StateFlow<List<Customer>> = repository.activeShop.flatMapLatest { shop ->
        if (shop == null) flowOf(emptyList()) else repository.observeCustomers(shop.id)
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    fun saveCustomer(name: String, phone: String, address: String, onError: (String) -> Unit = {}) {
        val shopId = repository.activeShop.value?.id
        if (shopId == null) {
            onError("Shop not loaded yet. Please try again.")
            return
        }
        viewModelScope.launch {
            try {
                repository.saveCustomer(
                    shopId,
                    Customer(shopId = shopId, name = name.trim(), phone = phone.trim(), address = address.trim())
                )
            } catch (e: Exception) {
                onError(e.localizedMessage ?: "Failed to save customer")
            }
        }
    }

    fun collectUdhaar(customer: Customer, amountPaise: Long, method: String, onError: (String) -> Unit = {}) {
        val shopId = repository.activeShop.value?.id ?: return
        viewModelScope.launch {
            try {
                repository.collectUdhaar(shopId, customer.id, customer.name, amountPaise, method)
            } catch (e: Exception) {
                onError(e.localizedMessage ?: "Failed to record payment")
            }
        }
    }
}

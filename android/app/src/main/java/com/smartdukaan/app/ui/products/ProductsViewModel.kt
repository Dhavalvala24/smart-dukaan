package com.smartdukaan.app.ui.products

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.smartdukaan.app.models.Product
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
class ProductsViewModel @Inject constructor(
    private val repository: ShopRepository
) : ViewModel() {

    val products: StateFlow<List<Product>> = repository.activeShop.flatMapLatest { shop ->
        if (shop == null) flowOf(emptyList()) else repository.observeProducts(shop.id)
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    fun saveProduct(product: Product, onError: (String) -> Unit = {}) {
        val shopId = repository.activeShop.value?.id
        if (shopId == null) {
            onError("Shop not loaded yet. Please try again.")
            return
        }
        viewModelScope.launch {
            try {
                repository.saveProduct(shopId, product)
            } catch (e: Exception) {
                onError(e.localizedMessage ?: "Failed to save product")
            }
        }
    }

    fun deleteProduct(productId: String, onError: (String) -> Unit = {}) {
        val shopId = repository.activeShop.value?.id ?: return
        viewModelScope.launch {
            try {
                repository.deleteProduct(shopId, productId)
            } catch (e: Exception) {
                onError(e.localizedMessage ?: "Failed to delete product")
            }
        }
    }
}

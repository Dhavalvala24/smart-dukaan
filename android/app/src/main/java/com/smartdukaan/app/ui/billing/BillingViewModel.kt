package com.smartdukaan.app.ui.billing

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.smartdukaan.app.models.CartItem
import com.smartdukaan.app.models.Customer
import com.smartdukaan.app.models.Invoice
import com.smartdukaan.app.models.PaymentMethod
import com.smartdukaan.app.models.PaymentStatus
import com.smartdukaan.app.models.Product
import com.smartdukaan.app.models.TaxMode
import com.smartdukaan.app.repositories.ShopRepository
import com.smartdukaan.app.utils.BillingCalculator
import com.smartdukaan.app.utils.CartCalculationResult
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import javax.inject.Inject

@OptIn(ExperimentalCoroutinesApi::class)
@HiltViewModel
class BillingViewModel @Inject constructor(
    private val repository: ShopRepository
) : ViewModel() {

    val activeShop = repository.activeShop

    val products: StateFlow<List<Product>> = repository.activeShop.flatMapLatest { shop ->
        if (shop == null) flowOf(emptyList()) else repository.observeProducts(shop.id)
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val customers: StateFlow<List<Customer>> = repository.activeShop.flatMapLatest { shop ->
        if (shop == null) flowOf(emptyList()) else repository.observeCustomers(shop.id)
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    private val _selectedCustomer = MutableStateFlow<Customer?>(null)
    val selectedCustomer: StateFlow<Customer?> = _selectedCustomer.asStateFlow()

    private val _cart = MutableStateFlow<List<CartItem>>(emptyList())
    val cart: StateFlow<List<CartItem>> = _cart.asStateFlow()

    private val _heldCarts = MutableStateFlow<List<List<CartItem>>>(emptyList())
    val heldCarts: StateFlow<List<List<CartItem>>> = _heldCarts.asStateFlow()

    private val _lastCompletedInvoice = MutableStateFlow<Invoice?>(null)
    val lastCompletedInvoice: StateFlow<Invoice?> = _lastCompletedInvoice.asStateFlow()

    val cartCalculation: StateFlow<CartCalculationResult> = combine(
        _cart,
        repository.activeShop
    ) { items, shop ->
        BillingCalculator.calculateCart(
            cartItems = items,
            taxMode = if (shop?.gstEnabled == true) TaxMode.INTRA_STATE else TaxMode.NON_GST,
            gstEnabled = shop?.gstEnabled == true
        )
    }.stateIn(
        viewModelScope,
        SharingStarted.WhileSubscribed(5000),
        BillingCalculator.calculateCart(emptyList())
    )

    fun selectCustomer(customer: Customer?) {
        _selectedCustomer.value = customer
    }

    fun addProductToCart(product: Product) {
        val current = _cart.value.toMutableList()
        val index = current.indexOfFirst { it.product.id == product.id }
        val step = if (product.isLooseItem) 0.5 else 1.0
        if (index >= 0) {
            val existing = current[index]
            current[index] = existing.copy(quantity = existing.quantity + step)
        } else {
            current.add(CartItem(product = product, quantity = step))
        }
        _cart.value = current
    }

    fun decrementCartItem(item: CartItem) {
        val current = _cart.value.toMutableList()
        val index = current.indexOfFirst { it.product.id == item.product.id }
        if (index < 0) return
        val step = if (item.product.isLooseItem) 0.5 else 1.0
        val nextQty = item.quantity - step
        if (nextQty <= 0.001) {
            current.removeAt(index)
        } else {
            current[index] = item.copy(quantity = nextQty)
        }
        _cart.value = current
    }

    fun addByBarcode(barcode: String): Boolean {
        val match = products.value.firstOrNull { it.barcode.equals(barcode.trim(), ignoreCase = true) }
        if (match != null) {
            addProductToCart(match)
            return true
        }
        return false
    }

    fun holdOrResumeBill(): String {
        return if (_cart.value.isNotEmpty()) {
            _heldCarts.value = _heldCarts.value + listOf(_cart.value)
            _cart.value = emptyList()
            "Bill placed on hold (${_heldCarts.value.size} held)"
        } else if (_heldCarts.value.isNotEmpty()) {
            val resumed = _heldCarts.value.last()
            _heldCarts.value = _heldCarts.value.dropLast(1)
            _cart.value = resumed
            "Held bill resumed"
        } else {
            "Add items before holding a bill"
        }
    }

    fun clearLastInvoice() {
        _lastCompletedInvoice.value = null
    }

    fun completeSale(
        paymentMethod: PaymentMethod,
        cashPaise: Long,
        upiPaise: Long,
        creditPaise: Long,
        upiReferenceId: String = "",
        onError: (String) -> Unit
    ) {
        val shop = repository.activeShop.value ?: return
        val calc = cartCalculation.value
        if (calc.items.isEmpty()) return

        val customer = _selectedCustomer.value
        val paidPaise = cashPaise + upiPaise
        val duePaise = creditPaise
        val payStatus = when {
            duePaise <= 0L -> PaymentStatus.PAID
            paidPaise <= 0L -> PaymentStatus.UNPAID
            else -> PaymentStatus.PARTIAL
        }

        val draft = Invoice(
            shopId = shop.id,
            dateKey = BillingCalculator.todayDateKey(),
            customerId = customer?.id.orEmpty(),
            customerName = customer?.name ?: "Walk-in Customer",
            customerPhone = customer?.phone.orEmpty(),
            items = calc.items,
            totalItemCount = calc.totalItemCount,
            subtotalPaise = calc.subtotalPaise,
            discountPaise = calc.discountPaise,
            taxableAmountPaise = calc.taxableAmountPaise,
            cgstPaise = calc.cgstPaise,
            sgstPaise = calc.sgstPaise,
            igstPaise = calc.igstPaise,
            totalTaxPaise = calc.totalTaxPaise,
            grandTotalPaise = calc.grandTotalPaise,
            estimatedCostPaise = calc.estimatedCostPaise,
            estimatedProfitPaise = calc.estimatedProfitPaise,
            paymentMethod = paymentMethod.name,
            paymentStatus = payStatus.name,
            paidAmountPaise = paidPaise,
            dueAmountPaise = duePaise,
            cashAmountPaise = cashPaise,
            upiAmountPaise = upiPaise,
            creditAmountPaise = creditPaise,
            upiReferenceId = upiReferenceId
        )

        viewModelScope.launch {
            try {
                val saved = repository.finalizeSale(shop.id, draft)
                _cart.value = emptyList()
                _selectedCustomer.value = null
                _lastCompletedInvoice.value = saved
            } catch (e: Exception) {
                onError(e.localizedMessage ?: "Failed to complete sale")
            }
        }
    }
}

package com.smartdukaan.app.ui.inventory

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.fragment.app.Fragment
import androidx.fragment.app.viewModels
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.viewModelScope
import androidx.recyclerview.widget.LinearLayoutManager
import com.smartdukaan.app.R
import com.smartdukaan.app.adapters.SimpleRowAdapter
import com.smartdukaan.app.adapters.SimpleRowItem
import com.smartdukaan.app.databinding.FragmentInventoryBinding
import com.smartdukaan.app.models.InventoryMovement
import com.smartdukaan.app.models.Product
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
import kotlin.math.roundToLong

@OptIn(ExperimentalCoroutinesApi::class)
@HiltViewModel
class InventoryViewModel @Inject constructor(
    private val repository: ShopRepository
) : ViewModel() {

    val products: StateFlow<List<Product>> = repository.activeShop.flatMapLatest { shop ->
        if (shop == null) flowOf(emptyList()) else repository.observeProducts(shop.id)
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val movements: StateFlow<List<InventoryMovement>> = repository.activeShop.flatMapLatest { shop ->
        if (shop == null) flowOf(emptyList()) else repository.observeMovements(shop.id)
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
}

@AndroidEntryPoint
class InventoryFragment : Fragment() {

    private var _binding: FragmentInventoryBinding? = null
    private val binding get() = _binding!!
    private val viewModel: InventoryViewModel by viewModels()
    private val rowAdapter = SimpleRowAdapter()
    private var showMovements = false

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?
    ): View {
        _binding = FragmentInventoryBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        super.onViewCreated(view, savedInstanceState)
        binding.rvInventory.layoutManager = LinearLayoutManager(requireContext())
        binding.rvInventory.adapter = rowAdapter

        binding.chipGroupInventory.setOnCheckedStateChangeListener { _, checkedIds ->
            showMovements = checkedIds.firstOrNull() == R.id.chipMovements
            renderList()
        }

        viewLifecycleOwner.lifecycleScope.launch {
            viewLifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
                launch { viewModel.products.collect { updateKpis(it); renderList() } }
                launch { viewModel.movements.collect { if (showMovements) renderList() } }
            }
        }
    }

    private fun updateKpis(products: List<Product>) {
        val lowStock = products.count { it.stockQuantity > 0 && it.stockQuantity <= it.minStockAlert }
        val outOfStock = products.count { it.stockQuantity <= 0.0 }
        val stockValue = products.sumOf { (it.purchasePricePaise * it.stockQuantity).roundToLong() }
        binding.tvLowStockCount.text = lowStock.toString()
        binding.tvOutOfStockCount.text = outOfStock.toString()
        binding.tvStockValue.text = BillingCalculator.formatInr(stockValue)
    }

    private fun renderList() {
        val rows = if (showMovements) {
            viewModel.movements.value.map { mov ->
                SimpleRowItem(
                    id = mov.id,
                    title = mov.productName,
                    subtitle = "${mov.type} · ${mov.reason}",
                    valueText = "${if (mov.quantityDelta >= 0) "+" else ""}${mov.quantityDelta}"
                )
            }
        } else {
            viewModel.products.value
                .filter { it.stockQuantity <= it.minStockAlert }
                .map { prod ->
                    SimpleRowItem(
                        id = prod.id,
                        title = prod.name,
                        subtitle = if (prod.stockQuantity <= 0) "OUT OF STOCK" else "Low stock (min ${prod.minStockAlert})",
                        valueText = "${prod.stockQuantity} ${prod.unit}"
                    )
                }
        }
        rowAdapter.submitList(rows)
        binding.tvEmptyInventory.visibility = if (rows.isEmpty()) View.VISIBLE else View.GONE
    }

    override fun onDestroyView() {
        super.onDestroyView()
        _binding = null
    }
}

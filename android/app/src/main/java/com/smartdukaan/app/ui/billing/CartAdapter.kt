package com.smartdukaan.app.ui.billing

import android.view.LayoutInflater
import android.view.ViewGroup
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import com.smartdukaan.app.databinding.ItemCartLineBinding
import com.smartdukaan.app.models.CartItem
import com.smartdukaan.app.utils.BillingCalculator
import kotlin.math.roundToLong

class CartAdapter(
    private val onIncrement: (CartItem) -> Unit,
    private val onDecrement: (CartItem) -> Unit
) : ListAdapter<CartItem, CartAdapter.CartViewHolder>(DIFF) {

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): CartViewHolder {
        val binding = ItemCartLineBinding.inflate(LayoutInflater.from(parent.context), parent, false)
        return CartViewHolder(binding)
    }

    override fun onBindViewHolder(holder: CartViewHolder, position: Int) {
        holder.bind(getItem(position))
    }

    inner class CartViewHolder(private val binding: ItemCartLineBinding) :
        RecyclerView.ViewHolder(binding.root) {

        fun bind(item: CartItem) {
            binding.tvCartItemName.text = item.product.name
            binding.tvCartItemMeta.text =
                "${BillingCalculator.formatInr(item.product.sellingPricePaise)} / ${item.product.unit} · GST ${item.product.gstRate}%"
            binding.tvCartQty.text = if (item.product.isLooseItem) "%.2f".format(item.quantity) else item.quantity.toInt().toString()
            val lineGross = (item.product.sellingPricePaise * item.quantity).roundToLong()
            binding.tvCartLineTotal.text = BillingCalculator.formatInr(lineGross)

            binding.btnQtyPlus.setOnClickListener { onIncrement(item) }
            binding.btnQtyMinus.setOnClickListener { onDecrement(item) }
        }
    }

    companion object {
        private val DIFF = object : DiffUtil.ItemCallback<CartItem>() {
            override fun areItemsTheSame(oldItem: CartItem, newItem: CartItem) =
                oldItem.product.id == newItem.product.id

            override fun areContentsTheSame(oldItem: CartItem, newItem: CartItem) =
                oldItem == newItem
        }
    }
}

package com.smartdukaan.app.ui.products

import android.view.LayoutInflater
import android.view.ViewGroup
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import com.bumptech.glide.Glide
import com.smartdukaan.app.databinding.ItemProductBinding
import com.smartdukaan.app.models.Product
import com.smartdukaan.app.utils.BillingCalculator

class ProductAdapter(
    private val onProductClick: (Product) -> Unit
) : ListAdapter<Product, ProductAdapter.ProductViewHolder>(DIFF) {

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): ProductViewHolder {
        val binding = ItemProductBinding.inflate(LayoutInflater.from(parent.context), parent, false)
        return ProductViewHolder(binding)
    }

    override fun onBindViewHolder(holder: ProductViewHolder, position: Int) {
        holder.bind(getItem(position))
    }

    inner class ProductViewHolder(private val binding: ItemProductBinding) :
        RecyclerView.ViewHolder(binding.root) {

        fun bind(product: Product) {
            binding.tvProductName.text = product.name
            val catLabel = product.categoryName.ifBlank { "Uncategorized" }
            binding.tvProductMeta.text = "$catLabel · ${product.unit} · GST ${product.gstRate}%"
            binding.tvSellingPrice.text = BillingCalculator.formatInr(product.sellingPricePaise)
            binding.tvStock.text = "Stock: ${product.stockQuantity} ${product.unit}"

            if (product.imageUrl.isNotBlank()) {
                Glide.with(binding.ivProduct)
                    .load(product.imageUrl)
                    .centerCrop()
                    .into(binding.ivProduct)
            } else {
                binding.ivProduct.setImageResource(android.R.drawable.ic_menu_gallery)
            }

            binding.root.setOnClickListener { onProductClick(product) }
        }
    }

    companion object {
        private val DIFF = object : DiffUtil.ItemCallback<Product>() {
            override fun areItemsTheSame(oldItem: Product, newItem: Product) = oldItem.id == newItem.id
            override fun areContentsTheSame(oldItem: Product, newItem: Product) = oldItem == newItem
        }
    }
}

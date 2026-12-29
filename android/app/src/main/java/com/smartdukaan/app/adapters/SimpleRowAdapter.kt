package com.smartdukaan.app.adapters

import android.view.LayoutInflater
import android.view.ViewGroup
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import com.smartdukaan.app.databinding.ItemSimpleRowBinding

data class SimpleRowItem(
    val id: String,
    val title: String,
    val subtitle: String,
    val valueText: String
)

class SimpleRowAdapter(
    private val onClick: ((SimpleRowItem) -> Unit)? = null
) : ListAdapter<SimpleRowItem, SimpleRowAdapter.RowViewHolder>(DIFF) {

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): RowViewHolder {
        val binding = ItemSimpleRowBinding.inflate(LayoutInflater.from(parent.context), parent, false)
        return RowViewHolder(binding)
    }

    override fun onBindViewHolder(holder: RowViewHolder, position: Int) {
        holder.bind(getItem(position))
    }

    inner class RowViewHolder(private val binding: ItemSimpleRowBinding) :
        RecyclerView.ViewHolder(binding.root) {
        fun bind(item: SimpleRowItem) {
            binding.tvRowTitle.text = item.title
            binding.tvRowSubtitle.text = item.subtitle
            binding.tvRowValue.text = item.valueText
            binding.root.setOnClickListener { onClick?.invoke(item) }
        }
    }

    companion object {
        private val DIFF = object : DiffUtil.ItemCallback<SimpleRowItem>() {
            override fun areItemsTheSame(oldItem: SimpleRowItem, newItem: SimpleRowItem) = oldItem.id == newItem.id
            override fun areContentsTheSame(oldItem: SimpleRowItem, newItem: SimpleRowItem) = oldItem == newItem
        }
    }
}

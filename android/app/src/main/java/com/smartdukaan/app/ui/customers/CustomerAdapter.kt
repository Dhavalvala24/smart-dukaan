package com.smartdukaan.app.ui.customers

import android.view.LayoutInflater
import android.view.ViewGroup
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import com.smartdukaan.app.databinding.ItemCustomerBinding
import com.smartdukaan.app.models.Customer
import com.smartdukaan.app.utils.BillingCalculator

class CustomerAdapter(
    private val onCustomerClick: (Customer) -> Unit
) : ListAdapter<Customer, CustomerAdapter.CustomerViewHolder>(DIFF) {

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): CustomerViewHolder {
        val binding = ItemCustomerBinding.inflate(LayoutInflater.from(parent.context), parent, false)
        return CustomerViewHolder(binding)
    }

    override fun onBindViewHolder(holder: CustomerViewHolder, position: Int) {
        holder.bind(getItem(position))
    }

    inner class CustomerViewHolder(private val binding: ItemCustomerBinding) :
        RecyclerView.ViewHolder(binding.root) {

        fun bind(customer: Customer) {
            binding.tvCustomerName.text = customer.name
            binding.tvCustomerPhone.text = customer.phone.ifBlank { "No phone" }
            binding.tvCustomerUdhaar.text = "Due: ${BillingCalculator.formatInr(customer.balancePaise)}"
            binding.root.setOnClickListener { onCustomerClick(customer) }
        }
    }

    companion object {
        private val DIFF = object : DiffUtil.ItemCallback<Customer>() {
            override fun areItemsTheSame(oldItem: Customer, newItem: Customer) = oldItem.id == newItem.id
            override fun areContentsTheSame(oldItem: Customer, newItem: Customer) = oldItem == newItem
        }
    }
}

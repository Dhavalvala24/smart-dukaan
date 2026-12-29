package com.smartdukaan.app.utils

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import androidx.core.content.FileProvider
import com.smartdukaan.app.models.Invoice
import com.smartdukaan.app.models.Shop
import java.io.File
import java.io.FileOutputStream
import java.util.Locale

object PdfInvoiceGenerator {

    private fun formatRs(paise: Long): String {
        val absVal = kotlin.math.abs(paise)
        val rupees = absVal / 100
        val rem = absVal % 100
        val sign = if (paise < 0) "-" else ""
        return String.format(Locale.US, "%sRs. %d.%02d", sign, rupees, rem)
    }

    private fun amountInWords(paise: Long): String {
        val ones = arrayOf(
            "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
            "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
            "Seventeen", "Eighteen", "Nineteen"
        )
        val tens = arrayOf("", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety")
        fun two(n: Int): String = if (n < 20) ones[n] else tens[n / 10] + if (n % 10 != 0) " ${ones[n % 10]}" else ""
        fun three(n: Int): String = if (n < 100) two(n) else "${ones[n / 100]} Hundred" + if (n % 100 != 0) " ${two(n % 100)}" else ""
        fun convert(num: Long): String {
            var n = kotlin.math.abs(num)
            if (n == 0L) return "Zero"
            val parts = mutableListOf<String>()
            val crore = (n / 10_000_000L).toInt(); n %= 10_000_000L
            val lakh = (n / 100_000L).toInt(); n %= 100_000L
            val thousand = (n / 1_000L).toInt(); n %= 1_000L
            if (crore > 0) parts += "${two(crore)} Crore"
            if (lakh > 0) parts += "${two(lakh)} Lakh"
            if (thousand > 0) parts += "${two(thousand)} Thousand"
            if (n > 0) parts += three(n.toInt())
            return parts.joinToString(" ")
        }
        val safe = maxOf(0L, paise)
        val rs = safe / 100L
        val rem = safe % 100L
        return if (rem > 0L) "Rupees ${convert(rs)} and ${convert(rem)} Paise Only"
        else "Rupees ${convert(rs)} Only"
    }

    /**
     * Generates a premium Emerald-themed A4 GST / Retail Tax Invoice PDF using Android's native PdfDocument API.
     */
    fun generateInvoicePdf(context: Context, shop: Shop, invoice: Invoice): File {
        val pageWidth = 595
        val pageHeight = 842
        val margin = 32f
        val contentRight = pageWidth - margin
        val contentWidth = contentRight - margin

        val document = PdfDocument()
        var pageNumber = 1
        var page = document.startPage(PdfDocument.PageInfo.Builder(pageWidth, pageHeight, pageNumber).create())
        var canvas = page.canvas

        val emerald = Color.parseColor("#15803D")
        val greenAccent = Color.parseColor("#22C55E")
        val slateDark = Color.parseColor("#172033")
        val slateMuted = Color.parseColor("#64748B")
        val surface = Color.parseColor("#F8FAFC")
        val border = Color.parseColor("#E2E8F0")

        val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
        val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            color = border
            strokeWidth = 0.8f
        }
        val whiteBold = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            textSize = 18f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
        val whiteSub = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#DCFCE7")
            textSize = 9.5f
        }
        val boldPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = slateDark
            textSize = 10f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
        val labelPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = emerald
            textSize = 8f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
        val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = slateDark
            textSize = 9.5f
        }
        val mutedPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = slateMuted
            textSize = 8.5f
        }

        fun rightAlign(paint: Paint, text: String, xRight: Float, y: Float) {
            val w = paint.measureText(text)
            canvas.drawText(text, xRight - w, y, paint)
        }

        fun drawTableHeader(yTop: Float): Float {
            fillPaint.color = slateDark
            canvas.drawRoundRect(RectF(margin, yTop, contentRight, yTop + 24f), 4f, 4f, fillPaint)
            val hp = Paint(boldPaint).apply { color = Color.WHITE; textSize = 8.5f }
            val ty = yTop + 15.5f
            canvas.drawText("#", margin + 8f, ty, hp)
            canvas.drawText("ITEM DESCRIPTION", margin + 26f, ty, hp)
            rightAlign(hp, "QTY", margin + 320f, ty)
            rightAlign(hp, "RATE", margin + 382f, ty)
            rightAlign(hp, "DISC", margin + 430f, ty)
            rightAlign(hp, "GST", margin + 468f, ty)
            rightAlign(hp, "AMOUNT", contentRight - 8f, ty)
            return yTop + 26f
        }

        // Top Emerald Header Banner
        fillPaint.color = emerald
        canvas.drawRect(0f, 0f, pageWidth.toFloat(), 106f, fillPaint)
        fillPaint.color = greenAccent
        canvas.drawRect(0f, 106f, pageWidth.toFloat(), 111f, fillPaint)

        // Shop Info (Left)
        canvas.drawText(shop.shopName.ifEmpty { "Smart Dukaan" }.take(32), margin, 42f, whiteBold)
        var sy = 59f
        val addr = listOf(shop.address, shop.city, shop.state, shop.pincode).filter { it.isNotBlank() }.joinToString(", ")
        if (addr.isNotBlank()) {
            canvas.drawText(addr.take(58), margin, sy, whiteSub)
            sy += 14f
        }
        val contact = listOfNotNull(
            shop.phone.takeIf { it.isNotBlank() }?.let { "Ph: $it" },
            if (shop.gstEnabled && shop.gstin.isNotBlank()) "GSTIN: ${shop.gstin}" else null
        ).joinToString("  |  ")
        if (contact.isNotBlank()) {
            canvas.drawText(contact, margin, sy, whiteSub)
        }

        // Invoice Card inside Banner (Right)
        val badgeRect = RectF(contentRight - 182f, 20f, contentRight, 88f)
        fillPaint.color = Color.WHITE
        canvas.drawRoundRect(badgeRect, 7f, 7f, fillPaint)
        canvas.drawText(if (shop.gstEnabled) "TAX INVOICE" else "RETAIL INVOICE", badgeRect.left + 12f, 38f, labelPaint)
        val statusText = invoice.paymentStatus.ifBlank { invoice.status }.uppercase(Locale.US)
        val statusBg = when (statusText) {
            "PAID" -> Color.parseColor("#DCFCE7")
            "PARTIAL" -> Color.parseColor("#FEF3C7")
            else -> Color.parseColor("#FEE2E2")
        }
        val statusFg = when (statusText) {
            "PAID" -> emerald
            "PARTIAL" -> Color.parseColor("#B45309")
            else -> Color.parseColor("#B91C1C")
        }
        fillPaint.color = statusBg
        canvas.drawRoundRect(RectF(badgeRect.right - 56f, 27f, badgeRect.right - 10f, 42f), 4f, 4f, fillPaint)
        val stPaint = Paint(boldPaint).apply { color = statusFg; textSize = 7.5f }
        canvas.drawText(statusText.take(8), badgeRect.right - 48f, 37.2f, stPaint)

        canvas.drawText("#${invoice.invoiceNumber}", badgeRect.left + 12f, 56f, Paint(boldPaint).apply { textSize = 12f })
        canvas.drawText("Date: ${invoice.dateKey}", badgeRect.left + 12f, 71f, mutedPaint)
        canvas.drawText("Items: ${invoice.items.size}", badgeRect.left + 12f, 82f, mutedPaint)

        // Two Rounded Info Cards
        var y = 128f
        val gap = 14f
        val halfW = (contentWidth - gap) / 2f
        val billBox = RectF(margin, y, margin + halfW, y + 60f)
        val payBox = RectF(margin + halfW + gap, y, contentRight, y + 60f)

        fillPaint.color = surface
        canvas.drawRoundRect(billBox, 6f, 6f, fillPaint)
        canvas.drawRoundRect(billBox, 6f, 6f, strokePaint)
        canvas.drawText("BILLED TO", billBox.left + 12f, billBox.top + 16f, labelPaint)
        canvas.drawText(invoice.customerName.ifBlank { "Walk-in Customer" }.take(34), billBox.left + 12f, billBox.top + 34f, boldPaint)
        canvas.drawText(
            if (invoice.customerPhone.isNotBlank()) "Phone: ${invoice.customerPhone}" else "Walk-in Retail Customer",
            billBox.left + 12f,
            billBox.top + 49f,
            mutedPaint
        )

        fillPaint.color = surface
        canvas.drawRoundRect(payBox, 6f, 6f, fillPaint)
        canvas.drawRoundRect(payBox, 6f, 6f, strokePaint)
        canvas.drawText("PAYMENT DETAILS", payBox.left + 12f, payBox.top + 16f, labelPaint)
        canvas.drawText("Mode: ${invoice.paymentMethod.uppercase(Locale.US)}", payBox.left + 12f, payBox.top + 34f, boldPaint)
        val refText = if (invoice.upiReferenceId.isNotBlank()) "UPI Ref: ${invoice.upiReferenceId}"
        else if (shop.gstEnabled) (if (invoice.igstPaise > 0L) "Interstate (IGST)" else "Intrastate (CGST + SGST)")
        else "Retail Receipt"
        canvas.drawText(refText, payBox.left + 12f, payBox.top + 49f, mutedPaint)

        // Items Table
        y += 76f
        y = drawTableHeader(y)

        invoice.items.forEachIndexed { idx, item ->
            if (y > pageHeight - 130f) {
                document.finishPage(page)
                pageNumber++
                page = document.startPage(PdfDocument.PageInfo.Builder(pageWidth, pageHeight, pageNumber).create())
                canvas = page.canvas
                fillPaint.color = emerald
                canvas.drawRect(0f, 0f, pageWidth.toFloat(), 40f, fillPaint)
                canvas.drawText("${shop.shopName}  —  #${invoice.invoiceNumber} (Cont.)", margin, 25f, Paint(whiteBold).apply { textSize = 11f })
                y = drawTableHeader(56f)
            }

            if (idx % 2 == 1) {
                fillPaint.color = surface
                canvas.drawRect(margin, y, contentRight, y + 22f, fillPaint)
            }
            val rowY = y + 14.5f
            canvas.drawText("${idx + 1}", margin + 8f, rowY, mutedPaint)
            canvas.drawText(item.productName.take(36), margin + 26f, rowY, boldPaint)
            rightAlign(textPaint, "${item.quantity} ${item.unit}", margin + 320f, rowY)
            rightAlign(textPaint, formatRs(item.unitPricePaise), margin + 382f, rowY)
            rightAlign(
                if (item.discountPaise > 0L) Paint(textPaint).apply { color = emerald } else mutedPaint,
                if (item.discountPaise > 0L) "-${item.discountPaise / 100.0}" else "-",
                margin + 430f,
                rowY
            )
            rightAlign(mutedPaint, if (item.gstRate > 0) "${item.gstRate}%" else "-", margin + 468f, rowY)
            rightAlign(boldPaint, formatRs(item.lineTotalPaise), contentRight - 8f, rowY)

            canvas.drawLine(margin, y + 22f, contentRight, y + 22f, strokePaint)
            y += 22f
        }

        // Summary Row (Left: Amount in words + UPI info, Right: Totals card)
        if (y > pageHeight - 210f) {
            document.finishPage(page)
            pageNumber++
            page = document.startPage(PdfDocument.PageInfo.Builder(pageWidth, pageHeight, pageNumber).create())
            canvas = page.canvas
            y = 48f
        } else {
            y += 18f
        }

        val leftW = 285f
        val wordsBox = RectF(margin, y, margin + leftW, y + 52f)
        fillPaint.color = Color.parseColor("#F0FDF4")
        canvas.drawRoundRect(wordsBox, 6f, 6f, fillPaint)
        canvas.drawRoundRect(wordsBox, 6f, 6f, Paint(strokePaint).apply { color = Color.parseColor("#BBF7D0") })
        canvas.drawText("AMOUNT IN WORDS", wordsBox.left + 12f, wordsBox.top + 16f, labelPaint)
        val wordsStr = amountInWords(invoice.grandTotalPaise)
        canvas.drawText(wordsStr.take(44), wordsBox.left + 12f, wordsBox.top + 31f, boldPaint)
        if (wordsStr.length > 44) {
            canvas.drawText(wordsStr.substring(44).trim().take(44), wordsBox.left + 12f, wordsBox.top + 44f, boldPaint)
        }

        if (shop.upiId.isNotBlank()) {
            val upiBox = RectF(margin, y + 62f, margin + leftW, y + 98f)
            fillPaint.color = Color.WHITE
            canvas.drawRoundRect(upiBox, 6f, 6f, fillPaint)
            canvas.drawRoundRect(upiBox, 6f, 6f, strokePaint)
            canvas.drawText("PAY VIA UPI", upiBox.left + 12f, upiBox.top + 15f, labelPaint)
            canvas.drawText("UPI ID: ${shop.upiId}", upiBox.left + 12f, upiBox.top + 29f, boldPaint)
        }

        val rightBoxX = margin + leftW + 16f
        val rightBoxH = if (invoice.dueAmountPaise > 0L) 152f else 124f
        val totalsBox = RectF(rightBoxX, y, contentRight, y + rightBoxH)
        fillPaint.color = surface
        canvas.drawRoundRect(totalsBox, 6f, 6f, fillPaint)
        canvas.drawRoundRect(totalsBox, 6f, 6f, strokePaint)

        var ry = y + 20f
        canvas.drawText("Subtotal", rightBoxX + 12f, ry, mutedPaint)
        rightAlign(boldPaint, formatRs(invoice.subtotalPaise), contentRight - 12f, ry)
        ry += 17f

        if (invoice.discountPaise > 0L) {
            canvas.drawText("Discount", rightBoxX + 12f, ry, mutedPaint)
            rightAlign(Paint(boldPaint).apply { color = emerald }, "-${formatRs(invoice.discountPaise)}", contentRight - 12f, ry)
            ry += 17f
        }
        if (invoice.totalTaxPaise > 0L) {
            canvas.drawText("Total GST", rightBoxX + 12f, ry, mutedPaint)
            rightAlign(boldPaint, formatRs(invoice.totalTaxPaise), contentRight - 12f, ry)
            ry += 17f
        }

        fillPaint.color = emerald
        canvas.drawRect(rightBoxX, ry - 6f, contentRight, ry + 24f, fillPaint)
        val gtPaint = Paint(whiteBold).apply { textSize = 11.5f }
        canvas.drawText("GRAND TOTAL", rightBoxX + 12f, ry + 13f, gtPaint)
        rightAlign(gtPaint, formatRs(invoice.grandTotalPaise), contentRight - 12f, ry + 13f)
        ry += 40f

        canvas.drawText("Paid", rightBoxX + 12f, ry, mutedPaint)
        rightAlign(boldPaint, formatRs(invoice.paidAmountPaise), contentRight - 12f, ry)

        if (invoice.dueAmountPaise > 0L) {
            ry += 12f
            val dueRect = RectF(rightBoxX + 8f, ry, contentRight - 8f, ry + 22f)
            fillPaint.color = Color.parseColor("#FEF3C7")
            canvas.drawRoundRect(dueRect, 4f, 4f, fillPaint)
            val duePaint = Paint(boldPaint).apply { color = Color.parseColor("#B45309"); textSize = 9f }
            canvas.drawText("Balance Due", dueRect.left + 8f, dueRect.top + 14.5f, duePaint)
            rightAlign(duePaint, formatRs(invoice.dueAmountPaise), dueRect.right - 8f, dueRect.top + 14.5f)
        }

        // Signatory
        val sigY = pageHeight - 76f
        canvas.drawText("For ${shop.shopName.take(28)}", contentRight - 120f, sigY - 18f, mutedPaint)
        canvas.drawLine(contentRight - 135f, sigY + 6f, contentRight, sigY + 6f, strokePaint)
        rightAlign(mutedPaint, "Authorised Signatory", contentRight, sigY + 18f)

        // Footer
        canvas.drawLine(margin, pageHeight - 40f, contentRight, pageHeight - 40f, strokePaint)
        canvas.drawText("Thank you for shopping at ${shop.shopName.ifEmpty { "Smart Dukaan" }}!", margin, pageHeight - 24f, mutedPaint)
        rightAlign(labelPaint, "Smart Dukaan", contentRight, pageHeight - 24f)

        document.finishPage(page)

        val dir = File(context.cacheDir, "invoices").apply { mkdirs() }
        val safeFileName = invoice.invoiceNumber.replace(Regex("[^a-zA-Z0-9._-]"), "_").ifBlank { "invoice" }
        val file = File(dir, "${safeFileName}_Invoice.pdf")
        FileOutputStream(file).use { out -> document.writeTo(out) }
        document.close()
        return file
    }

    fun shareInvoiceOnWhatsApp(context: Context, pdfFile: File, shop: Shop, invoice: Invoice) {
        try {
            val uri = FileProvider.getUriForFile(
                context,
                "${context.packageName}.fileprovider",
                pdfFile
            )
            val summary = buildString {
                append("*${shop.shopName}*\n")
                append("Invoice: *${invoice.invoiceNumber}*\n")
                append("Date: ${invoice.dateKey}\n")
                append("Total: *${BillingCalculator.formatInr(invoice.grandTotalPaise)}*\n")
                append("Paid: ${BillingCalculator.formatInr(invoice.paidAmountPaise)}\n")
                if (invoice.dueAmountPaise > 0L) {
                    append("Balance Due (Udhaar): *${BillingCalculator.formatInr(invoice.dueAmountPaise)}*\n")
                }
                if (shop.upiId.isNotBlank() && invoice.dueAmountPaise > 0L) {
                    append("Pay via UPI: ${shop.upiId}\n")
                }
                append("\nPDF invoice attached. Thank you for shopping with us!")
            }

            val baseIntent = Intent(Intent.ACTION_SEND).apply {
                type = "application/pdf"
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(Intent.EXTRA_TEXT, summary)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }

            val whatsappIntent = Intent(baseIntent).setPackage("com.whatsapp")
            val businessIntent = Intent(baseIntent).setPackage("com.whatsapp.w4b")

            when {
                whatsappIntent.resolveActivity(context.packageManager) != null ->
                    context.startActivity(whatsappIntent)
                businessIntent.resolveActivity(context.packageManager) != null ->
                    context.startActivity(businessIntent)
                else ->
                    context.startActivity(Intent.createChooser(baseIntent, "Share Invoice PDF"))
            }
        } catch (_: Exception) {
            android.widget.Toast.makeText(
                context,
                "Saved PDF at ${pdfFile.name}, but no PDF share app was found.",
                android.widget.Toast.LENGTH_LONG
            ).show()
        }
    }
}

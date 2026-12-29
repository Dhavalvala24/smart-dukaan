package com.smartdukaan.app.utils

import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import com.google.zxing.BarcodeFormat
import com.google.zxing.MultiFormatWriter
import java.util.Locale

object UpiQrGenerator {

    fun buildUpiUri(upiId: String, payeeName: String, amountPaise: Long, note: String): String {
        val amountFormatted = String.format(Locale.US, "%.2f", amountPaise / 100.0)
        return Uri.Builder()
            .scheme("upi")
            .authority("pay")
            .appendQueryParameter("pa", upiId.trim())
            .appendQueryParameter("pn", payeeName.trim())
            .appendQueryParameter("am", amountFormatted)
            .appendQueryParameter("cu", "INR")
            .appendQueryParameter("tn", note.trim())
            .build()
            .toString()
    }

    fun generateQrBitmap(content: String, sizePx: Int = 512): Bitmap {
        val bitMatrix = MultiFormatWriter().encode(content, BarcodeFormat.QR_CODE, sizePx, sizePx)
        val bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
        for (x in 0 until sizePx) {
            for (y in 0 until sizePx) {
                bitmap.setPixel(x, y, if (bitMatrix[x, y]) Color.parseColor("#172033") else Color.WHITE)
            }
        }
        return bitmap
    }
}

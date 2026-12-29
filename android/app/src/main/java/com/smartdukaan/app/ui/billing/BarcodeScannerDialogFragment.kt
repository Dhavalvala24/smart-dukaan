package com.smartdukaan.app.ui.billing

import android.app.Dialog
import android.os.Bundle
import android.view.LayoutInflater
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.core.content.ContextCompat
import androidx.fragment.app.DialogFragment
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.smartdukaan.app.databinding.DialogBarcodeScannerBinding
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

class BarcodeScannerDialogFragment(
    private val onCodeScanned: (String) -> Unit
) : DialogFragment() {

    private var _binding: DialogBarcodeScannerBinding? = null
    private val binding get() = _binding!!
    private lateinit var cameraExecutor: ExecutorService
    private var handled = false

    override fun onCreateDialog(savedInstanceState: Bundle?): Dialog {
        _binding = DialogBarcodeScannerBinding.inflate(LayoutInflater.from(requireContext()))
        cameraExecutor = Executors.newSingleThreadExecutor()

        binding.btnCloseScanner.setOnClickListener { dismissAllowingStateLoss() }
        startCamera()

        return MaterialAlertDialogBuilder(requireContext())
            .setView(binding.root)
            .create()
    }

    private fun startCamera() {
        val ctx = context ?: return
        val providerFuture = ProcessCameraProvider.getInstance(ctx)
        providerFuture.addListener({
            val currentBinding = _binding
            if (currentBinding == null || !isAdded) return@addListener

            try {
                val cameraProvider = providerFuture.get()
                val preview = Preview.Builder().build().also {
                    it.surfaceProvider = currentBinding.cameraPreviewView.surfaceProvider
                }
                val analyzer = ImageAnalysis.Builder()
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .build()
                    .also { analysis ->
                        analysis.setAnalyzer(cameraExecutor, BarcodeScannerAnalyzer { barcode ->
                            if (!handled && isAdded) {
                                handled = true
                                activity?.runOnUiThread {
                                    if (isAdded) {
                                        onCodeScanned(barcode)
                                        dismissAllowingStateLoss()
                                    }
                                }
                            }
                        })
                    }

                cameraProvider.unbindAll()
                cameraProvider.bindToLifecycle(
                    this,
                    CameraSelector.DEFAULT_BACK_CAMERA,
                    preview,
                    analyzer
                )
            } catch (_: Exception) {
                dismissAllowingStateLoss()
            }
        }, ContextCompat.getMainExecutor(ctx))
    }

    override fun onDestroyView() {
        super.onDestroyView()
        if (::cameraExecutor.isInitialized) {
            cameraExecutor.shutdown()
        }
        _binding = null
    }
}

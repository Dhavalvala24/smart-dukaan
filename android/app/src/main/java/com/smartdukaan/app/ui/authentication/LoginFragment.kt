package com.smartdukaan.app.ui.authentication

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.Toast
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.fragment.app.Fragment
import androidx.fragment.app.viewModels
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.navigation.fragment.findNavController
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.FirebaseException
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.PhoneAuthCredential
import com.google.firebase.auth.PhoneAuthOptions
import com.google.firebase.auth.PhoneAuthProvider
import com.smartdukaan.app.R
import com.smartdukaan.app.databinding.FragmentLoginBinding
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.launch
import java.util.concurrent.TimeUnit
import javax.inject.Inject

@AndroidEntryPoint
class LoginFragment : Fragment() {

    @Inject lateinit var firebaseAuth: FirebaseAuth

    private var _binding: FragmentLoginBinding? = null
    private val binding get() = _binding!!
    private val viewModel: AuthViewModel by viewModels()

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?
    ): View {
        _binding = FragmentLoginBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        super.onViewCreated(view, savedInstanceState)

        view.post {
            if (isAdded) viewModel.checkExistingSession()
        }

        binding.btnGoogleSignIn.setOnClickListener {
            launchGoogleSignIn()
        }

        binding.btnSendOtp.setOnClickListener {
            val rawPhone = binding.etPhone.text?.toString()?.trim().orEmpty()
            if (rawPhone.length < 10) {
                Toast.makeText(requireContext(), "Enter a valid 10-digit mobile number", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            val formattedPhone = if (rawPhone.startsWith("+")) rawPhone else "+91$rawPhone"
            sendOtp(formattedPhone)
        }

        binding.btnVerifyOtp.setOnClickListener {
            val code = binding.etOtp.text?.toString()?.trim().orEmpty()
            val vId = viewModel.verificationId
            if (vId.isNullOrEmpty() || code.length < 6) {
                Toast.makeText(requireContext(), "Enter the 6-digit OTP", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            val credential = PhoneAuthProvider.getCredential(vId, code)
            viewModel.signInWithCredential(credential)
        }

        viewLifecycleOwner.lifecycleScope.launch {
            viewLifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
                viewModel.route.collect { route ->
                    val isLoading = route is AuthRoute.Loading
                    binding.progressLogin.visibility = if (isLoading) View.VISIBLE else View.GONE
                    binding.btnGoogleSignIn.isEnabled = !isLoading
                    binding.btnSendOtp.isEnabled = !isLoading
                    binding.btnVerifyOtp.isEnabled = !isLoading

                    val navController = try {
                        findNavController()
                    } catch (_: Exception) {
                        null
                    }
                    when (route) {
                        AuthRoute.NeedsShopSetup -> {
                            if (navController?.currentDestination?.id == R.id.loginFragment) {
                                navController.navigate(R.id.action_login_to_shopSetup)
                            }
                        }
                        AuthRoute.Dashboard -> {
                            if (navController?.currentDestination?.id == R.id.loginFragment) {
                                navController.navigate(R.id.action_login_to_dashboard)
                            }
                        }
                        is AuthRoute.Error -> {
                            Toast.makeText(requireContext(), route.message, Toast.LENGTH_LONG).show()
                        }
                        else -> Unit
                    }
                }
            }
        }
    }

    private fun resolveWebClientId(): String {
        val generatedId = resources.getIdentifier(
            "default_web_client_id",
            "string",
            requireContext().packageName
        )
        return if (generatedId != 0) {
            getString(generatedId)
        } else {
            getString(R.string.google_web_client_id)
        }
    }

    private fun launchGoogleSignIn() {
        val activity = activity ?: return
        val credentialManager = CredentialManager.create(activity)
        val googleOption = GetSignInWithGoogleOption.Builder(resolveWebClientId()).build()
        val request = GetCredentialRequest.Builder()
            .addCredentialOption(googleOption)
            .build()

        viewLifecycleOwner.lifecycleScope.launch {
            try {
                _binding?.progressLogin?.visibility = View.VISIBLE
                _binding?.btnGoogleSignIn?.isEnabled = false
                val result = credentialManager.getCredential(activity, request)
                val credential = result.credential
                if (credential is CustomCredential &&
                    credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
                ) {
                    val googleCredential = GoogleIdTokenCredential.createFrom(credential.data)
                    viewModel.signInWithGoogleIdToken(googleCredential.idToken)
                } else {
                    _binding?.progressLogin?.visibility = View.GONE
                    _binding?.btnGoogleSignIn?.isEnabled = true
                    context?.let { Toast.makeText(it, "Unsupported sign-in credential", Toast.LENGTH_SHORT).show() }
                }
            } catch (_: GetCredentialCancellationException) {
                _binding?.progressLogin?.visibility = View.GONE
                _binding?.btnGoogleSignIn?.isEnabled = true
            } catch (e: Exception) {
                _binding?.progressLogin?.visibility = View.GONE
                _binding?.btnGoogleSignIn?.isEnabled = true
                context?.let {
                    Toast.makeText(
                        it,
                        e.localizedMessage ?: "Google Sign-In unavailable on this device. Ensure Google Play Services & SHA-1 are configured.",
                        Toast.LENGTH_LONG
                    ).show()
                }
            }
        }
    }

    private fun sendOtp(phoneNumber: String) {
        val options = PhoneAuthOptions.newBuilder(firebaseAuth)
            .setPhoneNumber(phoneNumber)
            .setTimeout(60L, TimeUnit.SECONDS)
            .setActivity(requireActivity())
            .setCallbacks(object : PhoneAuthProvider.OnVerificationStateChangedCallbacks() {
                override fun onVerificationCompleted(credential: PhoneAuthCredential) {
                    viewModel.signInWithCredential(credential)
                }

                override fun onVerificationFailed(e: FirebaseException) {
                    Toast.makeText(requireContext(), e.localizedMessage ?: "OTP failed", Toast.LENGTH_LONG).show()
                }

                override fun onCodeSent(
                    verificationId: String,
                    token: PhoneAuthProvider.ForceResendingToken
                ) {
                    viewModel.verificationId = verificationId
                    binding.tilOtp.visibility = View.VISIBLE
                    binding.btnVerifyOtp.visibility = View.VISIBLE
                    Toast.makeText(requireContext(), "OTP sent to $phoneNumber", Toast.LENGTH_SHORT).show()
                }
            })
            .build()
        PhoneAuthProvider.verifyPhoneNumber(options)
    }

    override fun onDestroyView() {
        super.onDestroyView()
        _binding = null
    }
}

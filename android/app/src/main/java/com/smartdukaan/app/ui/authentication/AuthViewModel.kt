package com.smartdukaan.app.ui.authentication

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.google.firebase.auth.AuthCredential
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.auth.PhoneAuthCredential
import com.smartdukaan.app.models.Shop
import com.smartdukaan.app.repositories.ShopRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import javax.inject.Inject

sealed class AuthRoute {
    object Idle : AuthRoute()
    object Loading : AuthRoute()
    object NeedsShopSetup : AuthRoute()
    object Dashboard : AuthRoute()
    data class Error(val message: String) : AuthRoute()
}

@HiltViewModel
class AuthViewModel @Inject constructor(
    private val auth: FirebaseAuth,
    private val repository: ShopRepository
) : ViewModel() {

    private val _route = MutableStateFlow<AuthRoute>(AuthRoute.Idle)
    val route: StateFlow<AuthRoute> = _route.asStateFlow()

    var verificationId: String? = null

    val currentUserDisplayName: String
        get() = auth.currentUser?.displayName.orEmpty()

    fun checkExistingSession() {
        val currentUser = auth.currentUser ?: return
        resolvePostAuthDestination(currentUser.uid)
    }

    fun signInWithGoogleIdToken(idToken: String) {
        val credential = GoogleAuthProvider.getCredential(idToken, null)
        signInWithAuthCredential(credential, "Google Sign-In failed")
    }

    fun signInWithCredential(credential: PhoneAuthCredential) {
        signInWithAuthCredential(credential, "OTP verification failed")
    }

    private fun signInWithAuthCredential(credential: AuthCredential, fallbackError: String) {
        viewModelScope.launch {
            _route.value = AuthRoute.Loading
            try {
                val result = auth.signInWithCredential(credential).await()
                val uid = result.user?.uid ?: throw IllegalStateException("Auth user missing")
                resolvePostAuthDestination(uid)
            } catch (e: Exception) {
                _route.value = AuthRoute.Error(e.localizedMessage ?: fallbackError)
            }
        }
    }

    private fun resolvePostAuthDestination(uid: String) {
        viewModelScope.launch {
            _route.value = AuthRoute.Loading
            try {
                val existingShop = repository.loadActiveShop(uid)
                _route.value = if (existingShop != null) {
                    AuthRoute.Dashboard
                } else {
                    AuthRoute.NeedsShopSetup
                }
            } catch (e: Exception) {
                _route.value = AuthRoute.Error(e.localizedMessage ?: "Failed to load shop profile")
            }
        }
    }

    fun createCleanShop(
        shopName: String,
        ownerName: String,
        address: String,
        gstEnabled: Boolean,
        gstin: String,
        upiId: String,
        invoicePrefix: String
    ) {
        val user = auth.currentUser
        if (user == null) {
            _route.value = AuthRoute.Error("Session expired. Please sign in again.")
            return
        }
        viewModelScope.launch {
            _route.value = AuthRoute.Loading
            try {
                val shop = Shop(
                    ownerId = user.uid,
                    shopName = shopName.trim(),
                    ownerName = ownerName.trim(),
                    phone = user.phoneNumber.orEmpty(),
                    email = user.email.orEmpty(),
                    address = address.trim(),
                    gstEnabled = gstEnabled,
                    gstin = gstin.trim().uppercase(),
                    upiId = upiId.trim(),
                    upiName = shopName.trim(),
                    invoicePrefix = invoicePrefix.trim().uppercase().ifEmpty { "INV" }
                )
                repository.createShop(user.uid, shop)
                _route.value = AuthRoute.Dashboard
            } catch (e: Exception) {
                _route.value = AuthRoute.Error(e.localizedMessage ?: "Failed to create shop")
            }
        }
    }
}

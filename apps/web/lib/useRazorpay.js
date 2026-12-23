// useRazorpay.js — A custom React hook that handles the entire Razorpay payment flow.
//
// How the payment flow works:
//   Step 1: Load the Razorpay script into the browser (only the first time)
//   Step 2: Call our backend to create a payment order and get an order ID
//   Step 3: Open the Razorpay checkout popup
//   Step 4: After the user pays, Razorpay calls our handler function
//   Step 5: We call our backend to verify the payment is genuine
//   Step 6: Call onSuccess or onFailure based on the result

import { useState, useCallback } from 'react';
import api from './api';

// Loads the Razorpay checkout script into the page.
// Only loads it once — if it's already loaded, returns true immediately.
function loadRazorpayScript() {
  return new Promise(function (resolve) {
    // If already loaded, no need to load again
    if (window.Razorpay) {
      return resolve(true);
    }

    // Create a <script> tag and add it to the page
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = function () { resolve(true); };   // Script loaded successfully
    script.onerror = function () { resolve(false); }; // Script failed to load
    document.body.appendChild(script);
  });
}

// Check if we are using a test key (starts with "rzp_test_")
// In test mode we show only card and net banking (UPI doesn't work in test mode)
function isTestKey(key) {
  return key && key.startsWith('rzp_test_');
}

// The custom hook — call this inside any component that needs payments
export function useRazorpay() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // openPayment — opens the Razorpay payment popup
  // Parameters:
  //   listingId  — which item is being paid for
  //   rentalId   — set this if paying for a rental (optional)
  //   onSuccess  — function to call if payment succeeds
  //   onFailure  — function to call if payment fails or is cancelled
  const openPayment = useCallback(async function ({ listingId, rentalId = null, onSuccess, onFailure }) {
    setLoading(true);
    setError('');

    try {
      // Step 1: Load the Razorpay script
      const scriptLoaded = await loadRazorpayScript();
      if (!scriptLoaded) {
        setError('Failed to load payment gateway. Check your internet connection.');
        setLoading(false);
        return;
      }

      // Step 2: Ask our backend to create a Razorpay order
      // The backend returns an orderId, amount, and the public key
      const response = await api.post('/payments/create-order', {
        listingId: listingId,
        rentalId: rentalId
      });
      const orderData = response.data;

      const testMode = isTestKey(orderData.keyId);

      // Step 3: Configure the Razorpay popup
      // In test mode: show only card and net banking (UPI doesn't work in test)
      // In live mode: show all payment methods

      // Build the display blocks based on test vs live mode
      let displayBlocks = {
        card: { name: 'Pay by Card', instruments: [{ method: 'card' }] },
        nb:   { name: 'Net Banking', instruments: [{ method: 'netbanking' }] }
      };
      let displaySequence = ['block.card', 'block.nb'];

      if (!testMode) {
        // Add UPI and wallets in live mode
        displayBlocks.upi = { name: 'UPI', instruments: [{ method: 'upi' }] };
        displayBlocks.wallet = { name: 'Wallets', instruments: [{ method: 'wallet' }] };
        displaySequence = ['block.upi', 'block.card', 'block.nb', 'block.wallet'];
      }

      const options = {
        key: orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency,
        name: 'TradeHub Campus Marketplace',
        description: orderData.listingTitle,
        order_id: orderData.orderId,
        theme: { color: '#0F9D9D' },

        // In test mode, pre-fill with dummy details so payment is easier to test
        prefill: testMode ? {
          name: 'Test Buyer',
          email: 'test@tradehub.com',
          contact: '9999999999',
          method: 'card'
        } : {},

        config: {
          display: {
            blocks: displayBlocks,
            sequence: displaySequence,
            preferences: { show_default_blocks: false }
          }
        },

        modal: {
          backdropclose: false,  // Clicking outside the popup does not close it
          escape: true,          // Pressing Escape closes it
          handleback: true,
          confirm_close: true,
          ondismiss: function () {
            setLoading(false);
            if (onFailure) onFailure('Payment cancelled.');
          }
        },

        // Step 4: This runs when Razorpay says the payment succeeded
        handler: async function (razorpayResponse) {
          try {
            // Step 5: Verify the payment on our backend
            // We send the 3 IDs that Razorpay gives us
            // The backend checks the signature to confirm it's genuine
            const verifyResponse = await api.post('/payments/verify', {
              razorpayOrderId: razorpayResponse.razorpay_order_id,
              razorpayPaymentId: razorpayResponse.razorpay_payment_id,
              razorpaySignature: razorpayResponse.razorpay_signature
            });

            setLoading(false);

            // Step 6: Payment verified — call the success callback
            if (onSuccess) {
              onSuccess(verifyResponse.data);
            }
          } catch (verifyError) {
            setLoading(false);
            const errorMessage = verifyError.response?.data?.msg || 'Payment verification failed.';
            setError(errorMessage);
            if (onFailure) onFailure(errorMessage);
          }
        }
      };

      // Create the Razorpay instance and handle payment failures
      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', function (failureResponse) {
        setLoading(false);
        const errorMessage = failureResponse.error?.description || 'Payment failed.';
        setError(errorMessage);
        if (onFailure) onFailure(errorMessage);
      });

      // Open the checkout popup
      rzp.open();

    } catch (err) {
      setLoading(false);
      const errorMessage = err.response?.data?.msg || 'Could not initiate payment. Please try again.';
      setError(errorMessage);
      if (onFailure) onFailure(errorMessage);
    }
  }, []);

  return { openPayment, loading, error, setError };
}

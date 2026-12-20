import { STORE_POLICY } from '../shared/store-policy';
import { Component, OnInit, inject, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { of } from 'rxjs';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { CartService, CartItem } from '../cart.service';
import { CheckoutService, CheckoutPreviewResponse, CreateOrderRequest } from '../checkout.service';
import { CustomerAuthService } from '../shared/customer-auth.service';

@Component({
  selector: 'tch-checkout',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, RouterLink],
  templateUrl: './checkout.component.html',
  styleUrls: ['./checkout.component.css']
})
export class CheckoutComponent implements OnInit {
  readonly policy = STORE_POLICY;
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly cartService = inject(CartService);
  private readonly checkoutService = inject(CheckoutService);
  private readonly customerAuthService = inject(CustomerAuthService);
  private readonly destroyRef = inject(DestroyRef);

  cartItems: CartItem[] = [];
  preview: CheckoutPreviewResponse | null = null;

  isLoadingPreview = true;
  isSubmitting = false;
  errorMessage = '';
  validationErrors: string[] = [];

  // Coupon entry. `appliedCoupon` is only set after the server has accepted the code.
  couponInput = '';
  appliedCoupon: string | null = null;
  couponError = '';
  isApplyingCoupon = false;

  // Idempotency key for the current order content. It changes only when the content
  // changes, so a retry of the same request reuses it, and a changed cart never
  // reuses the key of an earlier, different order.
  idempotencyKey = '';
  private idempotencyContent = '';

  checkoutForm: FormGroup = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
    phone: ['', [Validators.required, Validators.pattern(/^[6-9]\d{9}$/)]],
    email: ['', [Validators.email]],
    addressLine1: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(200)]],
    addressLine2: ['', [Validators.maxLength(200)]],
    landmark: ['', [Validators.maxLength(100)]],
    city: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
    state: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
    pincode: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
    paymentMethod: ['ONLINE', [Validators.required]],
    notes: ['', [Validators.maxLength(500)]]
  });

  indianStates: string[] = [
    'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh',
    'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka',
    'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram',
    'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu',
    'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
    'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Puducherry', 'Chandigarh'
  ];

  /**
   * Returns the idempotency key for the current order content. A new key is generated
   * only when the order-determining content differs from the last submission, so a
   * retry of the same request reuses its key, while a changed cart or address never
   * reuses the key of a different order.
   */
  private resolveIdempotencyKey(formVal: any): string {
    const content = JSON.stringify({
      customer: {
        name: formVal.name?.trim(),
        phone: formVal.phone?.trim(),
        email: formVal.email?.trim() || null
      },
      shipping: {
        addressLine1: formVal.addressLine1?.trim(),
        addressLine2: formVal.addressLine2?.trim() || null,
        landmark: formVal.landmark?.trim() || null,
        city: formVal.city?.trim(),
        state: formVal.state?.trim(),
        pincode: formVal.pincode?.trim()
      },
      paymentMethod: formVal.paymentMethod,
      notes: formVal.notes?.trim() || null,
      coupon: this.appliedCoupon,
      items: this.cartItems
        .map(item => ({ variantId: item.variantId, quantity: item.quantity }))
        .sort((a, b) => String(a.variantId).localeCompare(String(b.variantId)))
    });

    if (content !== this.idempotencyContent) {
      this.idempotencyKey = this.checkoutService.generateIdempotencyKey();
      this.idempotencyContent = content;
    }

    return this.idempotencyKey;
  }

  ngOnInit(): void {
    this.idempotencyKey = this.checkoutService.generateIdempotencyKey();

    // Subscribe reactively to cart changes (e.g. changes made in mini-cart drawer)
    const cart$ = this.cartService.cart$ || of(this.cartService.items || []);
    cart$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(items => {
      const prevItems = this.cartItems;
      this.cartItems = items || [];

      if (!this.cartItems.length) {
        this.preview = null;
        this.isLoadingPreview = false;
        return;
      }

      // Check if item contents changed from previous state before recalculating preview
      const changed = !prevItems || prevItems.length !== this.cartItems.length ||
        this.cartItems.some((it, idx) => !prevItems[idx] || prevItems[idx].variantId !== it.variantId || prevItems[idx].quantity !== it.quantity);

      if (changed || !this.preview) {
        this.loadPreview();
      }
    });

    // Reactively prefill customer information when customer signs in
    const customer$ = this.customerAuthService.currentCustomer$ || of(this.customerAuthService.currentCustomer);
    customer$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(cust => {
      if (!cust) return;
      const currentVals = this.checkoutForm.value;
      if (!currentVals.name && cust.name) {
        this.checkoutForm.patchValue({ name: cust.name });
      }
      if (!currentVals.phone && cust.phone) {
        const cleanPhone = cust.phone.replace(/\D/g, '').slice(-10);
        this.checkoutForm.patchValue({ phone: cleanPhone });
      }
      if (!currentVals.email && cust.email) {
        this.checkoutForm.patchValue({ email: cust.email });
      }
    });
  }

  loadPreview(): void {
    this.isLoadingPreview = true;
    this.errorMessage = '';

    const previewItems = this.cartItems.map(item => ({
      variantId: item.variantId,
      quantity: item.quantity
    }));

    this.checkoutService.previewCheckout(previewItems, {
      couponCode: this.appliedCoupon,
      phone: this.checkoutForm?.value?.phone || null
    }).subscribe({
      next: (res) => {
        this.preview = res;
        this.isLoadingPreview = false;
        // A coupon that no longer applies (cart changed, phone already used it) is dropped with a reason.
        if (this.appliedCoupon && !res.coupon?.applied) {
          this.couponError = res.coupon?.error || 'This coupon can no longer be applied.';
          this.appliedCoupon = null;
          this.loadPreview();
        }
      },
      error: (err) => {
        this.isLoadingPreview = false;
        this.errorMessage = err.error?.message || 'Unable to calculate server order preview. Please review your cart.';
      }
    });
  }

  applyCoupon(): void {
    const code = this.couponInput.trim().toUpperCase();
    if (!code || this.isApplyingCoupon || !this.cartItems.length) {
      return;
    }
    this.isApplyingCoupon = true;
    this.couponError = '';

    const previewItems = this.cartItems.map(item => ({ variantId: item.variantId, quantity: item.quantity }));
    this.checkoutService.previewCheckout(previewItems, {
      couponCode: code,
      phone: this.checkoutForm.value.phone || null
    }).subscribe({
      next: (res) => {
        this.isApplyingCoupon = false;
        if (res.coupon?.applied) {
          this.appliedCoupon = res.coupon.code || code;
          this.couponInput = '';
          this.preview = res;
        } else {
          this.couponError = res.coupon?.error || 'This coupon code is not valid.';
        }
      },
      error: (err) => {
        this.isApplyingCoupon = false;
        this.couponError = err.error?.message || 'Could not check the coupon. Please try again.';
      }
    });
  }

  removeCoupon(): void {
    this.appliedCoupon = null;
    this.couponError = '';
    this.loadPreview();
  }

  onSubmit(): void {
    this.errorMessage = '';
    this.validationErrors = [];

    if (this.checkoutForm.invalid) {
      this.checkoutForm.markAllAsTouched();
      this.collectValidationErrors();
      return;
    }

    if (!this.cartItems.length) {
      this.errorMessage = 'Your cart is empty.';
      return;
    }

    if (this.isSubmitting) {
      return;
    }

    this.isSubmitting = true;

    const formVal = this.checkoutForm.value;
    const orderPayload: CreateOrderRequest = {
      customer: {
        name: formVal.name.trim(),
        phone: formVal.phone.trim(),
        email: formVal.email ? formVal.email.trim() : undefined
      },
      shippingAddress: {
        name: formVal.name.trim(),
        phone: formVal.phone.trim(),
        addressLine1: formVal.addressLine1.trim(),
        addressLine2: formVal.addressLine2 ? formVal.addressLine2.trim() : undefined,
        landmark: formVal.landmark ? formVal.landmark.trim() : undefined,
        city: formVal.city.trim(),
        state: formVal.state.trim(),
        pincode: formVal.pincode.trim(),
        country: 'India'
      },
      billingAddress: {
        name: formVal.name.trim(),
        phone: formVal.phone.trim(),
        addressLine1: formVal.addressLine1.trim(),
        city: formVal.city.trim(),
        state: formVal.state.trim(),
        pincode: formVal.pincode.trim(),
        country: 'India'
      },
      items: this.cartItems.map(item => ({
        variantId: item.variantId,
        quantity: item.quantity
      })),
      paymentMethod: formVal.paymentMethod,
      notes: formVal.notes ? formVal.notes.trim() : undefined,
      couponCode: this.appliedCoupon || undefined,
      idempotencyKey: this.resolveIdempotencyKey(formVal)
    };

    this.checkoutService.createOrder(orderPayload).subscribe({
      next: async (res) => {
        const orderNumber = res.order.order_number;
        const guestToken = res.guestAccessToken;

        // Persist guest token securely with server-side expiry
        if (guestToken) {
          this.checkoutService.saveGuestToken(orderNumber, guestToken);
        }

        // Save a recoverable snapshot BEFORE clearing active cart
        this.cartService.saveCartSnapshot(orderNumber);

        // Check if gateway timeout occurred during initial order creation (HTTP 202)
        if ((res as any).code === 'GATEWAY_AMBIGUOUS_TIMEOUT' || (res as any).gatewayStatus === 'GATEWAY_AMBIGUOUS_TIMEOUT') {
          this.isSubmitting = false;
          this.router.navigate(['/orders', orderNumber]);
          return;
        }

        if (formVal.paymentMethod === 'COD') {
          // COD: clear active cart only after order confirmed and token persisted
          this.cartService.clearCart();
          this.router.navigate(['/orders', orderNumber]);
          return;
        }

        // ONLINE PAYMENT:
        if (res.cashfree?.paymentSessionId) {
          try {
            // Launch Cashfree SDK
            await this.checkoutService.launchCashfreePayment(res.cashfree.paymentSessionId, (res.cashfree as any).mode);
            // Clear active cart as gateway takes over
            this.cartService.clearCart();
          } catch (sdkError: any) {
            console.error('Cashfree launch error:', sdkError);
            this.isSubmitting = false;
            // Preserving active cart because SDK launch failed
            // Fall back to order confirmation status page with retry action
            this.router.navigate(['/orders', orderNumber]);
          }
        } else {
          this.cartService.clearCart();
          this.router.navigate(['/orders', orderNumber]);
        }
      },
      error: (err) => {
        this.isSubmitting = false;

        // Check if ambiguous timeout response returned recoverable order and guest token
        if (err.status === 202 || err.error?.code === 'GATEWAY_AMBIGUOUS_TIMEOUT') {
          const orderNumber = err.error?.order?.order_number;
          const guestToken = err.error?.guestAccessToken;
          if (orderNumber && guestToken) {
            this.checkoutService.saveGuestToken(orderNumber, guestToken);
            this.cartService.saveCartSnapshot(orderNumber);
            this.router.navigate(['/orders', orderNumber]);
            return;
          }
        }

        if (err.status === 409 && err.error?.code === 'IDEMPOTENCY_REPLAY_UNAUTHORIZED') {
          this.errorMessage = 'A checkout attempt with this request has already been recorded. Please check your order status or contact support.';
          return;
        }

        if (err.status === 504 || err.status === 502) {
          this.errorMessage = 'The payment gateway is verifying your request (timeout). Please do not place a duplicate order. Check your order status.';
          return;
        }

        // The server re-checks the coupon when the order is created. If it was refused, say why,
        // drop it, and refresh the totals so the customer can decide again.
        if (typeof err.error?.code === 'string' && err.error.code.startsWith('COUPON_')) {
          this.couponError = err.error.message || 'This coupon can no longer be applied.';
          this.appliedCoupon = null;
          this.errorMessage = 'Your coupon could not be applied, so the total has changed. Please review it and place the order again.';
          this.loadPreview();
          return;
        }

        this.errorMessage = err.error?.message || 'Failed to place order. Please review your details and try again.';
      }
    });
  }

  private collectValidationErrors(): void {
    const f = this.checkoutForm.controls;
    if (f['name'].errors) this.validationErrors.push('Please enter a valid full name (minimum 2 characters).');
    if (f['phone'].errors) this.validationErrors.push('Please enter a valid 10-digit Indian mobile number (starts with 6-9).');
    if (f['email'].errors) this.validationErrors.push('Please enter a valid email address.');
    if (f['addressLine1'].errors) this.validationErrors.push('Please enter a valid delivery address (minimum 5 characters).');
    if (f['city'].errors) this.validationErrors.push('Please enter your city.');
    if (f['state'].errors) this.validationErrors.push('Please select or enter your state.');
    if (f['pincode'].errors) this.validationErrors.push('Please enter a valid 6-digit Indian PIN code.');
  }
}

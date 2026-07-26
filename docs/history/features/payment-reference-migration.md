# Payment Reference Migration

**Source:** `ui-admin.md §3`  
**Status:** ✅ Implemented

Rename the narrow `stripePaymentIntentId` column to a generic `paymentReference` that can hold Stripe Session IDs (`cs_...`), PaymentIntent IDs (`pi_...`), or sandbox intent IDs (`sandbox_intent_...`). Fix metadata propagation from Stripe Checkout Sessions to PaymentIntents.

## Changes

### Schema
- `Transaction.paymentReference` (was `stripePaymentIntentId`) — nullable `String`

### Backend
- Webhook handler (`webhooks.routes.ts`) writes `paymentReference` instead of `stripePaymentIntentId`
- `payments.service.ts` `confirmSandboxIntent` writes `paymentReference: intentId` on the TOPUP transaction
- `createStripeCheckoutSession` uses `payment_intent_data.metadata` (not top-level `metadata`) so the `wristbandUuid` propagates to the PaymentIntent that arrives in the webhook

### Frontend
- Transactions tab displays `paymentReference` column

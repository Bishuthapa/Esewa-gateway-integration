# eSewa Payment Gateway

A Next.js (App Router) example of taking payments through **eSewa ePay v2**: payment
initiation, the success and failure callbacks, and **server-side verification** of every
payment before it is treated as paid.

Write-up: [eSewa payments in Next.js, including the part most examples skip](https://www.bishesh-thapa.com.np/blog/esewa-payments-nextjs)

## Run it

```bash
cd ride
cp .env.example .env.local   # sandbox values, ready to use
npm install
npm run dev                  # http://localhost:3000
```

Sandbox login on eSewa's page: eSewa ID `9711111111`, password `Nepal@123`, token `123456`.

## How it works

1. `POST /api/payment/initiate` validates the amount, adds 13% VAT, signs
   `total_amount,transaction_uuid,product_code` with HMAC-SHA256 and saves a pending order.
2. The browser posts a hidden form with those fields to eSewa.
3. eSewa redirects to `/success?data=<base64 JSON>` or to `/failure`.
4. `/success` is a server component. Before showing "paid" it checks:
   - the **signature** of `data`, which must cover every field the page relies on, `status` included,
   - that it matches a **pending order** this server created, for the same amount,
   - eSewa's **status API** says `COMPLETE`.

   Each order is marked paid once; reloading the page shows the result without processing it again.

| File | What it does |
|---|---|
| `src/lib/esewa/signature.ts` | HMAC-SHA256 signing (request and response) |
| `src/lib/esewa/verify.ts` | response decode + signature check, status API call |
| `src/lib/orders.ts` | demo order store (in memory) |
| `src/app/api/payment/initiate/route.ts` | builds and signs the payment request |
| `src/app/success/page.tsx` | verifies the payment on the server |

## Before using it for real

- `src/lib/orders.ts` keeps orders in server memory: they are lost on restart and not shared
  between instances. Replace it with your database.
- Add a background job that re-checks orders still `PENDING` after a few minutes with the status
  API: customers sometimes pay and close the tab before the redirect.
- Switch the URLs, product code and secret key to the production values from eSewa.

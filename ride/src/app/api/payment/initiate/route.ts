import { signFields } from "@/lib/esewa/signature";
import { createOrder } from "@/lib/orders";
import { NextResponse } from "next/server";
import { v4 as uuidv4 } from "uuid";

export async function POST(req: Request) {
    try {
        const { amount, name, email } = await req.json();

        if (!amount || !name || !email) {
            return NextResponse.json(
                { error: "Missing required fields" },
                { status: 400 }
            );
        }

        const numericAmount = Number(amount);
        if (!Number.isFinite(numericAmount) || numericAmount < 1) {
            return NextResponse.json(
                { error: "Invalid amount" },
                { status: 400 }
            );
        }

        // ESEWA_STATUS_URL is only used after payment, but check it now: without it
        // the customer could pay and we couldn't confirm it.
        if (
            !process.env.ESEWA_BASE_URL ||
            !process.env.ESEWA_STATUS_URL ||
            !process.env.ESEWA_MERCHANT_ID ||
            !process.env.NEXT_PUBLIC_APP_URL
        ) {
            return NextResponse.json(
                { error: "Payment configuration missing" },
                { status: 500 }
            );
        }

        // Format every amount once and use the same strings for signing and sending:
        // eSewa rejects "113" signed but "113.00" sent (ES104), and requires
        // total = amount + tax + service charge + delivery charge (ES704).
        const baseAmount = Number(numericAmount.toFixed(2));
        const taxAmount = Number((baseAmount * 0.13).toFixed(2));
        const totalAmount = Number((baseAmount + taxAmount).toFixed(2));

        const params: Record<string, string> = {
            amount: baseAmount.toFixed(2),
            tax_amount: taxAmount.toFixed(2),
            product_service_charge: "0.00",
            product_delivery_charge: "0.00",
            total_amount: totalAmount.toFixed(2),
            transaction_uuid: uuidv4(),
            product_code: process.env.ESEWA_MERCHANT_ID,
            success_url: `${process.env.NEXT_PUBLIC_APP_URL}/success`,
            failure_url: `${process.env.NEXT_PUBLIC_APP_URL}/failure`,
            signed_field_names: "total_amount,transaction_uuid,product_code",
        };
        params.signature = signFields(params, params.signed_field_names.split(","));

        // Remember what we asked for, so the success page can check the payment matches.
        createOrder(params.transaction_uuid, params.total_amount);

        return NextResponse.json({
            paymentUrl: `${process.env.ESEWA_BASE_URL}/api/epay/main/v2/form`,
            params,
        });
    } catch (error) {
        console.error("Payment error:", error);
        return NextResponse.json(
            { error: "Payment failed" },
            { status: 500 }
        );
    }
}

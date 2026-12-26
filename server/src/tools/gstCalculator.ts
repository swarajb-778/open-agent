import { tool } from 'langchain'
import { z } from 'zod'

const currencyFormatter = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
});

export default tool(
    async ({ amount, mode, sameState = true, ratePercent }) => {
        const amountInPaise = Math.round(amount * 100);
        let basePrice: number;
        let gstAmount: number;
        let totalAmount: number;
        let sgst: number = 0
        let cgst: number = 0
        let igst: number = 0
        if (mode === 'add') {
            basePrice = amountInPaise;
            totalAmount = Math.round(
                (amountInPaise * (100 + ratePercent)) / 100
            );

            gstAmount = totalAmount - basePrice;
        } else {
            totalAmount = amountInPaise;
            basePrice = Math.round(amountInPaise / (1 + (ratePercent / 100)));
            gstAmount = totalAmount - basePrice;
        }

        if (sameState) {
            sgst = Math.floor(gstAmount / 2);
            cgst = gstAmount - sgst;
        } else {
            igst = gstAmount;
        }

        const inr = (paise: number) =>
            currencyFormatter.format(paise / 100);

        const split = sameState
            ? `CGST ${inr(cgst)}, SGST ${inr(sgst)}`
            : `IGST ${inr(igst)}`;

        return `Base price ${inr(basePrice)}, GST ${inr(gstAmount)} (${split}), total ${inr(totalAmount)}.`;
    }, {
    name: 'gst_calculator',
    description: 'Calculate GST when a user wants to add GST to a price or remove GST from a GST-inclusive price, including the CGST, SGST, or IGST breakdown.',
    schema: z.object({
        amount: z.number().positive().max(1_000_000_000).describe('Amount in INR. Example: 1180'),
        mode: z.enum(['add', 'remove']).describe('Whether to add GST to the amount or remove GST from a GST-inclusive amount. Example: add'),
        sameState: z.boolean().default(true).describe('Whether the seller and buyer are in the same state. Example: true'),
        ratePercent: z.number().min(0).max(100).describe('GST percentage supplied by the user. Example: 18')
    })
}
)
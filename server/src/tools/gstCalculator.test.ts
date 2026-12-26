import { describe, expect, it } from 'vitest';
import gstCalculator from './gstCalculator.js';

describe('gst_calculator', () => {
    describe('GST addition', () => {
        it('should add 18% GST to ₹1,000', async () => {
            const result = await gstCalculator.invoke({
                amount: 1000,
                mode: 'add',
                sameState: true,
                ratePercent: 18,
            });

            expect(result).toBe(
                'Base price ₹1,000.00, GST ₹180.00 (CGST ₹90.00, SGST ₹90.00), total ₹1,180.00.'
            );
        });

        it('should calculate IGST for an inter-state transaction', async () => {
            const result = await gstCalculator.invoke({
                amount: 1000,
                mode: 'add',
                sameState: false,
                ratePercent: 18,
            });

            expect(result).toBe(
                'Base price ₹1,000.00, GST ₹180.00 (IGST ₹180.00), total ₹1,180.00.'
            );
            expect(result).not.toContain('CGST');
            expect(result).not.toContain('SGST');
        });
    });

    describe('GST removal', () => {
        it('should remove 18% GST from ₹1,180', async () => {
            const result = await gstCalculator.invoke({
                amount: 1180,
                mode: 'remove',
                sameState: true,
                ratePercent: 18,
            });

            expect(result).toBe(
                'Base price ₹1,000.00, GST ₹180.00 (CGST ₹90.00, SGST ₹90.00), total ₹1,180.00.'
            );
        });

        it('should extract IGST from an inter-state amount', async () => {
            const result = await gstCalculator.invoke({
                amount: 1180,
                mode: 'remove',
                sameState: false,
                ratePercent: 18,
            });

            expect(result).toBe(
                'Base price ₹1,000.00, GST ₹180.00 (IGST ₹180.00), total ₹1,180.00.'
            );
        });
    });

    describe('GST breakdown', () => {
        it('should default sameState to true', async () => {
            const result = await gstCalculator.invoke({
                amount: 1000,
                mode: 'add',
                ratePercent: 18,
            });

            expect(result).toContain('(CGST ₹90.00, SGST ₹90.00)');
            expect(result).not.toContain('IGST');
        });

        it('should preserve an odd paise GST amount during splitting', async () => {
            const result = await gstCalculator.invoke({
                amount: 0.05,
                mode: 'add',
                sameState: true,
                ratePercent: 10,
            });

            expect(result).toBe(
                'Base price ₹0.05, GST ₹0.01 (CGST ₹0.01, SGST ₹0.00), total ₹0.06.'
            );
        });

        it('should return only IGST for inter-state transactions', async () => {
            const result = await gstCalculator.invoke({
                amount: 500,
                mode: 'add',
                sameState: false,
                ratePercent: 12,
            });

            expect(result).toBe(
                'Base price ₹500.00, GST ₹60.00 (IGST ₹60.00), total ₹560.00.'
            );
            expect(result).not.toContain('CGST');
            expect(result).not.toContain('SGST');
        });
    });

    describe('GST rate boundaries', () => {
        it('should handle 0% GST', async () => {
            const result = await gstCalculator.invoke({
                amount: 1000,
                mode: 'add',
                sameState: true,
                ratePercent: 0,
            });

            expect(result).toBe(
                'Base price ₹1,000.00, GST ₹0.00 (CGST ₹0.00, SGST ₹0.00), total ₹1,000.00.'
            );
        });

        it('should handle 100% GST', async () => {
            const result = await gstCalculator.invoke({
                amount: 100,
                mode: 'add',
                sameState: true,
                ratePercent: 100,
            });

            expect(result).toBe(
                'Base price ₹100.00, GST ₹100.00 (CGST ₹50.00, SGST ₹50.00), total ₹200.00.'
            );
        });

        it('should correctly remove 100% GST', async () => {
            const result = await gstCalculator.invoke({
                amount: 200,
                mode: 'remove',
                sameState: false,
                ratePercent: 100,
            });

            expect(result).toBe(
                'Base price ₹100.00, GST ₹100.00 (IGST ₹100.00), total ₹200.00.'
            );
        });
    });

    describe('Financial invariants', () => {
        it.each([
            { amount: 1000, ratePercent: 5, gst: '₹50.00', total: '₹1,050.00' },
            { amount: 2500, ratePercent: 12, gst: '₹300.00', total: '₹2,800.00' },
            { amount: 1000, ratePercent: 18, gst: '₹180.00', total: '₹1,180.00' },
            { amount: 5000, ratePercent: 28, gst: '₹1,400.00', total: '₹6,400.00' },
        ])(
            'should maintain base price + GST = total when adding GST',
            async ({ amount, ratePercent, gst, total }) => {
                const result = await gstCalculator.invoke({
                    amount,
                    mode: 'add',
                    sameState: true,
                    ratePercent,
                });

                expect(result).toContain(`GST ${gst}`);
                expect(result).toContain(`total ${total}`);
            }
        );

        it.each([
            { amount: 1050, ratePercent: 5, base: '₹1,000.00', gst: '₹50.00' },
            { amount: 1120, ratePercent: 12, base: '₹1,000.00', gst: '₹120.00' },
            { amount: 1180, ratePercent: 18, base: '₹1,000.00', gst: '₹180.00' },
            { amount: 1280, ratePercent: 28, base: '₹1,000.00', gst: '₹280.00' },
        ])(
            'should maintain base price + GST = total when removing GST',
            async ({ amount, ratePercent, base, gst }) => {
                const result = await gstCalculator.invoke({
                    amount,
                    mode: 'remove',
                    sameState: true,
                    ratePercent,
                });

                expect(result).toContain(`Base price ${base}`);
                expect(result).toContain(`GST ${gst}`);
                expect(result).toContain(`total ₹${amount.toLocaleString('en-IN')}.00`);
            }
        );

        it('should ensure CGST + SGST equals total GST', async () => {
            const result = await gstCalculator.invoke({
                amount: 1000,
                mode: 'add',
                sameState: true,
                ratePercent: 18,
            });

            expect(result).toContain(
                'GST ₹180.00 (CGST ₹90.00, SGST ₹90.00)'
            );
        });

        it('should ensure IGST equals total GST', async () => {
            const result = await gstCalculator.invoke({
                amount: 1000,
                mode: 'add',
                sameState: false,
                ratePercent: 18,
            });

            expect(result).toContain('GST ₹180.00 (IGST ₹180.00)');
        });
    });

    describe('Input validation', () => {
        const invokeInvalid = (input: unknown) =>
            gstCalculator.invoke(input as never);

        it('should reject zero amount', async () => {
            await expect(
                invokeInvalid({
                    amount: 0,
                    mode: 'add',
                    ratePercent: 18,
                })
            ).rejects.toThrow();
        });

        it('should reject negative amount', async () => {
            await expect(
                invokeInvalid({
                    amount: -100,
                    mode: 'add',
                    ratePercent: 18,
                })
            ).rejects.toThrow();
        });

        it('should reject amount exceeding ₹1 billion', async () => {
            await expect(
                invokeInvalid({
                    amount: 1_000_000_001,
                    mode: 'add',
                    ratePercent: 18,
                })
            ).rejects.toThrow();
        });

        it('should reject negative GST rates', async () => {
            await expect(
                invokeInvalid({
                    amount: 1000,
                    mode: 'add',
                    ratePercent: -1,
                })
            ).rejects.toThrow();
        });

        it('should reject GST rates exceeding 100%', async () => {
            await expect(
                invokeInvalid({
                    amount: 1000,
                    mode: 'add',
                    ratePercent: 101,
                })
            ).rejects.toThrow();
        });

        it('should reject invalid calculation modes', async () => {
            await expect(
                invokeInvalid({
                    amount: 1000,
                    mode: 'invalid',
                    ratePercent: 18,
                })
            ).rejects.toThrow();
        });

        it('should reject non-boolean sameState', async () => {
            await expect(
                invokeInvalid({
                    amount: 1000,
                    mode: 'add',
                    sameState: 'yes',
                    ratePercent: 18,
                })
            ).rejects.toThrow();
        });

        it('should reject infinite amounts', async () => {
            await expect(
                invokeInvalid({
                    amount: Infinity,
                    mode: 'add',
                    ratePercent: 18,
                })
            ).rejects.toThrow();
        });

        it('should reject NaN amounts', async () => {
            await expect(
                invokeInvalid({
                    amount: NaN,
                    mode: 'add',
                    ratePercent: 18,
                })
            ).rejects.toThrow();
        });
    });
});

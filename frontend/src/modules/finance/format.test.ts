import { describe, expect, it } from 'vitest';
import { kpiRupees, rupees } from './format';

describe('KPI currency formatting', () => {
    it('omits trailing .00 in Indian currency grouping', () => {
        expect(kpiRupees(14150000)).toBe('₹1,41,500');
        expect(kpiRupees(1250000)).toBe('₹12,500');
        expect(kpiRupees(0)).toBe('₹0');
    });
    it('preserves actual paise and negative amounts', () => {
        expect(kpiRupees(123450)).toBe('₹1,234.50');
        expect(kpiRupees(-123450)).toBe('-₹1,234.50');
        expect(kpiRupees('101')).toBe('₹1.01');
    });
    it('does not change the invoice formatter', () => {
        expect(rupees(1250000)).toBe('₹12,500.00');
    });
});

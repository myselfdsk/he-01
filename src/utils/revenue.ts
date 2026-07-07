import { RevenueSettings } from '../SettingsContext';

export const calculatePlatformFee = (entryFee: number, revenueSettings: RevenueSettings): number => {
  if (!entryFee || entryFee <= 0) return 0;
  
  const tier = revenueSettings.tiers.find(t => {
    const minMatch = entryFee >= t.min;
    const maxMatch = t.max === null || entryFee <= t.max;
    return minMatch && maxMatch;
  });

  if (!tier) return 0;

  return (entryFee * tier.feePercentage) / 100;
};

export const calculateTotalFee = (entryFee: number, revenueSettings: RevenueSettings): number => {
  const platformFee = calculatePlatformFee(entryFee, revenueSettings);
  return entryFee + platformFee;
};

import { useAuth } from '../AuthContext';
import { DollarSign, IndianRupee, Euro, PoundSterling } from 'lucide-react';
import React from 'react';

export const getCurrencySymbol = (currencyCode: string = 'INR') => {
  const symbols: Record<string, string> = {
    USD: '$',
    INR: '₹',
    EUR: '€',
    GBP: '£',
  };
  return symbols[currencyCode] || symbols.INR;
};

export const getCurrencyIcon = (currencyCode: string = 'INR') => {
  const icons: Record<string, any> = {
    USD: DollarSign,
    INR: IndianRupee,
    EUR: Euro,
    GBP: PoundSterling,
  };
  return icons[currencyCode] || icons.INR;
};

export const formatCurrency = (amount: number, currencyCode: string = 'INR') => {
  const symbol = getCurrencySymbol(currencyCode);
  return `${symbol}${amount.toLocaleString()}`;
};

export const useCurrency = () => {
  const { profile } = useAuth();
  const currencyCode = profile?.preferences?.currency || 'INR';
  const currencySymbol = getCurrencySymbol(currencyCode);
  const CurrencyIcon = getCurrencyIcon(currencyCode);

  return {
    currencyCode,
    currencySymbol,
    CurrencyIcon,
    formatCurrency: (amount: number) => formatCurrency(amount, currencyCode),
  };
};

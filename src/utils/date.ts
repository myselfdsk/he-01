import { format, parseISO } from 'date-fns';

/**
 * Safely formats a date string, Date object, or Firestore Timestamp.
 * Returns 'N/A' if the date is missing, and 'Invalid Date' if it's invalid.
 */
export const safeFormat = (date: any, formatStr: string): string => {
  if (!date) return 'N/A';
  
  try {
    let dateObj: Date;
    if (typeof date === 'string') {
      dateObj = parseISO(date);
    } else if (date instanceof Date) {
      dateObj = date;
    } else if (date && typeof date.toDate === 'function') {
      dateObj = date.toDate();
    } else if (date && typeof date.seconds === 'number') {
      dateObj = new Date(date.seconds * 1000);
    } else {
      dateObj = new Date(date);
    }

    if (isNaN(dateObj.getTime())) return 'Invalid Date';
    return format(dateObj, formatStr);
  } catch (e) {
    return 'Invalid Date';
  }
};

/**
 * Returns the current quarter string (e.g., '2024-Q1').
 */
export const getCurrentQuarter = (): string => {
  const now = new Date();
  const year = now.getFullYear();
  const quarter = Math.floor(now.getMonth() / 3) + 1;
  return `${year}-Q${quarter}`;
};

/**
 * Returns the previous quarter string.
 */
export const getPreviousQuarter = (offset: number = 1): string => {
  const now = new Date();
  let year = now.getFullYear();
  let quarter = Math.floor(now.getMonth() / 3) + 1;
  
  for (let i = 0; i < offset; i++) {
    quarter--;
    if (quarter < 1) {
      quarter = 4;
      year--;
    }
  }
  
  return `${year}-Q${quarter}`;
};

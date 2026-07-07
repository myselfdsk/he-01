import React, { createContext, useContext, useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from './firebase';

interface SiteSettings {
  siteText: string;
  siteTitle: string;
  siteIcon: string;
  favicon: string;
  maintenanceMode: boolean;
}

export interface RevenueTier {
  min: number;
  max: number | null;
  feePercentage: number;
}

export interface RevenueSettings {
  tiers: RevenueTier[];
}

interface SettingsContextType {
  siteSettings: SiteSettings;
  revenueSettings: RevenueSettings;
  loading: boolean;
}

const defaultSettings: SiteSettings = {
  siteText: 'PlayZone',
  siteTitle: 'PlayZone - Esports Platform',
  siteIcon: '',
  favicon: '',
  maintenanceMode: false
};

const defaultRevenueSettings: RevenueSettings = {
  tiers: [
    { min: 0, max: 100, feePercentage: 10 },
    { min: 101, max: 500, feePercentage: 8 },
    { min: 501, max: 1000, feePercentage: 5 },
    { min: 1001, max: null, feePercentage: 5 }
  ]
};

const SettingsContext = createContext<SettingsContextType>({
  siteSettings: defaultSettings,
  revenueSettings: defaultRevenueSettings,
  loading: true
});

export const SettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(defaultSettings);
  const [revenueSettings, setRevenueSettings] = useState<RevenueSettings>(defaultRevenueSettings);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const [siteSnap, revenueSnap] = await Promise.all([
          getDoc(doc(db, 'settings', 'site_config')),
          getDoc(doc(db, 'settings', 'revenue_config'))
        ]);

        if (siteSnap.exists()) {
          setSiteSettings(siteSnap.data() as SiteSettings);
        }
        if (revenueSnap.exists()) {
          setRevenueSettings(revenueSnap.data() as RevenueSettings);
        }
      } catch (error) {
        console.error("Settings fetch error:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchSettings();
  }, []);

  // Update document title and favicon
  useEffect(() => {
    if (siteSettings.siteTitle) {
      document.title = siteSettings.siteTitle;
    }
    if (siteSettings.favicon) {
      const link: HTMLLinkElement | null = document.querySelector("link[rel*='icon']");
      if (link) {
        link.href = siteSettings.favicon;
      } else {
        const newLink = document.createElement('link');
        newLink.rel = 'icon';
        newLink.href = siteSettings.favicon;
        document.getElementsByTagName('head')[0].appendChild(newLink);
      }
    }
  }, [siteSettings]);

  return (
    <SettingsContext.Provider value={{ siteSettings, revenueSettings, loading }}>
      {children}
    </SettingsContext.Provider>
  );
};

export const useSettings = () => useContext(SettingsContext);

import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export const isSupabaseConfigured = !!(supabaseUrl && supabaseAnonKey);

if (!isSupabaseConfigured) {
  console.warn('[Supabase] Not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env');
} else {
  console.log('[Supabase] Client initialized:', supabaseUrl.split('//')[1]?.split('.')[0] + '...');
}

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;

class LocalDbFallback {
  private getStorageKey(collection: string, id: string) {
    return `sb_compat_${collection}_${id}`;
  }

  async getDoc(collection: string, id: string): Promise<any> {
    const dataStr = localStorage.getItem(this.getStorageKey(collection, id));
    return dataStr ? JSON.parse(dataStr) : null;
  }

  async setDoc(collection: string, id: string, data: any): Promise<void> {
    localStorage.setItem(this.getStorageKey(collection, id), JSON.stringify(data));
  }

  async updateDoc(collection: string, id: string, data: any): Promise<void> {
    const existing = await this.getDoc(collection, id) || {};
    const updated = { ...existing, ...data };
    await this.setDoc(collection, id, updated);
  }

  async deleteDoc(collection: string, id: string): Promise<void> {
    localStorage.removeItem(this.getStorageKey(collection, id));
  }

  async getDocs(collectionName: string): Promise<any[]> {
    const results: any[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(`sb_compat_${collectionName}_`)) {
        const id = key.substring(`sb_compat_${collectionName}_`.length);
        const dataStr = localStorage.getItem(key);
        if (dataStr) {
          results.push({ id, ...JSON.parse(dataStr) });
        }
      }
    }
    return results;
  }
}

export const fallbackDb = new LocalDbFallback();

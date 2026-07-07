import { supabase, isSupabaseConfigured, fallbackDb } from './client';

const _failedTables = new Set<string>();
const _missingColumns = new Set<string>();

function isTableNotFoundError(error: any): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  const desc = (error.description || '').toLowerCase();
  const details = (error.details || '').toLowerCase();
  return (
    msg.includes('schema cache') ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist') ||
    msg.includes('relation') ||
    desc.includes('schema cache') ||
    desc.includes('could not find the table') ||
    desc.includes('does not exist') ||
    desc.includes('relation') ||
    details.includes('schema cache') ||
    details.includes('could not find the table') ||
    details.includes('does not exist') ||
    details.includes('relation')
  );
}

function isColumnOrTableError(error: any): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  const desc = (error.description || '').toLowerCase();
  const details = (error.details || '').toLowerCase();
  const allTexts = `${msg} ${desc} ${details}`;
  return (
    allTexts.includes('schema cache') ||
    allTexts.includes('could not find') ||
    allTexts.includes('does not exist') ||
    allTexts.includes('relation') ||
    allTexts.includes('column') ||
    allTexts.includes('not found') ||
    allTexts.includes('invalid input syntax') ||
    allTexts.includes('violates foreign key')
  );
}

function shouldUseFallback(path: string): boolean {
  return !isSupabaseConfigured || !supabase || path === 'notifications' || _failedTables.has(path) || path.includes('/');
}

function getNestedValue(obj: any, path: string): any {
  if (!obj || !path) return undefined;
  return path.split('.').reduce((acc, part) => acc && acc[part], obj);
}

function applyConstraints(items: any[], constraints: QueryConstraint[]): any[] {
  let results = [...items];

  for (const c of constraints) {
    if (c.type === 'where' && c.field && c.op) {
      const field = c.field;
      const op = c.op;
      const val = c.value;

      results = results.filter(item => {
        const itemVal = field.includes('.') ? getNestedValue(item, field) : item[field];
        if (op === '==') return itemVal === val;
        if (op === '!=') return itemVal !== val;
        if (op === '>') return itemVal > val;
        if (op === '>=') return itemVal >= val;
        if (op === '<') return itemVal < val;
        if (op === '<=') return itemVal <= val;
        if (op === 'array-contains') {
          return Array.isArray(itemVal) && itemVal.includes(val);
        }
        if (op === 'array-contains-any') {
          return Array.isArray(itemVal) && Array.isArray(val) && val.some((v: any) => itemVal.includes(v));
        }
        if (op === 'in') {
          return Array.isArray(val) && val.includes(itemVal);
        }
        if (op === 'not-in') {
          return Array.isArray(val) && !val.includes(itemVal);
        }
        return true;
      });
    }
  }

  // Handle orderBy
  const orderByConstraint = constraints.find(c => c.type === 'orderBy');
  if (orderByConstraint && orderByConstraint.field) {
    const field = orderByConstraint.field;
    const direction = orderByConstraint.direction || 'asc';
    results.sort((a, b) => {
      let valA = field.includes('.') ? getNestedValue(a, field) : a[field];
      let valB = field.includes('.') ? getNestedValue(b, field) : b[field];

      // Handle Timestamp or Date string conversion
      if (valA && typeof valA.toDate === 'function') valA = valA.toDate();
      if (valB && typeof valB.toDate === 'function') valB = valB.toDate();

      if (valA === undefined || valA === null) return direction === 'asc' ? 1 : -1;
      if (valB === undefined || valB === null) return direction === 'asc' ? -1 : 1;

      if (valA < valB) return direction === 'asc' ? -1 : 1;
      if (valA > valB) return direction === 'asc' ? 1 : -1;
      return 0;
    });
  }

  // Handle startAfter
  const startAfterConstraint = constraints.find(c => c.type === 'startAfter');
  if (startAfterConstraint && startAfterConstraint.docSnap) {
    const lastDoc = startAfterConstraint.docSnap;
    const field = orderByConstraint?.field || 'id';
    const lastVal = field === 'id' ? lastDoc?.id : (field.includes('.') ? getNestedValue(lastDoc?.data(), field) : lastDoc?.data()?.[field]);

    if (lastVal !== undefined && lastVal !== null && lastVal !== '') {
      const idx = results.findIndex(item => {
        let itemVal = field === 'id' ? item.id : (field.includes('.') ? getNestedValue(item, field) : item[field]);
        return itemVal === lastVal;
      });
      if (idx !== -1) {
        results = results.slice(idx + 1);
      }
    }
  }

  // Handle limit
  const limitConstraint = constraints.find(c => c.type === 'limit');
  if (limitConstraint && limitConstraint.limitNum) {
    results = results.slice(0, limitConstraint.limitNum);
  }

  return results;
}

class AggregateQuerySnapshot {
  private _count: number;
  constructor(count: number) {
    this._count = count;
  }
  data() {
    return { count: this._count };
  }
}

export class CollectionReference {
  id: string;
  path: string;
  constructor(path: string) {
    this.path = path;
    this.id = path.split('/').pop() || '';
  }
}

export class DocumentReference {
  id: string;
  path: string;
  collectionPath: string;
  constructor(path: string, id: string) {
    this.path = `${path}/${id}`;
    this.id = id;
    this.collectionPath = path;
  }
}

export interface QueryConstraint {
  type: 'where' | 'orderBy' | 'limit' | 'startAfter';
  field?: string;
  op?: string;
  value?: any;
  direction?: 'asc' | 'desc';
  limitNum?: number;
  docSnap?: any;
}

class DocumentSnapshot {
  private _data: any;
  private _id: string;
  ref: DocumentReference;

  constructor(id: string, data: any, ref?: DocumentReference) {
    this._id = id;
    this._data = data;
    this.ref = ref || new DocumentReference('', id);
  }

  get id() { return this._id; }
  data() { return this._data; }
  exists() { return this._data !== null && this._data !== undefined; }
}

class QuerySnapshot {
  private _docs: any[];
  private _docChanges: any[];
  docs: any[];
  constructor(docs: any[]) {
    this._docs = docs;
    this.docs = docs;
    this._docChanges = docs.map(d => ({ type: 'added', doc: d }));
  }

  get size() { return this._docs.length; }
  get empty() { return this._docs.length === 0; }
  forEach(cb: (doc: any) => void) { this._docs.forEach(cb); }
  docChanges() { return this._docChanges; }
}

let _collectionCache: Record<string, any[]> = {};
let _listenerId = 0;
const _listeners: Record<string, Set<() => void>> = {};

function notifyListeners(path: string) {
  const set = _listeners[path];
  if (set) set.forEach(fn => fn());
}

function getSupabaseFieldQuery(path: string, field: string): string {
  if (!field) return '';
  if (field.includes('.')) {
    const parts = field.split('.');
    const parent = parts[0];
    const child = parts.slice(1).join('->');
    if (_missingColumns.has(`${path}:${parent}`)) {
      return `data->${parent}->>${child}`;
    } else {
      return `${parent}->>${child}`;
    }
  }
  if (_missingColumns.has(`${path}:${field}`)) {
    return `data->>${field}`;
  }
  return field;
}

async function querySupabase(path: string, constraints: QueryConstraint[] = []): Promise<any[]> {
  if (shouldUseFallback(path)) {
    const rawDocs = await fallbackDb.getDocs(path);
    return applyConstraints(rawDocs, constraints);
  }

  let query = supabase!.from(path).select('*');

  for (const c of constraints) {
    if (c.type === 'where' && c.field && c.op) {
      const operatorMap: Record<string, string> = {
        '==': 'eq',
        '!=': 'neq',
        '>': 'gt',
        '>=': 'gte',
        '<': 'lt',
        '<=': 'lte',
      };
      const fieldQuery = getSupabaseFieldQuery(path, c.field);
      if (c.op === 'array-contains') {
        query = query.filter(fieldQuery, 'cs', JSON.stringify([c.value]));
      } else if (c.op === 'array-contains-any') {
        query = query.overlaps(fieldQuery, c.value);
      } else if (c.op === 'in') {
        query = (query as any).in(fieldQuery, c.value);
      } else if (c.op === 'not-in') {
        query = (query as any).not.in(fieldQuery, c.value);
      } else if (operatorMap[c.op]) {
        query = (query as any)[operatorMap[c.op]](fieldQuery, c.value);
      } else {
        query = (query as any)[c.op](fieldQuery, c.value);
      }
    } else if (c.type === 'orderBy' && c.field) {
      const fieldQuery = getSupabaseFieldQuery(path, c.field);
      query = query.order(fieldQuery, { ascending: c.direction !== 'desc' });
    } else if (c.type === 'limit' && c.limitNum) {
      query = query.limit(c.limitNum);
    } else if (c.type === 'startAfter' && c.docSnap) {
      const lastDoc = c.docSnap;
      const field = c.field || 'id';
      const lastVal = field === 'id' ? lastDoc?.id : (field.includes('.') ? getNestedValue(lastDoc?.data(), field) : lastDoc?.data()?.[field]);
      if (lastVal !== undefined && lastVal !== null && lastVal !== '') {
        const fieldQuery = getSupabaseFieldQuery(path, field);
        query = query.gt(fieldQuery, lastVal);
      }
    }
  }

  const { data, error } = await query;
  if (error) {
    const msg = error.message || (error as any).details || '';
    const match = msg.match(/column "([^"]+)"/i) || msg.match(/Could not find the '([^']+)' column/i) || msg.match(/column [^.]+\.([^ ]+) does not exist/i);
    if (match && match[1]) {
      const missingCol = match[1];
      console.warn(`[Firestore Emulator] Column "${missingCol}" does not exist in "${path}" during query. Retrying with JSONB path.`);
      _missingColumns.add(`${path}:${missingCol}`);
      return querySupabase(path, constraints);
    }

    if (isColumnOrTableError(error)) {
      console.warn(`[Firestore Emulator] Schema/table error on "${path}". Falling back to local storage. Error:`, error);
      _failedTables.add(path);
      const rawDocs = await fallbackDb.getDocs(path);
      return applyConstraints(rawDocs, constraints);
    }
    console.warn(`Supabase query error on "${path}":`, error);
    return [];
  }
  return data || [];
}

export function query(...args: any[]) {
  const collectionRef = args[0];
  const constraints: QueryConstraint[] = args.slice(1);
  return { _collectionRef: collectionRef, _constraints: constraints };
}

export function collection(db: any, path: string, ...segments: string[]) {
  const fullPath = segments.length ? `${path}/${segments.join('/')}` : path;
  return new CollectionReference(fullPath);
}

function generateId() {
  return crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2) + Date.now().toString(36);
}

export function doc(ref: CollectionReference): DocumentReference;
export function doc(ref: CollectionReference, id: string): DocumentReference;
export function doc(db: any, path: string, ...segments: string[]): DocumentReference;
export function doc(...args: any[]): DocumentReference {
  if (args[0] instanceof CollectionReference) {
    const ref = args[0] as CollectionReference;
    const id = args[1] || generateId();
    return new DocumentReference(ref.path, id);
  }
  const path = args[1];
  const segments = args.slice(2);
  const fullPath = segments.length ? `${path}/${segments.join('/')}` : path;
  const parts = fullPath.split('/');
  const id = parts.pop() || '';
  const collectionPath = parts.join('/');
  return new DocumentReference(collectionPath, id);
}

export async function getDoc(ref: DocumentReference): Promise<any> {
  if (shouldUseFallback(ref.collectionPath)) {
    const data = await fallbackDb.getDoc(ref.collectionPath, ref.id);
    return new DocumentSnapshot(ref.id, data, ref);
  }
  const { data, error } = await supabase!.from(ref.collectionPath).select('*').eq('id', ref.id).maybeSingle();
  if (error) {
    if (isTableNotFoundError(error)) {
      console.warn(`[Firestore Emulator] Table "${ref.collectionPath}" not found in Supabase. Falling back to local storage.`);
      _failedTables.add(ref.collectionPath);
      const fbData = await fallbackDb.getDoc(ref.collectionPath, ref.id);
      return new DocumentSnapshot(ref.id, fbData, ref);
    }
    throw new Error(error.message || (error as any).details || JSON.stringify(error));
  }
  if (!data) return new DocumentSnapshot(ref.id, null, ref);
  const { data: rawData, ...rest } = data;
  const merged = rawData ? { ...rest, ...rawData } : rest;
  return new DocumentSnapshot(ref.id, merged, ref);
}

export async function getDocFromServer(ref: DocumentReference): Promise<any> {
  return getDoc(ref);
}

export async function getDocs(queryObj: any): Promise<any> {
  const collectionRef = queryObj._collectionRef || queryObj;
  const constraints = queryObj._constraints || [];
  const data = await querySupabase(collectionRef.path, constraints);
  const docs = data.map((item: any) => {
    const { data: rawData, ...rest } = item;
    const merged = rawData ? { ...rest, ...rawData } : rest;
    const docId = item.id || item.uid || '';
    return new DocumentSnapshot(docId, merged, new DocumentReference(collectionRef.path, docId));
  });
  return new QuerySnapshot(docs);
}

export async function getCountFromServer(queryObj: any): Promise<any> {
  const collectionRef = queryObj._collectionRef || queryObj;
  if (shouldUseFallback(collectionRef.path)) {
    const docs = await fallbackDb.getDocs(collectionRef.path);
    return new AggregateQuerySnapshot(docs.length);
  }

  try {
    const { count, error } = await supabase!.from(collectionRef.path).select('*', { count: 'exact', head: true });
    if (!error && count !== null && count !== undefined) {
      return new AggregateQuerySnapshot(count);
    }
    if (error) {
      if (isTableNotFoundError(error)) {
        console.warn(`[Firestore Emulator] Table "${collectionRef.path}" not found in Supabase. Falling back to local storage.`);
        _failedTables.add(collectionRef.path);
        const docs = await fallbackDb.getDocs(collectionRef.path);
        return new AggregateQuerySnapshot(docs.length);
      }
      console.warn(`getCountFromServer (head) error on "${collectionRef.path}":`, error);
    }
  } catch (err) {
    console.warn(`getCountFromServer (head) threw on "${collectionRef.path}":`, err);
  }

  try {
    const { data, error } = await supabase!.from(collectionRef.path).select('*', { count: 'exact' });
    if (!error && data) {
      return new AggregateQuerySnapshot(data.length);
    }
    if (error) {
      console.warn(`getCountFromServer fallback error on "${collectionRef.path}":`, error);
    }
  } catch (err) {
    console.warn(`getCountFromServer fallback threw on "${collectionRef.path}":`, err);
  }

  return new AggregateQuerySnapshot(0);
}

async function performUpsertWithRetry(ref: DocumentReference, upsertData: any, originalData: any): Promise<void> {
  const { error } = await supabase!.from(ref.collectionPath).upsert(upsertData);
  if (error) {
    const msg = error.message || (error as any).details || '';
    const match = msg.match(/Could not find the '([^']+)' column/i) || msg.match(/column "([^"]+)" of relation "[^"]+" does not exist/i);
    if (match && match[1]) {
      const missingCol = match[1];
      console.warn(`[Firestore Emulator] Column "${missingCol}" does not exist in "${ref.collectionPath}". Removing from payload and retrying.`);
      _missingColumns.add(`${ref.collectionPath}:${missingCol}`);
      const newUpsertData = { ...upsertData };
      delete newUpsertData[missingCol];
      return performUpsertWithRetry(ref, newUpsertData, originalData);
    }
    if (isTableNotFoundError(error)) {
      console.warn(`[Firestore Emulator] Table "${ref.collectionPath}" not found in Supabase. Falling back to local storage.`);
      _failedTables.add(ref.collectionPath);
      await fallbackDb.setDoc(ref.collectionPath, ref.id, originalData);
      return;
    }
    throw new Error(error.message || (error as any).details || JSON.stringify(error));
  }
}

export async function setDoc(ref: DocumentReference, data: any, _options?: { merge?: boolean }): Promise<void> {
  if (shouldUseFallback(ref.collectionPath)) {
    await fallbackDb.setDoc(ref.collectionPath, ref.id, data);
    notifyListeners(ref.collectionPath);
    return;
  }
  const upsertData: any = { id: ref.id, data, updated_at: new Date().toISOString() };
  const knownCols = await getKnownColumns(ref.collectionPath);
  for (const col of knownCols) {
    if (_missingColumns.has(`${ref.collectionPath}:${col}`)) continue;
    if (data[col] === undefined) continue;
    if (col === 'data') {
      upsertData.data.data = data[col];
    } else {
      upsertData[col] = data[col];
    }
  }
  // Convert empty strings to null for date/time columns to avoid Postgres timestamptz errors
  for (const key of Object.keys(upsertData)) {
    if (upsertData[key] === '' && (/[dD]ate$/.test(key) || /[aA]t$/.test(key))) {
      upsertData[key] = null;
    }
  }
  await performUpsertWithRetry(ref, upsertData, data);
  notifyListeners(ref.collectionPath);
}

async function getKnownColumns(table: string): Promise<string[]> {
  const tableColumns: Record<string, string[]> = {
    users: ['username', 'fullName', 'email', 'phone', 'dob', 'gender', 'country', 'bio', 'role', 'roles', 'avatar', 'totalMatches', 'wins', 'losses', 'winRate', 'rankingPoints', 'points', 'quarterlyPoints', 'followersCount', 'followingCount', 'achievements', 'referredBy', 'preferences', 'createdAt'],
    users_private: ['uid', 'email'],
    tournaments: ['name', 'gameTitle', 'type', 'mode', 'entryFee', 'prizePool', 'maxParticipants', 'participants', 'teamParticipants', 'startDate', 'endDate', 'registrationStartDate', 'registrationDeadline', 'status', 'winnerUid', 'winnerTeamId', 'orgId', 'isRecurring', 'frequency', 'recurringDays', 'nextOccurrenceCreated', 'isFeatured', 'description', 'logo', 'banner', 'prizeType', 'prizePreset', 'customPrizes', 'customLabels', 'settledLabels', 'perKillAmount', 'announcement', 'helpline', 'isPublished', 'createdAt'],
    games: ['name', 'image', 'isActive', 'createdAt'],
    teams: ['name', 'logo', 'tag', 'description', 'ownerUid', 'members', 'inviteCode', 'createdAt'],
    organizations: ['name', 'username', 'email', 'description', 'logo', 'verified', 'status', 'followersCount', 'followingCount', 'ownerUid', 'members', 'personalDetails', 'socials', 'createdAt'],
    matches: ['tournamentId', 'player1Uid', 'player2Uid', 'team1Id', 'team2Id', 'winnerUid', 'winnerTeamId', 'status', 'proofUrl', 'gameMatchId', 'round', 'matchNumber', 'participants', 'teamParticipants', 'results', 'createdAt'],
    wallets: ['id', 'uid', 'balance', 'bonus', 'deposit', 'withdrawable', 'currency', 'transactions', 'lastUpdated'],
    roles: ['name', 'description', 'permissions', 'badgeUrl', 'priority', 'isDefault', 'createdAt'],
    payment_requests: ['uid', 'userUid', 'username', 'amount', 'method', 'status', 'transactionId', 'screenshotUrl', 'createdAt'],
    withdrawal_requests: ['uid', 'userUid', 'username', 'amount', 'method', 'upiId', 'status', 'details', 'createdAt'],
    notifications: [],
    conversations: ['participants', 'lastMessage', 'lastMessageAt', 'lastMessageSender', 'createdAt'],
    direct_messages: ['conversationId', 'senderUid', 'text', 'createdAt'],
    game_accounts: ['userId', 'gameId', 'gameName', 'inGameId', 'inGameName', 'verified', 'createdAt'],
    follows: ['followerId', 'followingId', 'type', 'createdAt'],
    pages: ['title', 'slug', 'content', 'status', 'featuredImage', 'seoTitle', 'seoDescription', 'seoKeywords', 'schedulePublishAt', 'useHeader', 'useFooter', 'version', 'createdAt', 'updatedAt', 'lastUpdatedBy', 'blocks'],
    settings: ['siteName', 'siteTitle', 'siteDescription', 'siteText', 'siteIcon', 'favicon', 'maintenanceMode', 'contactEmail', 'socialLinks', 'updatedAt'],
    audit_logs: ['userId', 'username', 'type', 'details', 'amount', 'metadata', 'timestamp'],
    announcements: ['title', 'content', 'type', 'active', 'createdBy', 'createdAt'],
    disputes: ['matchId', 'reporterUid', 'status', 'reason', 'proofUrl', 'resolution', 'resolvedBy', 'resolvedAt', 'createdAt'],
    banners: ['image', 'link', 'title', 'active', 'order', 'createdAt', 'updatedAt'],
  };
  return tableColumns[table] || [];
}

export async function updateDoc(ref: DocumentReference, data: any): Promise<void> {
  if (shouldUseFallback(ref.collectionPath)) {
    await fallbackDb.updateDoc(ref.collectionPath, ref.id, data);
    notifyListeners(ref.collectionPath);
    return;
  }
  const current = await getDoc(ref);
  const existingData = current.exists() ? current.data() : {};
  const merged = { ...existingData, ...data };
  await setDoc(ref, merged);
}

export async function deleteDoc(ref: DocumentReference): Promise<void> {
  if (shouldUseFallback(ref.collectionPath)) {
    await fallbackDb.deleteDoc(ref.collectionPath, ref.id);
    notifyListeners(ref.collectionPath);
    return;
  }
  const { error } = await supabase!.from(ref.collectionPath).delete().eq('id', ref.id);
  if (error) {
    if (isTableNotFoundError(error)) {
      console.warn(`[Firestore Emulator] Table "${ref.collectionPath}" not found in Supabase. Falling back to local storage.`);
      _failedTables.add(ref.collectionPath);
      await fallbackDb.deleteDoc(ref.collectionPath, ref.id);
      notifyListeners(ref.collectionPath);
      return;
    }
    throw new Error(error.message || (error as any).details || JSON.stringify(error));
  }
  notifyListeners(ref.collectionPath);
}

export async function addDoc(collectionRef: CollectionReference, data: any): Promise<any> {
  const id = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2) + Date.now().toString(36);
  const ref = new DocumentReference(collectionRef.path, id);
  await setDoc(ref, data);
  return ref;
}

export async function runTransaction<T>(db: any, updateFn: (transaction: any) => Promise<T>): Promise<T> {
  const pendingOps: (() => Promise<void>)[] = [];
  const transaction = {
    get: async (ref: DocumentReference) => getDoc(ref),
    set: async (ref: DocumentReference, data: any, options?: any) => {
      pendingOps.push(() => setDoc(ref, data, options));
    },
    update: async (ref: DocumentReference, data: any) => {
      pendingOps.push(() => updateDoc(ref, data));
    },
    delete: async (ref: DocumentReference) => {
      pendingOps.push(() => deleteDoc(ref));
    },
  };
  const result = await updateFn(transaction);
  for (const op of pendingOps) {
    await op();
  }
  return result;
}

export class WriteBatch {
  private operations: { type: string; ref: DocumentReference; data?: any }[] = [];
  set(ref: DocumentReference, data: any) { this.operations.push({ type: 'set', ref, data }); return this; }
  update(ref: DocumentReference, data: any) { this.operations.push({ type: 'update', ref, data }); return this; }
  delete(ref: DocumentReference) { this.operations.push({ type: 'delete', ref }); return this; }
  async commit() {
    for (const op of this.operations) {
      if (op.type === 'set') await setDoc(op.ref, op.data!);
      else if (op.type === 'update') await updateDoc(op.ref, op.data!);
      else if (op.type === 'delete') await deleteDoc(op.ref);
    }
  }
}

export function writeBatch(_db: any) { return new WriteBatch(); }

export function where(field: string, op: string, value: any): QueryConstraint {
  return { type: 'where', field, op, value };
}

export function orderBy(field: string, direction?: 'asc' | 'desc'): QueryConstraint {
  return { type: 'orderBy', field, direction: direction || 'asc' };
}

export function limit(limitNum: number): QueryConstraint {
  return { type: 'limit', limitNum };
}

export function startAfter(docSnap: any): QueryConstraint {
  return { type: 'startAfter', docSnap };
}

export function arrayUnion(...items: any[]) {
  return items;
}

export function arrayRemove(...items: any[]) {
  return items;
}

export function serverTimestamp() {
  return new Date().toISOString();
}

export function deleteField() {
  return '__DELETE_FIELD__';
}

export class QueryDocumentSnapshot {
  private _data: any;
  private _id: string;
  constructor(id: string, data: any) {
    this._id = id;
    this._data = data;
  }
  get id() { return this._id; }
  data() { return this._data; }
  exists() { return this._data !== null && this._data !== undefined; }
}

export function onSnapshot(ref: any, onNext: (snapshot: any) => void, onError?: (error: any) => void): () => void {
  const isQueryObject = ref._collectionRef instanceof CollectionReference;
  const collectionPath = isQueryObject
    ? ref._collectionRef.path
    : (ref.collectionPath || ref.path || '');
  const constraints: QueryConstraint[] = isQueryObject ? (ref._constraints || []) : [];
  let isCancelled = false;

  const doFetch = () => {
    if (isCancelled) return Promise.resolve(null);
    if (ref instanceof DocumentReference) {
      return getDoc(ref).then(snap => {
        if (!isCancelled) onNext(snap);
      });
    }
    return getDocs({ _collectionRef: new CollectionReference(collectionPath), _constraints: constraints }).then(snap => {
      if (!isCancelled) onNext(snap);
    });
  };

  doFetch().catch(err => { if (onError) onError(err); });

  const listenerFn = () => doFetch();
  if (!_listeners[collectionPath]) _listeners[collectionPath] = new Set();
  _listeners[collectionPath].add(listenerFn);

  if (isSupabaseConfigured && supabase && collectionPath !== 'notifications') {
    const channel = supabase!.channel(`realtime-${collectionPath}-${Math.random().toString(36).substring(2, 9)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: collectionPath }, () => doFetch())
      .subscribe();
    return () => {
      isCancelled = true;
      supabase!.removeChannel(channel);
      _listeners[collectionPath]?.delete(listenerFn);
    };
  }

  return () => {
    isCancelled = true;
    _listeners[collectionPath]?.delete(listenerFn);
  };
}

export const db = {
  firestoreDatabaseId: 'default'
};

export function getFirestore(_app?: any, _databaseId?: string) {
  return db;
}

export async function enableMultiTabIndexedDbPersistence(_db?: any) {
}

export function or(..._queries: any[]) {
  return { type: 'or' as const, queries: _queries };
}

export function documentId() {
  return '__name__';
}

export function increment(n: number) {
  return n;
}

export class Timestamp {
  seconds: number;
  nanoseconds: number;
  constructor(seconds: number, nanoseconds: number) {
    this.seconds = seconds;
    this.nanoseconds = nanoseconds;
  }
  toDate() { return new Date(this.seconds * 1000 + this.nanoseconds / 1e6); }
  toMillis() { return this.seconds * 1000 + this.nanoseconds / 1e6; }
  static now() { const d = new Date(); return new Timestamp(Math.floor(d.getTime() / 1000), (d.getTime() % 1000) * 1e6); }
  static fromDate(date: Date) { return new Timestamp(Math.floor(date.getTime() / 1000), (date.getTime() % 1000) * 1e6); }
  static fromMillis(milliseconds: number) { return new Timestamp(Math.floor(milliseconds / 1000), (milliseconds % 1000) * 1e6); }
}

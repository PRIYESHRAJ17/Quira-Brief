import type { BriefSession } from "@/lib/firewall/schema";

const DB_NAME = "quira_brief_db";
const DB_VERSION = 1;
const STORE_NAME = "sessions";

// Graceful in-memory fallback when IndexedDB is unavailable (SSR, Vitest, private mode)
const memoryStore = new Map<string, BriefSession>();

function hasIndexedDb(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open IndexedDB."));
  });
}

function sortByNewest(sessions: BriefSession[]): BriefSession[] {
  return [...sessions].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}

export async function saveBriefSession(session: BriefSession): Promise<void> {
  memoryStore.set(session.id, session);
  if (!hasIndexedDb()) return;

  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(session);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Failed to save session."));
    });
    db.close();
  } catch {
    // Keep in-memory copy safely if IndexedDB quota or private mode blocks writes
  }
}

export async function listBriefSessions(): Promise<BriefSession[]> {
  if (!hasIndexedDb()) {
    return sortByNewest(Array.from(memoryStore.values()));
  }

  try {
    const db = await openDb();
    const rows = await new Promise<BriefSession[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as BriefSession[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error("Failed to list sessions."));
    });
    db.close();
    // Sync cache
    memoryStore.clear();
    for (const r of rows) memoryStore.set(r.id, r);
    return sortByNewest(rows);
  } catch {
    return sortByNewest(Array.from(memoryStore.values()));
  }
}

export async function getBriefSession(id: string): Promise<BriefSession | null> {
  const cached = memoryStore.get(id);
  if (!hasIndexedDb()) return cached ?? null;

  try {
    const db = await openDb();
    const row = await new Promise<BriefSession | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as BriefSession | undefined);
      req.onerror = () => reject(req.error ?? new Error("Failed to read session."));
    });
    db.close();
    return row ?? cached ?? null;
  } catch {
    return cached ?? null;
  }
}

export async function deleteBriefSession(id: string): Promise<void> {
  memoryStore.delete(id);
  if (!hasIndexedDb()) return;

  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Failed to delete session."));
    });
    db.close();
  } catch {
    // Already removed from memory cache
  }
}

export async function wipeAllBriefSessions(): Promise<void> {
  memoryStore.clear();
  if (!hasIndexedDb()) return;

  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Failed to wipe sessions."));
    });
    db.close();
  } catch {
    // Memory cache cleared
  }
}

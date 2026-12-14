import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 128);
  return cleaned.length > 0 ? cleaned : `id-${Date.now()}`;
}

function clampString(raw: string, maxLen: number, fallback = ''): string {
  const s = (raw || fallback).trim();
  return s.slice(0, maxLen);
}

export interface CloudWorkspaceSnapshot {
  id: string;
  ownerId: string;
  officeSlug: string;
  docTitle: string;
  content: string;
  status: 'active' | 'archived';
  updatedAtIso: string;
}

export interface CloudAiLogItem {
  id: string;
  ownerId: string;
  kind: 'decision' | 'document' | 'search' | 'maps' | 'chat' | 'transcript' | 'semantic';
  title: string;
  summary: string;
  model: string;
  tags: string[];
  updatedAtIso: string;
}

export async function signInWithGoogleCloud(): Promise<FirebaseUser> {
  const provider = new GoogleAuthProvider();
  const res = await signInWithPopup(auth, provider);
  await ensureUserProfileDocs(res.user);
  return res.user;
}

export async function signOutCloud(): Promise<void> {
  await signOut(auth);
}

export function subscribeCloudAuth(cb: (user: FirebaseUser | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

export async function ensureUserProfileDocs(user: FirebaseUser): Promise<void> {
  const uid = sanitizeId(user.uid);
  const publicPath = `users/${uid}`;
  const privatePath = `users/${uid}/private/profile`;

  try {
    const snap = await getDoc(doc(db, 'users', uid));
    const displayName = clampString(user.displayName || user.email?.split('@')[0] || 'Keep IT Simple User', 120, 'Member');
    if (!snap.exists()) {
      await setDoc(doc(db, 'users', uid), {
        uid,
        displayName,
        role: 'member',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (snap.data()?.displayName !== displayName) {
      await updateDoc(doc(db, 'users', uid), {
        displayName,
        updatedAt: serverTimestamp(),
      });
    }

    if (user.email) {
      const privSnap = await getDoc(doc(db, 'users', uid, 'private', 'profile'));
      const safeEmail = clampString(user.email, 254, 'user@example.com');
      if (!privSnap.exists()) {
        await setDoc(doc(db, 'users', uid, 'private', 'profile'), {
          uid,
          email: safeEmail,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, publicPath || privatePath);
  }
}

export async function saveCloudWorkspace(params: {
  officeSlug: string;
  docTitle: string;
  content: string;
}): Promise<CloudWorkspaceSnapshot> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google first to sync to cloud Firestore.');
  await ensureUserProfileDocs(user);

  const uid = sanitizeId(user.uid);
  const officeSlug = sanitizeId(params.officeSlug);
  const workspaceId = sanitizeId(`desk-${officeSlug}`);
  const docTitle = clampString(params.docTitle, 160, 'Untitled Draft');
  const content = (params.content || '').slice(0, 20000);
  const path = `users/${uid}/workspaces/${workspaceId}`;

  try {
    const ref = doc(db, 'users', uid, 'workspaces', workspaceId);
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        id: workspaceId,
        ownerId: uid,
        officeSlug,
        docTitle,
        content,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (existingSnap.data()?.status === 'archived') {
      throw new Error('This cloud snapshot is archived and locked.');
    } else {
      await updateDoc(ref, {
        officeSlug,
        docTitle,
        content,
        updatedAt: serverTimestamp(),
      });
    }
    return {
      id: workspaceId,
      ownerId: uid,
      officeSlug,
      docTitle,
      content,
      status: 'active',
      updatedAtIso: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadCloudWorkspaces(): Promise<CloudWorkspaceSnapshot[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const uid = sanitizeId(user.uid);
  const path = `users/${uid}/workspaces`;
  try {
    const q = query(
      collection(db, 'users', uid, 'workspaces'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      orderBy(documentId(), 'desc'),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        ownerId: String(data.ownerId || uid),
        officeSlug: String(data.officeSlug || 'orchid'),
        docTitle: String(data.docTitle || 'Draft'),
        content: String(data.content || ''),
        status: data.status === 'archived' ? 'archived' : 'active',
        updatedAtIso: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudAiLog(params: {
  kind: CloudAiLogItem['kind'];
  title: string;
  summary: string;
  model: string;
  tags?: string[];
}): Promise<CloudAiLogItem> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google first to save AI logs to cloud Firestore.');
  await ensureUserProfileDocs(user);

  const uid = sanitizeId(user.uid);
  const logId = sanitizeId(`${params.kind}-${Date.now()}`);
  const title = clampString(params.title, 160, 'AI Studio Output');
  const summary = clampString(params.summary, 8000, 'Saved record');
  const model = clampString(params.model, 80, 'gemini-4-hydrogen');
  const tags = (params.tags || [params.kind]).slice(0, 10).map((tag) => clampString(tag, 40, 'tag'));
  const path = `users/${uid}/aiLogs/${logId}`;

  try {
    await setDoc(doc(db, 'users', uid, 'aiLogs', logId), {
      id: logId,
      ownerId: uid,
      kind: params.kind,
      title,
      summary,
      model,
      tags,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: logId,
      ownerId: uid,
      kind: params.kind,
      title,
      summary,
      model,
      tags,
      updatedAtIso: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadCloudAiLogs(): Promise<CloudAiLogItem[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const uid = sanitizeId(user.uid);
  const path = `users/${uid}/aiLogs`;
  try {
    const q = query(
      collection(db, 'users', uid, 'aiLogs'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      orderBy(documentId(), 'desc'),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        ownerId: String(data.ownerId || uid),
        kind: (data.kind || 'chat') as CloudAiLogItem['kind'],
        title: String(data.title || 'AI Log'),
        summary: String(data.summary || ''),
        model: String(data.model || ''),
        tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
        updatedAtIso: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteCloudAiLog(logId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const uid = sanitizeId(user.uid);
  const safeLogId = sanitizeId(logId);
  const path = `users/${uid}/aiLogs/${safeLogId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'aiLogs', safeLogId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

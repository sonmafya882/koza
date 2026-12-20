import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  auth,
  firestoreDb,
  handleFirestoreError,
  OperationType,
  resilientGetDoc,
  syncVerifiedUserProfileDoc,
} from '../firebase';
import { isFirestoreOfflineError } from './firebaseConnection';
import type {
  AccessInviteEntry,
  AllowedFriendEntry,
  Attachment,
  Channel,
  ChannelType,
  ChatMessage,
  DmThread,
  FeaturedChannelSummary,
  FeaturedRoleSummary,
  FeaturedServerEntry,
  ForumPost,
  ForumReply,
  FriendRelation,
  PollItem,
  PollOption,
  PresenceStatus,
  ReactionGroup,
  RolePermissions,
  ServerBan,
  ServerInviteCard,
  ServerRole,
  ServerSummary,
  ServerVisibility,
  ShowcasePackageEntitlement,
  UserProfile,
  VoiceParticipant,
  WebRtcSignalPayload,
} from '../types/chat';
import {
  buildDeterministicPairId,
  buildFeaturedServerProjection,
  buildShowcasePackageStorageKey,
  canDeleteServer,
  clampTextField,
  DEFAULT_SERVER_BANNER_COLOR,
  DEFAULT_SERVER_ROLE_PRESETS,
  deriveUsernameFromEmail,
  generateAccessInviteCode,
  isAdminEmail,
  isSeededOrDemoMemberRecord,
  isValidEmailAddress,
  KORA_SHOWCASE_PACKAGE_ID,
  makeServerInitials,
  normalizeAccessEmail,
  normalizeAccessInviteCode,
  normalizeChannelType,
  normalizeInviteCode,
  normalizeRoleIds,
  normalizeRolePermissions,
  normalizeServerVisibility,
  OWNER_ADMIN_EMAIL,
  resolveMemberPermissions,
  sanitizeChannelNameSlug,
  sanitizeHexColor,
  sanitizeServerMemberLimit,
  sanitizeVoiceLimit,
  sortServerRoles,
  toggleReactionInList,
} from './chatLogic';
import { pickDefaultBannerForServer } from './bannerAssets';

export const DEFAULT_SERVER_ID = 'srv_kora_topluluk';
const DEFAULT_AVATAR_URL: string | null = null;
const DEFAULT_SERVER_EMBLEM = '/src/assets/images/server_community_emblem_1796558130787.jpg';

let pendingRegistrationHint: {
  email: string;
  username: string;
  displayName: string;
} | null = null;

const bootstrapInFlightByUid = new Map<string, Promise<UserProfile>>();

export function setPendingRegistrationHint(hint: {
  email: string;
  username: string;
  displayName: string;
}): void {
  pendingRegistrationHint = {
    email: normalizeAccessEmail(hint.email),
    username: hint.username.trim().toLowerCase(),
    displayName: hint.displayName.trim(),
  };
}

function toOptionalMillis(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) return val;
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: unknown }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return null;
}

function toMillis(val: unknown): number {
  return toOptionalMillis(val) ?? Date.now();
}

function normalizePresence(raw: unknown): PresenceStatus {
  if (raw === 'busy' || raw === 'dnd' || raw === 'invisible') return raw;
  return 'online';
}

export function mapPublicProfileDoc(
  data: Record<string, unknown>,
  viewerUid?: string | null,
): UserProfile {
  const uid = String(data.uid || '');
  const isSelf = Boolean(viewerUid && viewerUid === uid);
  const rawPresence = normalizePresence(data.presenceStatus);
  const rawOnline = Boolean(data.online);
  return {
    id: uid,
    username: String(data.username || 'kullanici'),
    displayName: String(data.displayName || 'Kullanıcı'),
    avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : null,
    bio: typeof data.bio === 'string' ? data.bio : '',
    bannerColor: sanitizeHexColor(data.bannerColor, '#171A21'),
    bannerUrl: typeof data.bannerUrl === 'string' ? data.bannerUrl : null,
    customStatus: typeof data.customStatus === 'string' ? data.customStatus : '',
    statusEmoji: typeof data.statusEmoji === 'string' ? data.statusEmoji : '',
    profileTitle: typeof data.profileTitle === 'string' ? data.profileTitle : '',
    presenceStatus: isSelf ? rawPresence : rawPresence === 'invisible' ? 'online' : rawPresence,
    accentColor: sanitizeHexColor(data.accentColor, '#E8A33D'),
    online: rawPresence === 'invisible' ? false : rawOnline,
    lastSeenAt: toOptionalMillis(data.updatedAt) ?? 0,
    createdAt: toMillis(data.createdAt),
  };
}

function mapServerMemberDoc(data: Record<string, unknown>): UserProfile {
  const rawPresence = normalizePresence(data.presenceStatus);
  return {
    id: String(data.uid || ''),
    username: String(data.username || 'kullanici'),
    displayName: String(data.displayName || 'Kullanıcı'),
    avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : null,
    bio: '',
    bannerColor: '#1F2430',
    bannerUrl: null,
    customStatus: '',
    presenceStatus: rawPresence === 'invisible' ? 'online' : rawPresence,
    accentColor: sanitizeHexColor(data.accentColor, '#E8A33D'),
    roleIds: normalizeRoleIds(data.roleIds),
    permissions: data.permissions
      ? normalizeRolePermissions(data.permissions as Partial<RolePermissions>)
      : undefined,
    online: rawPresence === 'invisible' ? false : Boolean(data.online),
    lastSeenAt: toOptionalMillis(data.updatedAt) ?? 0,
    createdAt: toMillis(data.joinedAt),
  };
}

function mapMessageDoc(data: Record<string, unknown>): ChatMessage {
  const authorRaw = (data.author || {}) as Record<string, unknown>;
  const attachmentsRaw = Array.isArray(data.attachments) ? (data.attachments as Attachment[]) : [];
  const reactionsRaw = Array.isArray(data.reactions) ? (data.reactions as ReactionGroup[]) : [];
  return {
    id: String(data.id || ''),
    channelId: typeof data.channelId === 'string' ? data.channelId : null,
    dmThreadId: typeof data.dmThreadId === 'string' ? data.dmThreadId : null,
    userId: String(data.userId || ''),
    author: {
      id: String(authorRaw.id || data.userId || ''),
      username: String(authorRaw.username || 'kullanici'),
      displayName: String(authorRaw.displayName || 'Kullanıcı'),
      avatarUrl: typeof authorRaw.avatarUrl === 'string' ? authorRaw.avatarUrl : null,
    },
    content: typeof data.content === 'string' ? data.content : '',
    gifUrl: typeof data.gifUrl === 'string' ? data.gifUrl : null,
    invite: (data.invite as ServerInviteCard | null | undefined) ?? null,
    replyToId: typeof data.replyToId === 'string' ? data.replyToId : null,
    replyTo: (data.replyTo as ChatMessage['replyTo'] | undefined) ?? null,
    attachments: attachmentsRaw,
    reactions: reactionsRaw,
    createdAt: toMillis(data.createdAt),
    editedAt: typeof data.editedAt === 'number' ? data.editedAt : null,
  };
}

export async function ensureUserWorkspaceBootstrap(
  fbUser: FirebaseUser,
  preferredUsername?: string,
  preferredDisplayName?: string,
): Promise<UserProfile> {
  const uid = fbUser.uid;
  const email = fbUser.email || '';

  let hintUsername = preferredUsername;
  let hintDisplayName = preferredDisplayName;
  if (
    pendingRegistrationHint &&
    pendingRegistrationHint.email &&
    pendingRegistrationHint.email === normalizeAccessEmail(email)
  ) {
    if (!hintUsername) hintUsername = pendingRegistrationHint.username;
    if (!hintDisplayName) hintDisplayName = pendingRegistrationHint.displayName;
    pendingRegistrationHint = null;
  }

  const existingInFlight = bootstrapInFlightByUid.get(uid);
  if (existingInFlight) {
    return existingInFlight;
  }

  const runPromise = (async (): Promise<UserProfile> => {
    const provider: 'password' | 'google.com' = fbUser.providerData.some(
      (p) => p.providerId === 'google.com',
    )
      ? 'google.com'
      : 'password';

    const srvRef = doc(firestoreDb, 'servers', DEFAULT_SERVER_ID);
    const [existingPrivateSnap, existingPublicSnap, preloadedSrvSnap] = await Promise.all([
      resilientGetDoc(doc(firestoreDb, 'users', uid)).catch((err) =>
        handleFirestoreError(err, OperationType.GET, `users/${uid}`),
      ),
      resilientGetDoc(doc(firestoreDb, 'public_profiles', uid)).catch((err) =>
        handleFirestoreError(err, OperationType.GET, `public_profiles/${uid}`),
      ),
      resilientGetDoc(srvRef).catch(() => null),
    ]);

    const existingPrivate = existingPrivateSnap.exists() ? existingPrivateSnap.data() : null;
    const existingPublic = existingPublicSnap.exists() ? existingPublicSnap.data() : null;

    const resolvedUsername = clampTextField(
      hintUsername ||
        (existingPublic?.username as string | undefined) ||
        (existingPrivate?.username as string | undefined) ||
        deriveUsernameFromEmail(email),
      32,
      'kullanici',
    )
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '_');
    const safeUsername = resolvedUsername.length >= 3 ? resolvedUsername : `uye_${uid.slice(0, 6)}`;

    const rawDisplay =
      hintDisplayName ||
      (existingPublic?.displayName as string | undefined) ||
      (existingPrivate?.displayName as string | undefined) ||
      fbUser.displayName ||
      safeUsername;
    const safeDisplayName = clampTextField(rawDisplay, 40, safeUsername);
    const finalDisplayName = safeDisplayName.length >= 2 ? safeDisplayName : `${safeDisplayName}_k`;

    const publicRef = doc(firestoreDb, 'public_profiles', uid);
    const usernameKey = safeUsername.toLowerCase();
    const usernameRef = doc(firestoreDb, 'usernames', usernameKey);

    const syncPublicTask = async (): Promise<Record<string, unknown>> => {
      if (!existingPublic) {
        const initialAvatar =
          typeof fbUser.photoURL === 'string' && fbUser.photoURL.length <= 150_000
            ? fbUser.photoURL
            : DEFAULT_AVATAR_URL;
        const createdPayload = {
          uid,
          username: safeUsername,
          displayName: finalDisplayName,
          avatarUrl: initialAvatar,
          bio: '',
          bannerColor: '#171A21',
          bannerUrl: null,
          customStatus: '',
          statusEmoji: '',
          profileTitle: '',
          presenceStatus: 'online',
          accentColor: '#E8A33D',
          online: true,
          discoverable: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        try {
          await setDoc(publicRef, createdPayload);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `public_profiles/${uid}`);
        }
        return {
          ...createdPayload,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
      }

      try {
        await updateDoc(publicRef, {
          online: true,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `public_profiles/${uid}`);
      }
      return { ...existingPublic, online: true, updatedAt: Date.now() };
    };

    const syncUsernameTask = async (): Promise<void> => {
      try {
        const uSnap = await resilientGetDoc(usernameRef);
        if (!uSnap.exists()) {
          await setDoc(usernameRef, {
            uid,
            username: safeUsername,
            displayName: finalDisplayName,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (uSnap.data()?.uid === uid && uSnap.data()?.displayName !== finalDisplayName) {
          await updateDoc(usernameRef, {
            username: safeUsername,
            displayName: finalDisplayName,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `usernames/${usernameKey}`);
      }
    };

    const [, profileData] = await Promise.all([
      syncVerifiedUserProfileDoc({
        uid,
        email,
        username: safeUsername,
        displayName: finalDisplayName,
        provider,
      }),
      syncPublicTask(),
      syncUsernameTask(),
    ]);

    const userProfile: UserProfile = {
      ...mapPublicProfileDoc(profileData, uid),
      email: fbUser.email ?? null,
      emailVerified: fbUser.emailVerified,
    };

    // Seed default community server if missing and ensure current user is a member
    await ensureStarterCommunityMembership(userProfile, preloadedSrvSnap);

    return userProfile;
  })();

  bootstrapInFlightByUid.set(uid, runPromise);
  try {
    return await runPromise;
  } finally {
    bootstrapInFlightByUid.delete(uid);
  }
}

async function ensureStarterCommunityMembership(
  user: UserProfile,
  preloadedSrvSnap?: Awaited<ReturnType<typeof getDoc>> | null,
): Promise<void> {
  const srvRef = doc(firestoreDb, 'servers', DEFAULT_SERVER_ID);
  const srvSnap =
    preloadedSrvSnap ??
    (await resilientGetDoc(srvRef).catch((err) =>
      handleFirestoreError(err, OperationType.GET, `servers/${DEFAULT_SERVER_ID}`),
    ));

  const memberRef = doc(firestoreDb, 'servers', DEFAULT_SERVER_ID, 'members', user.id);
  const membershipIndexRef = doc(
    firestoreDb,
    'user_servers',
    user.id,
    'memberships',
    DEFAULT_SERVER_ID,
  );

  if (!srvSnap.exists()) {
    const batch = writeBatch(firestoreDb);
    batch.set(srvRef, {
      id: DEFAULT_SERVER_ID,
      name: 'Kora Topluluk',
      iconText: 'KT',
      iconColor: '#5B6BFF',
      avatarUrl: DEFAULT_SERVER_EMBLEM,
      inviteCode: 'KORA2026',
      ownerId: 'system',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(firestoreDb, 'invites', 'KORA2026'), {
      inviteCode: 'KORA2026',
      serverId: DEFAULT_SERVER_ID,
      ownerId: 'system',
      createdAt: serverTimestamp(),
    });
    batch.set(memberRef, {
      uid: user.id,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      presenceStatus: user.presenceStatus || 'online',
      accentColor: user.accentColor || '#E8A33D',
      online: true,
      role: 'member',
      roleIds: [],
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const defaultChannels: Array<{
      id: string;
      name: string;
      topic: string;
      type: ChannelType;
      position: number;
    }> = [
      {
        id: 'ch_genel',
        name: 'genel',
        topic: 'Anlık sohbet, GIF ve görsel paylaşımı.',
        type: 'text',
        position: 0,
      },
      {
        id: 'ch_medya_akisi',
        name: 'medya-akışı',
        topic: 'Fotoğraf ve görseller için görsel akış kanalı.',
        type: 'media',
        position: 1,
      },
      {
        id: 'ch_dosya_merkezi',
        name: 'dosya-merkezi',
        topic: 'Belgeler, görseller ve topluluk paylaşımları.',
        type: 'text',
        position: 2,
      },
      {
        id: 'ch_sesli_sohbet',
        name: 'sesli-sohbet',
        topic: 'Canlı sesli sohbet odası — konuşmak için tıklayın.',
        type: 'voice',
        position: 3,
      },
      {
        id: 'ch_duyurular',
        name: 'duyurular',
        topic: 'Topluluk güncellemeleri, sürüm notları ve önemli duyurular.',
        type: 'announcement',
        position: 4,
      },
      {
        id: 'ch_anketler',
        name: 'anketler',
        topic: 'Topluluk oylamaları — yeni fikirleri birlikte seçelim.',
        type: 'poll',
        position: 5,
      },
      {
        id: 'ch_forum',
        name: 'forum',
        topic: 'Konu başlıkları açın, tartışın ve önerilerinizi paylaşın.',
        type: 'forum',
        position: 6,
      },
    ];

    for (const ch of defaultChannels) {
      batch.set(doc(firestoreDb, 'servers', DEFAULT_SERVER_ID, 'channels', ch.id), {
        id: ch.id,
        serverId: DEFAULT_SERVER_ID,
        name: ch.name,
        topic: ch.topic,
        type: ch.type,
        position: ch.position,
        createdAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
      await setDoc(membershipIndexRef, {
        serverId: DEFAULT_SERVER_ID,
        userId: user.id,
        role: 'member',
        joinedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `servers/${DEFAULT_SERVER_ID}`);
    }
    return;
  }

  const memberSnap = await resilientGetDoc(memberRef).catch((err) =>
    handleFirestoreError(err, OperationType.GET, `servers/${DEFAULT_SERVER_ID}/members/${user.id}`),
  );
  if (!memberSnap.exists()) {
    try {
      await setDoc(memberRef, {
        uid: user.id,
        username: user.username,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl,
        presenceStatus: user.presenceStatus || 'online',
        accentColor: user.accentColor || '#E8A33D',
        online: true,
        role: 'member',
        roleIds: [],
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(membershipIndexRef, {
        serverId: DEFAULT_SERVER_ID,
        userId: user.id,
        role: 'member',
        joinedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `servers/${DEFAULT_SERVER_ID}/members/${user.id}`);
    }
  }
}

export async function setUserOnlineStatus(
  uid: string,
  online: boolean,
  joinedServerIds: string[] = [],
): Promise<void> {
  try {
    await updateDoc(doc(firestoreDb, 'public_profiles', uid), {
      online,
      updatedAt: serverTimestamp(),
    });
    for (const srvId of joinedServerIds.slice(0, 20)) {
      void updateDoc(doc(firestoreDb, 'servers', srvId, 'members', uid), {
        online,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
  } catch {
    // Ignore transient disconnect update failure during tab close/logout
  }
}

export async function updateMyProfileInFirestore(
  currentUser: UserProfile,
  input: {
    displayName: string;
    bio: string;
    avatarUrl: string | null;
    bannerColor?: string;
    bannerUrl?: string | null;
    customStatus?: string;
    statusEmoji?: string;
    profileTitle?: string;
    presenceStatus?: PresenceStatus;
    accentColor?: string;
  },
  joinedServerIds: string[],
): Promise<UserProfile> {
  const displayName = clampTextField(input.displayName, 40, currentUser.displayName);
  const bio = clampTextField(input.bio, 200, '');
  const customStatus = clampTextField(input.customStatus ?? '', 80, '');
  const statusEmoji = clampTextField(input.statusEmoji ?? currentUser.statusEmoji ?? '', 16, '');
  const profileTitle = clampTextField(input.profileTitle ?? currentUser.profileTitle ?? '', 40, '');
  const bannerColor = sanitizeHexColor(input.bannerColor, currentUser.bannerColor || '#171A21');
  const accentColor = sanitizeHexColor(input.accentColor, currentUser.accentColor || '#E8A33D');
  const presenceStatus = normalizePresence(input.presenceStatus ?? currentUser.presenceStatus);
  const avatarUrl =
    typeof input.avatarUrl === 'string' && input.avatarUrl.length <= 150_000
      ? input.avatarUrl
      : null;
  const bannerUrl =
    typeof input.bannerUrl === 'string' && input.bannerUrl.length <= 200_000
      ? input.bannerUrl
      : null;

  const batch = writeBatch(firestoreDb);

  batch.update(doc(firestoreDb, 'public_profiles', currentUser.id), {
    displayName,
    bio,
    avatarUrl,
    bannerColor,
    bannerUrl,
    customStatus,
    statusEmoji,
    profileTitle,
    presenceStatus,
    accentColor,
    online: presenceStatus !== 'invisible',
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(firestoreDb, 'users', currentUser.id), {
    displayName,
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(firestoreDb, 'usernames', currentUser.username.toLowerCase()), {
    displayName,
    updatedAt: serverTimestamp(),
  });

  for (const srvId of joinedServerIds.slice(0, 40)) {
    batch.update(doc(firestoreDb, 'servers', srvId, 'members', currentUser.id), {
      displayName,
      avatarUrl,
      presenceStatus,
      accentColor,
      online: presenceStatus !== 'invisible',
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `public_profiles/${currentUser.id}`);
  }

  return {
    ...currentUser,
    displayName,
    bio,
    avatarUrl,
    bannerColor,
    bannerUrl,
    customStatus,
    statusEmoji,
    profileTitle,
    presenceStatus,
    accentColor,
    online: presenceStatus !== 'invisible',
  };
}

export function subscribeSelfPublicProfile(
  viewerUid: string,
  onProfile: (profile: UserProfile | null) => void,
): Unsubscribe {
  const path = `public_profiles/${viewerUid}`;
  return onSnapshot(
    doc(firestoreDb, 'public_profiles', viewerUid),
    (snap) => {
      if (!snap.exists()) {
        onProfile(null);
        return;
      }
      onProfile(mapPublicProfileDoc(snap.data() as Record<string, unknown>, viewerUid));
    },
    (error) => {
      if (isFirestoreOfflineError(error)) return;
      handleFirestoreError(error, OperationType.GET, path);
    },
  );
}

export async function lookupUserByUsernameInFirestore(
  rawUsername: string,
  viewerUid?: string | null,
): Promise<UserProfile | null> {
  const cleanHandle = rawUsername.trim().replace(/^@/, '').toLowerCase();
  if (cleanHandle.length < 3) return null;
  const uSnap = await resilientGetDoc(doc(firestoreDb, 'usernames', cleanHandle)).catch((err) =>
    handleFirestoreError(err, OperationType.GET, `usernames/${cleanHandle}`),
  );
  if (!uSnap.exists()) return null;
  const targetUid = String(uSnap.data()?.uid || '');
  if (!targetUid) return null;
  const pSnap = await resilientGetDoc(doc(firestoreDb, 'public_profiles', targetUid)).catch((err) =>
    handleFirestoreError(err, OperationType.GET, `public_profiles/${targetUid}`),
  );
  if (!pSnap.exists()) return null;
  return mapPublicProfileDoc(pSnap.data() as Record<string, unknown>, viewerUid);
}

export function subscribeUserServers(
  uid: string,
  onServers: (servers: ServerSummary[]) => void,
): Unsubscribe {
  const path = `user_servers/${uid}/memberships`;
  const membershipsQuery = query(collection(firestoreDb, 'user_servers', uid, 'memberships'), limit(40));

  const serverMap = new Map<string, Omit<ServerSummary, 'channels' | 'roles'>>();
  const channelsMap = new Map<string, Channel[]>();
  const rolesMap = new Map<string, ServerRole[]>();
  const innerUnsubs = new Map<string, () => void>();

  const emit = () => {
    const list: ServerSummary[] = [];
    for (const [srvId, srv] of serverMap.entries()) {
      const chs = [...(channelsMap.get(srvId) || [])].sort(
        (a, b) => a.position - b.position || a.createdAt - b.createdAt,
      );
      const roles = sortServerRoles(rolesMap.get(srvId) || []);
      list.push({ ...srv, channels: chs, roles });
    }
    list.sort((a, b) => a.createdAt - b.createdAt);
    onServers(list);
  };

  const unsubMemberships = onSnapshot(
    membershipsQuery,
    (snap) => {
      const activeIds = new Set(snap.docs.map((d) => d.id));

      for (const [oldId, cleanup] of innerUnsubs.entries()) {
        if (!activeIds.has(oldId)) {
          cleanup();
          innerUnsubs.delete(oldId);
          serverMap.delete(oldId);
          channelsMap.delete(oldId);
          rolesMap.delete(oldId);
        }
      }

      for (const mDoc of snap.docs) {
        const srvId = mDoc.id;
        if (innerUnsubs.has(srvId)) continue;

        let cleanupServerSubscriptions = () => {};

        const unsubSrv = onSnapshot(
          doc(firestoreDb, 'servers', srvId),
          (srvSnap) => {
            if (!srvSnap.exists()) {
              serverMap.delete(srvId);
              channelsMap.delete(srvId);
              rolesMap.delete(srvId);
              cleanupServerSubscriptions();
              innerUnsubs.delete(srvId);
              deleteDoc(doc(firestoreDb, 'user_servers', uid, 'memberships', srvId)).catch(() => {});
            } else {
              const d = srvSnap.data() as Record<string, unknown>;
              serverMap.set(srvId, {
                id: String(d.id || srvId),
                name: String(d.name || 'Sunucu'),
                iconText: String(d.iconText || 'KS'),
                iconColor: sanitizeHexColor(d.iconColor, '#5B6BFF'),
                avatarUrl: typeof d.avatarUrl === 'string' ? d.avatarUrl : null,
                bannerUrl: typeof d.bannerUrl === 'string' ? d.bannerUrl : null,
                bannerColor: sanitizeHexColor(d.bannerColor, DEFAULT_SERVER_BANNER_COLOR),
                description: typeof d.description === 'string' ? d.description : '',
                featured: d.featured === undefined ? true : Boolean(d.featured),
                inviteCode: String(d.inviteCode || ''),
                ownerId: String(d.ownerId || ''),
                visibility: normalizeServerVisibility(d.visibility),
                memberLimit: sanitizeServerMemberLimit(d.memberLimit),
                createdAt: toMillis(d.createdAt),
              });
            }
            emit();
          },
          (error) => handleFirestoreError(error, OperationType.GET, `servers/${srvId}`),
        );

        const chQuery = query(
          collection(firestoreDb, 'servers', srvId, 'channels'),
          orderBy('position', 'asc'),
          limit(100),
        );
        const unsubCh = onSnapshot(
          chQuery,
          (chSnap) => {
            const chs: Channel[] = chSnap.docs.map((c) => {
              const cd = c.data() as Record<string, unknown>;
              const chType = normalizeChannelType(cd.type);
              return {
                id: String(cd.id || c.id),
                serverId: String(cd.serverId || srvId),
                name: String(cd.name || 'kanal'),
                topic: typeof cd.topic === 'string' ? cd.topic : '',
                type: chType,
                readOnly: Boolean(cd.readOnly),
                voiceLimit: chType === 'voice' ? sanitizeVoiceLimit(cd.voiceLimit) : null,
                position: typeof cd.position === 'number' ? cd.position : 0,
                createdAt: toMillis(cd.createdAt),
              };
            });
            channelsMap.set(srvId, chs);
            emit();
          },
          (error) => {
            void getDoc(doc(firestoreDb, 'servers', srvId))
              .then((srvSnap) => {
                if (!srvSnap.exists()) {
                  serverMap.delete(srvId);
                  channelsMap.delete(srvId);
                  rolesMap.delete(srvId);
                  cleanupServerSubscriptions();
                  innerUnsubs.delete(srvId);
                  deleteDoc(doc(firestoreDb, 'user_servers', uid, 'memberships', srvId)).catch(
                    () => {},
                  );
                  emit();
                  return;
                }
                handleFirestoreError(error, OperationType.LIST, `servers/${srvId}/channels`);
              })
              .catch(() => {
                channelsMap.delete(srvId);
                emit();
              });
          },
        );

        const rolesQuery = query(collection(firestoreDb, 'servers', srvId, 'roles'), limit(50));
        const unsubRoles = onSnapshot(
          rolesQuery,
          (rolesSnap) => {
            const roles: ServerRole[] = rolesSnap.docs.map((r) => {
              const rd = r.data() as Record<string, unknown>;
              return {
                id: String(rd.id || r.id),
                serverId: String(rd.serverId || srvId),
                name: String(rd.name || 'Rol'),
                color: sanitizeHexColor(rd.color, '#E8A33D'),
                position: typeof rd.position === 'number' ? rd.position : 10,
                hoist: Boolean(rd.hoist),
                permissions: normalizeRolePermissions(
                  rd.permissions as Partial<RolePermissions> | undefined,
                ),
                createdAt: toMillis(rd.createdAt),
              };
            });
            rolesMap.set(srvId, roles);
            emit();
          },
          () => {
            rolesMap.set(srvId, []);
            emit();
          },
        );

        const unsubSelfMember = onSnapshot(
          doc(firestoreDb, 'servers', srvId, 'members', uid),
          (memberSnap) => {
            if (!memberSnap.exists()) {
              serverMap.delete(srvId);
              channelsMap.delete(srvId);
              rolesMap.delete(srvId);
              cleanupServerSubscriptions();
              innerUnsubs.delete(srvId);
              deleteDoc(doc(firestoreDb, 'user_servers', uid, 'memberships', srvId)).catch(
                () => {},
              );
              emit();
            }
          },
          () => {
            // Ignore transient membership listener error
          },
        );

        cleanupServerSubscriptions = () => {
          unsubSrv();
          unsubCh();
          unsubRoles();
          unsubSelfMember();
        };

        innerUnsubs.set(srvId, cleanupServerSubscriptions);
      }

      emit();
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );

  return () => {
    unsubMemberships();
    for (const cleanup of innerUnsubs.values()) {
      cleanup();
    }
    innerUnsubs.clear();
  };
}

export function subscribeServerMembers(
  serverId: string,
  onMembers: (members: UserProfile[]) => void,
): Unsubscribe {
  const path = `servers/${serverId}/members`;
  const q = query(collection(firestoreDb, 'servers', serverId, 'members'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const members = snap.docs.map((d) => mapServerMemberDoc(d.data() as Record<string, unknown>));
      members.sort((a, b) => a.displayName.localeCompare(b.displayName, 'tr'));
      onMembers(members);
    },
    (error) => {
      void getDoc(doc(firestoreDb, 'servers', serverId))
        .then((srvSnap) => {
          if (!srvSnap.exists()) {
            onMembers([]);
            return;
          }
          handleFirestoreError(error, OperationType.LIST, path);
        })
        .catch(() => onMembers([]));
    },
  );
}

async function syncMembersPermissionsForServer(
  serverId: string,
  serverOwnerId: string,
  roles: ServerRole[],
): Promise<void> {
  const membersSnap = await getDocs(
    query(collection(firestoreDb, 'servers', serverId, 'members'), limit(100)),
  ).catch(() => null);
  if (!membersSnap) return;

  const batch = writeBatch(firestoreDb);
  let dirty = 0;
  for (const mDoc of membersSnap.docs) {
    const md = mDoc.data() as Record<string, unknown>;
    const roleIds = normalizeRoleIds(md.roleIds);
    const nextPerms = resolveMemberPermissions({
      memberId: mDoc.id,
      memberRoleIds: roleIds,
      serverOwnerId,
      serverId,
      roles,
    });
    const prevPerms = md.permissions
      ? normalizeRolePermissions(md.permissions as Partial<RolePermissions>)
      : null;
    const changed =
      !prevPerms ||
      (Object.keys(nextPerms) as Array<keyof RolePermissions>).some(
        (k) => prevPerms[k] !== nextPerms[k],
      );
    if (changed) {
      batch.update(mDoc.ref, {
        permissions: nextPerms,
        updatedAt: serverTimestamp(),
      });
      dirty += 1;
    }
  }
  if (dirty > 0) {
    await batch.commit().catch(() => {});
  }
}

export async function ensurePresetRolesInFirestore(
  server: ServerSummary,
  currentUser: UserProfile,
  options?: { forceRestore?: boolean },
): Promise<void> {
  const existingRolesSnap = await getDocs(
    query(collection(firestoreDb, 'servers', server.id, 'roles'), limit(50)),
  ).catch(() => null);
  const existingById = new Map<string, Record<string, unknown>>();
  if (existingRolesSnap) {
    for (const d of existingRolesSnap.docs) {
      existingById.set(d.id, d.data() as Record<string, unknown>);
    }
  }

  const forceRestore = Boolean(options?.forceRestore);
  if (!forceRestore && existingById.size > 0) {
    return;
  }

  const finalRoles: ServerRole[] = [...(server.roles ?? [])];
  for (const preset of DEFAULT_SERVER_ROLE_PRESETS) {
    const existing = existingById.get(preset.id);
    const ref = doc(firestoreDb, 'servers', server.id, 'roles', preset.id);
    if (!existing) {
      await setDoc(ref, {
        id: preset.id,
        serverId: server.id,
        name: preset.name,
        color: preset.color,
        position: preset.position,
        hoist: preset.hoist,
        permissions: preset.permissions,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.CREATE, ref.path));
      if (!finalRoles.some((r) => r.id === preset.id)) {
        finalRoles.push({
          id: preset.id,
          serverId: server.id,
          name: preset.name,
          color: preset.color,
          position: preset.position,
          hoist: preset.hoist,
          permissions: { ...preset.permissions },
          createdAt: Date.now(),
        });
      }
    } else if (forceRestore) {
      await updateDoc(ref, {
        name: preset.name,
        color: preset.color,
        position: preset.position,
        hoist: preset.hoist,
        permissions: preset.permissions,
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, ref.path));
    }
  }

  const founderUid =
    server.ownerId && server.ownerId !== 'system'
      ? server.ownerId
      : isAdminEmail(currentUser.email, Boolean(currentUser.emailVerified))
        ? currentUser.id
        : null;

  if (founderUid) {
    const founderMemberRef = doc(firestoreDb, 'servers', server.id, 'members', founderUid);
    const founderSnap = await getDoc(founderMemberRef).catch(() => null);
    if (founderSnap?.exists()) {
      const currentRoleIds = normalizeRoleIds(founderSnap.data()?.roleIds);
      const nextRoleIds = currentRoleIds.includes('rol_kurucu')
        ? currentRoleIds
        : normalizeRoleIds(['rol_kurucu', ...currentRoleIds]);
      const founderPerms = resolveMemberPermissions({
        memberId: founderUid,
        memberRoleIds: nextRoleIds,
        serverOwnerId: server.ownerId,
        serverId: server.id,
        roles: finalRoles,
      });
      await updateDoc(founderMemberRef, {
        roleIds: nextRoleIds,
        permissions: founderPerms,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
  }
}

export async function createServerRoleInFirestore(
  serverId: string,
  input: {
    name: string;
    color: string;
    position?: number;
    hoist?: boolean;
    permissions?: Partial<RolePermissions>;
  },
): Promise<ServerRole> {
  const cleanName = clampTextField(input.name, 32);
  if (!cleanName) {
    throw new Error('Rol adı en az 1 karakter olmalıdır.');
  }
  const roleId = `rol_${crypto.randomUUID()}`;
  const color = sanitizeHexColor(input.color, '#E8A33D');
  const position = Math.max(0, Math.min(1000, Math.round(input.position ?? 10)));
  const hoist = Boolean(input.hoist);
  const permissions = normalizeRolePermissions(input.permissions);
  const path = `servers/${serverId}/roles/${roleId}`;

  try {
    await setDoc(doc(firestoreDb, 'servers', serverId, 'roles', roleId), {
      id: roleId,
      serverId,
      name: cleanName,
      color,
      position,
      hoist,
      permissions,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  return {
    id: roleId,
    serverId,
    name: cleanName,
    color,
    position,
    hoist,
    permissions,
    createdAt: Date.now(),
  };
}

export async function updateServerRoleInFirestore(
  serverId: string,
  roleId: string,
  patch: {
    name?: string;
    color?: string;
    position?: number;
    hoist?: boolean;
    permissions?: Partial<RolePermissions>;
  },
  context?: { serverOwnerId: string; roles: ServerRole[] },
): Promise<void> {
  const ref = doc(firestoreDb, 'servers', serverId, 'roles', roleId);
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (typeof patch.name === 'string') {
    const clean = clampTextField(patch.name, 32);
    if (!clean) throw new Error('Rol adı boş olamaz.');
    payload.name = clean;
  }
  if (typeof patch.color === 'string') {
    payload.color = sanitizeHexColor(patch.color, '#E8A33D');
  }
  if (typeof patch.position === 'number') {
    payload.position = Math.max(0, Math.min(1000, Math.round(patch.position)));
  }
  if (typeof patch.hoist === 'boolean') {
    payload.hoist = patch.hoist;
  }
  let nextPerms: RolePermissions | undefined;
  if (patch.permissions) {
    nextPerms = normalizeRolePermissions(patch.permissions);
    payload.permissions = nextPerms;
  }

  try {
    await updateDoc(ref, payload);
    if (nextPerms && context) {
      const updatedRoles = context.roles.map((r) =>
        r.id === roleId ? { ...r, permissions: nextPerms } : r,
      );
      await syncMembersPermissionsForServer(serverId, context.serverOwnerId, updatedRoles);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, ref.path);
  }
}

export async function deleteServerRoleInFirestore(
  serverId: string,
  roleId: string,
  context?: { serverOwnerId: string; roles: ServerRole[] },
): Promise<void> {
  const roleRef = doc(firestoreDb, 'servers', serverId, 'roles', roleId);
  try {
    await deleteDoc(roleRef);
    const membersSnap = await getDocs(
      query(collection(firestoreDb, 'servers', serverId, 'members'), limit(100)),
    );
    const remainingRoles = (context?.roles ?? []).filter((r) => r.id !== roleId);
    const batch = writeBatch(firestoreDb);
    let dirty = 0;
    for (const mDoc of membersSnap.docs) {
      const currentIds = normalizeRoleIds(mDoc.data()?.roleIds);
      if (currentIds.includes(roleId)) {
        const nextIds = currentIds.filter((id) => id !== roleId);
        const nextPerms = resolveMemberPermissions({
          memberId: mDoc.id,
          memberRoleIds: nextIds,
          serverOwnerId: context?.serverOwnerId ?? '',
          serverId,
          roles: remainingRoles,
        });
        batch.update(mDoc.ref, {
          roleIds: nextIds,
          permissions: nextPerms,
          updatedAt: serverTimestamp(),
        });
        dirty += 1;
      }
    }
    if (dirty > 0) {
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, roleRef.path);
  }
}

export async function assignMemberRolesInFirestore(
  serverId: string,
  memberId: string,
  roleIds: string[],
  context?: { serverOwnerId: string; roles: ServerRole[] },
): Promise<void> {
  const ref = doc(firestoreDb, 'servers', serverId, 'members', memberId);
  const cleanIds = normalizeRoleIds(roleIds);
  const permissions = resolveMemberPermissions({
    memberId,
    memberRoleIds: cleanIds,
    serverOwnerId: context?.serverOwnerId ?? '',
    serverId,
    roles: context?.roles ?? [],
  });
  try {
    await updateDoc(ref, {
      roleIds: cleanIds,
      permissions,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, ref.path);
  }
}

export async function createServerInFirestore(
  user: UserProfile,
  name: string,
  iconColor = '#E8A33D',
  options?: {
    avatarUrl?: string | null;
    bannerUrl?: string | null;
    bannerColor?: string;
    description?: string;
    featured?: boolean;
    visibility?: ServerVisibility;
    memberLimit?: number | null;
    channels?: Array<{
      name: string;
      topic: string;
      type: ChannelType;
      voiceLimit?: number | null;
    }>;
  },
): Promise<ServerSummary> {
  const cleanName = clampTextField(name, 50);
  if (cleanName.length < 2) {
    throw new Error('Sunucu adı en az 2 karakter olmalıdır.');
  }
  const serverId = `srv_${crypto.randomUUID()}`;
  const inviteCode = crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
  const safeColor = sanitizeHexColor(iconColor, '#E8A33D');
  const iconText = makeServerInitials(cleanName);
  const safeAvatarUrl =
    typeof options?.avatarUrl === 'string' &&
    options.avatarUrl.trim().length > 0 &&
    options.avatarUrl.length <= 150_000
      ? options.avatarUrl
      : null;
  const defaultPreset = pickDefaultBannerForServer(cleanName);
  const safeBannerUrl =
    options?.bannerUrl === null
      ? null
      : typeof options?.bannerUrl === 'string' &&
          options.bannerUrl.trim().length > 0 &&
          options.bannerUrl.length <= 200_000
        ? options.bannerUrl
        : defaultPreset.url;
  const safeBannerColor = sanitizeHexColor(options?.bannerColor, defaultPreset.accentColor);
  const safeDescription = clampTextField(options?.description, 240, '');
  const featured = options?.featured === undefined ? true : Boolean(options.featured);
  const visibility = normalizeServerVisibility(options?.visibility ?? 'public');
  const memberLimit = sanitizeServerMemberLimit(options?.memberLimit);

  const channelDefs =
    options?.channels && options.channels.length > 0
      ? options.channels.slice(0, 12)
      : [
          { name: 'genel', topic: 'Sunucu genel sohbet kanalı.', type: 'text' as ChannelType },
          { name: 'medya', topic: 'Fotoğraf ve medya galerisi.', type: 'media' as ChannelType },
          { name: 'sesli-sohbet', topic: 'Canlı sesli sohbet odası.', type: 'voice' as ChannelType, voiceLimit: null },
        ];

  const batch = writeBatch(firestoreDb);
  batch.set(doc(firestoreDb, 'servers', serverId), {
    id: serverId,
    name: cleanName,
    iconText,
    iconColor: safeColor,
    avatarUrl: safeAvatarUrl,
    bannerUrl: safeBannerUrl,
    bannerColor: safeBannerColor,
    description: safeDescription,
    featured,
    inviteCode,
    ownerId: user.id,
    visibility,
    memberLimit,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(firestoreDb, 'invites', inviteCode), {
    inviteCode,
    serverId,
    ownerId: user.id,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(firestoreDb, 'servers', serverId, 'members', user.id), {
    uid: user.id,
    username: user.username,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    presenceStatus: user.presenceStatus || 'online',
    accentColor: user.accentColor || '#E8A33D',
    online: true,
    role: 'owner',
    roleIds: [],
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const now = Date.now();
  const createdChannels: Channel[] = channelDefs.map((def, idx) => {
    const chId = `ch_${crypto.randomUUID()}`;
    const chType = normalizeChannelType(def.type);
    const chName =
      def.name
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9çğıöşü-]/gi, '')
        .slice(0, 36) || `kanal-${idx + 1}`;
    const chTopic = clampTextField(def.topic, 140, '');
    const voiceLimit = chType === 'voice' ? sanitizeVoiceLimit(def.voiceLimit) : null;
    batch.set(doc(firestoreDb, 'servers', serverId, 'channels', chId), {
      id: chId,
      serverId,
      name: chName,
      topic: chTopic,
      type: chType,
      voiceLimit,
      position: idx,
      createdAt: serverTimestamp(),
    });
    return {
      id: chId,
      serverId,
      name: chName,
      topic: chTopic,
      type: chType,
      voiceLimit,
      position: idx,
      createdAt: now + idx,
    };
  });

  const createdServer: ServerSummary = {
    id: serverId,
    name: cleanName,
    iconText,
    iconColor: safeColor,
    avatarUrl: safeAvatarUrl,
    bannerUrl: safeBannerUrl,
    bannerColor: safeBannerColor,
    description: safeDescription,
    featured,
    inviteCode,
    ownerId: user.id,
    visibility,
    memberLimit,
    createdAt: now,
    channels: createdChannels,
  };

  const featuredProjection = buildFeaturedServerProjection({
    server: createdServer,
    memberCount: 1,
  });

  batch.set(doc(firestoreDb, 'featured_servers', serverId), {
    serverId: featuredProjection.serverId,
    name: featuredProjection.name,
    description: featuredProjection.description,
    iconText: featuredProjection.iconText,
    iconColor: featuredProjection.iconColor,
    avatarUrl: featuredProjection.avatarUrl,
    bannerUrl: featuredProjection.bannerUrl,
    bannerColor: featuredProjection.bannerColor,
    inviteCode: featuredProjection.inviteCode,
    ownerId: featuredProjection.ownerId,
    memberCount: featuredProjection.memberCount,
    channelsSummary: featuredProjection.channelsSummary,
    rolesSummary: featuredProjection.rolesSummary,
    featured: featuredProjection.featured,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await setDoc(doc(firestoreDb, 'user_servers', user.id, 'memberships', serverId), {
      serverId,
      userId: user.id,
      role: 'owner',
      joinedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `servers/${serverId}`);
  }

  return createdServer;
}

export async function syncFeaturedServerFromLiveServer(serverId: string): Promise<void> {
  try {
    const [srvSnap, chSnap, rolesSnap, membersSnap, featSnap] = await Promise.all([
      getDoc(doc(firestoreDb, 'servers', serverId)),
      getDocs(query(collection(firestoreDb, 'servers', serverId, 'channels'), orderBy('position', 'asc'), limit(25))),
      getDocs(query(collection(firestoreDb, 'servers', serverId, 'roles'), limit(20))),
      getDocs(query(collection(firestoreDb, 'servers', serverId, 'members'), limit(100))),
      getDoc(doc(firestoreDb, 'featured_servers', serverId)).catch(() => null),
    ]);
    if (!srvSnap.exists()) return;
    const sd = srvSnap.data() as Record<string, unknown>;
    const channels: Channel[] = chSnap.docs.map((c) => {
      const cd = c.data() as Record<string, unknown>;
      const chType = normalizeChannelType(cd.type);
      return {
        id: String(cd.id || c.id),
        serverId,
        name: String(cd.name || 'kanal'),
        topic: typeof cd.topic === 'string' ? cd.topic : '',
        type: chType,
        readOnly: Boolean(cd.readOnly),
        voiceLimit: chType === 'voice' ? sanitizeVoiceLimit(cd.voiceLimit) : null,
        position: typeof cd.position === 'number' ? cd.position : 0,
        createdAt: toMillis(cd.createdAt),
      };
    });
    const roles: ServerRole[] = rolesSnap.docs.map((r) => {
      const rd = r.data() as Record<string, unknown>;
      return {
        id: String(rd.id || r.id),
        serverId,
        name: String(rd.name || 'Rol'),
        color: sanitizeHexColor(rd.color, '#E8A33D'),
        position: typeof rd.position === 'number' ? rd.position : 10,
        hoist: Boolean(rd.hoist),
        createdAt: toMillis(rd.createdAt),
      };
    });

    const srvSummary: ServerSummary = {
      id: serverId,
      name: String(sd.name || 'Sunucu'),
      iconText: String(sd.iconText || 'KS'),
      iconColor: sanitizeHexColor(sd.iconColor, '#5B6BFF'),
      avatarUrl: typeof sd.avatarUrl === 'string' ? sd.avatarUrl : null,
      bannerUrl: typeof sd.bannerUrl === 'string' ? sd.bannerUrl : null,
      bannerColor: sanitizeHexColor(sd.bannerColor, DEFAULT_SERVER_BANNER_COLOR),
      description: typeof sd.description === 'string' ? sd.description : '',
      featured: sd.featured === undefined ? true : Boolean(sd.featured),
      inviteCode: String(sd.inviteCode || ''),
      ownerId: String(sd.ownerId || ''),
      channels,
      roles,
      createdAt: toMillis(sd.createdAt),
    };

    const projection = buildFeaturedServerProjection({
      server: srvSummary,
      memberCount: Math.max(1, membersSnap.size),
    });

    const featRef = doc(firestoreDb, 'featured_servers', serverId);
    if (featSnap?.exists()) {
      await updateDoc(featRef, {
        name: projection.name,
        description: projection.description,
        iconText: projection.iconText,
        iconColor: projection.iconColor,
        avatarUrl: projection.avatarUrl,
        bannerUrl: projection.bannerUrl,
        bannerColor: projection.bannerColor,
        memberCount: projection.memberCount,
        channelsSummary: projection.channelsSummary,
        rolesSummary: projection.rolesSummary,
        featured: projection.featured,
        updatedAt: serverTimestamp(),
      });
    } else if (projection.inviteCode && projection.ownerId) {
      await setDoc(featRef, {
        serverId: projection.serverId,
        name: projection.name,
        description: projection.description,
        iconText: projection.iconText,
        iconColor: projection.iconColor,
        avatarUrl: projection.avatarUrl,
        bannerUrl: projection.bannerUrl,
        bannerColor: projection.bannerColor,
        inviteCode: projection.inviteCode,
        ownerId: projection.ownerId,
        memberCount: projection.memberCount,
        channelsSummary: projection.channelsSummary,
        rolesSummary: projection.rolesSummary,
        featured: projection.featured,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-blocking best-effort featured projection sync
  }
}

export async function updateServerInFirestore(
  serverId: string,
  patch: {
    name: string;
    iconColor: string;
    avatarUrl: string | null;
    bannerUrl?: string | null;
    bannerColor?: string;
    description?: string;
    featured?: boolean;
    visibility?: ServerVisibility;
    memberLimit?: number | null;
  },
): Promise<{
  name: string;
  iconText: string;
  iconColor: string;
  avatarUrl: string | null;
  bannerUrl?: string | null;
  bannerColor?: string;
  description?: string;
  featured?: boolean;
  visibility?: ServerVisibility;
  memberLimit?: number | null;
}> {
  const cleanName = clampTextField(patch.name, 50);
  if (cleanName.length < 2) {
    throw new Error('Sunucu adı en az 2 karakter olmalıdır.');
  }
  const safeColor = sanitizeHexColor(patch.iconColor, '#E8A33D');
  const iconText = makeServerInitials(cleanName);
  const safeAvatarUrl =
    typeof patch.avatarUrl === 'string' &&
    patch.avatarUrl.trim().length > 0 &&
    patch.avatarUrl.length <= 150_000
      ? patch.avatarUrl
      : null;

  const updatePayload: Record<string, unknown> = {
    name: cleanName,
    iconText,
    iconColor: safeColor,
    avatarUrl: safeAvatarUrl,
    updatedAt: serverTimestamp(),
  };

  let nextBannerUrl: string | null | undefined;
  if (patch.bannerUrl !== undefined) {
    nextBannerUrl =
      typeof patch.bannerUrl === 'string' &&
      patch.bannerUrl.trim().length > 0 &&
      patch.bannerUrl.length <= 200_000
        ? patch.bannerUrl
        : null;
    updatePayload.bannerUrl = nextBannerUrl;
  }

  let nextBannerColor: string | undefined;
  if (patch.bannerColor !== undefined) {
    nextBannerColor = sanitizeHexColor(patch.bannerColor, DEFAULT_SERVER_BANNER_COLOR);
    updatePayload.bannerColor = nextBannerColor;
  }

  let nextDescription: string | undefined;
  if (patch.description !== undefined) {
    nextDescription = clampTextField(patch.description, 240, '');
    updatePayload.description = nextDescription;
  }

  let nextFeatured: boolean | undefined;
  if (patch.featured !== undefined) {
    nextFeatured = Boolean(patch.featured);
    updatePayload.featured = nextFeatured;
  }

  let nextVisibility: ServerVisibility | undefined;
  if (patch.visibility !== undefined) {
    nextVisibility = normalizeServerVisibility(patch.visibility);
    updatePayload.visibility = nextVisibility;
  }

  let nextMemberLimit: number | null | undefined;
  if (patch.memberLimit !== undefined) {
    nextMemberLimit = sanitizeServerMemberLimit(patch.memberLimit);
    updatePayload.memberLimit = nextMemberLimit;
  }

  const ref = doc(firestoreDb, 'servers', serverId);
  try {
    await updateDoc(ref, updatePayload);
    void syncFeaturedServerFromLiveServer(serverId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, ref.path);
  }

  return {
    name: cleanName,
    iconText,
    iconColor: safeColor,
    avatarUrl: safeAvatarUrl,
    ...(nextBannerUrl !== undefined ? { bannerUrl: nextBannerUrl } : {}),
    ...(nextBannerColor !== undefined ? { bannerColor: nextBannerColor } : {}),
    ...(nextDescription !== undefined ? { description: nextDescription } : {}),
    ...(nextFeatured !== undefined ? { featured: nextFeatured } : {}),
    ...(nextVisibility !== undefined ? { visibility: nextVisibility } : {}),
    ...(nextMemberLimit !== undefined ? { memberLimit: nextMemberLimit } : {}),
  };
}

export async function deleteServerInFirestore(
  user: UserProfile,
  server: ServerSummary,
): Promise<void> {
  if (!canDeleteServer(server, user.id)) {
    throw new Error(
      server.id === DEFAULT_SERVER_ID
        ? 'Ana topluluk sunucusu silinemez.'
        : 'Bu sunucuyu yalnızca sunucu sahibi silebilir.',
    );
  }

  const serverRef = doc(firestoreDb, 'servers', server.id);

  // Clean up subcollections while the server and owner membership still exist
  const [channelsSnap, rolesSnap, voiceSnap, membersSnap] = await Promise.all([
    getDocs(query(collection(firestoreDb, 'servers', server.id, 'channels'), limit(200))).catch(
      () => null,
    ),
    getDocs(query(collection(firestoreDb, 'servers', server.id, 'roles'), limit(100))).catch(
      () => null,
    ),
    getDocs(
      query(collection(firestoreDb, 'servers', server.id, 'voice_participants'), limit(100)),
    ).catch(() => null),
    getDocs(query(collection(firestoreDb, 'servers', server.id, 'members'), limit(200))).catch(
      () => null,
    ),
  ]);

  const refsToDelete = [
    ...(channelsSnap?.docs.map((d) => d.ref) ?? []),
    ...(rolesSnap?.docs.map((d) => d.ref) ?? []),
    ...(voiceSnap?.docs.map((d) => d.ref) ?? []),
    ...(membersSnap?.docs.filter((d) => d.id !== user.id).map((d) => d.ref) ?? []),
  ];

  for (let i = 0; i < refsToDelete.length; i += 400) {
    const chunk = refsToDelete.slice(i, i + 400);
    const batch = writeBatch(firestoreDb);
    for (const ref of chunk) {
      batch.delete(ref);
    }
    await batch.commit().catch(() => {});
  }

  // Remove caller's membership index first so active listeners detach cleanly
  await deleteDoc(doc(firestoreDb, 'user_servers', user.id, 'memberships', server.id)).catch(
    () => {},
  );

  if (server.inviteCode) {
    const inviteRef = doc(firestoreDb, 'invites', normalizeInviteCode(server.inviteCode));
    const inviteSnap = await getDoc(inviteRef).catch(() => null);
    if (inviteSnap?.exists()) {
      await deleteDoc(inviteRef).catch(() => {});
    }
  }

  const featuredSnap = await getDoc(doc(firestoreDb, 'featured_servers', server.id)).catch(
    () => null,
  );
  if (featuredSnap?.exists()) {
    await deleteDoc(doc(firestoreDb, 'featured_servers', server.id)).catch(() => {});
  }

  try {
    const finalBatch = writeBatch(firestoreDb);
    finalBatch.delete(doc(firestoreDb, 'servers', server.id, 'members', user.id));
    finalBatch.delete(serverRef);
    await finalBatch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, serverRef.path);
  }
}

export async function joinServerByInviteCode(
  user: UserProfile,
  rawInviteCode: string,
): Promise<ServerSummary> {
  const code = normalizeInviteCode(rawInviteCode);
  if (!code) {
    throw new Error('Davet kodu girin.');
  }

  const invSnap = await getDoc(doc(firestoreDb, 'invites', code)).catch((err) =>
    handleFirestoreError(err, OperationType.GET, `invites/${code}`),
  );
  if (!invSnap.exists()) {
    throw new Error('Bu davet koduna sahip bir sunucu bulunamadı.');
  }
  const serverId = String(invSnap.data()?.serverId || '');
  if (!serverId) {
    throw new Error('Geçersiz davet kaydı.');
  }

  const banSnap = await getDoc(doc(firestoreDb, 'servers', serverId, 'bans', user.id)).catch(
    () => null,
  );
  if (banSnap?.exists()) {
    const reason = typeof banSnap.data()?.reason === 'string' ? banSnap.data()?.reason : '';
    throw new Error(
      reason
        ? `Bu sunucudan yasaklandınız (${reason}).`
        : 'Bu sunucudan yasaklandığınız için katılamazsınız.',
    );
  }

  try {
    await setDoc(doc(firestoreDb, 'servers', serverId, 'members', user.id), {
      uid: user.id,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      presenceStatus: user.presenceStatus || 'online',
      accentColor: user.accentColor || '#E8A33D',
      online: true,
      role: 'member',
      roleIds: [],
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(firestoreDb, 'user_servers', user.id, 'memberships', serverId), {
      serverId,
      userId: user.id,
      role: 'member',
      joinedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `servers/${serverId}/members/${user.id}`);
  }

  const srvSnap = await getDoc(doc(firestoreDb, 'servers', serverId)).catch((err) =>
    handleFirestoreError(err, OperationType.GET, `servers/${serverId}`),
  );
  const sd = (srvSnap.data() || {}) as Record<string, unknown>;
  return {
    id: serverId,
    name: String(sd.name || 'Sunucu'),
    iconText: String(sd.iconText || 'KS'),
    iconColor: sanitizeHexColor(sd.iconColor, '#5B6BFF'),
    avatarUrl: typeof sd.avatarUrl === 'string' ? sd.avatarUrl : null,
    bannerUrl: typeof sd.bannerUrl === 'string' ? sd.bannerUrl : null,
    bannerColor: sanitizeHexColor(sd.bannerColor, DEFAULT_SERVER_BANNER_COLOR),
    description: typeof sd.description === 'string' ? sd.description : '',
    featured: sd.featured === undefined ? true : Boolean(sd.featured),
    inviteCode: String(sd.inviteCode || code),
    ownerId: String(sd.ownerId || ''),
    visibility: normalizeServerVisibility(sd.visibility),
    memberLimit: sanitizeServerMemberLimit(sd.memberLimit),
    channels: [],
    createdAt: toMillis(sd.createdAt),
  };
}

export async function createChannelInFirestore(
  serverId: string,
  position: number,
  input: {
    name: string;
    topic: string;
    type: ChannelType;
    readOnly?: boolean;
    voiceLimit?: number | null;
  },
): Promise<Channel> {
  const cleanName = sanitizeChannelNameSlug(input.name);
  if (cleanName.length < 2) {
    throw new Error('Kanal adı en az 2 geçerli karakter olmalıdır.');
  }
  const cleanTopic = clampTextField(input.topic, 140, '');
  const type = normalizeChannelType(input.type);
  const readOnly = type === 'voice' ? false : Boolean(input.readOnly);
  const voiceLimit = type === 'voice' ? sanitizeVoiceLimit(input.voiceLimit) : null;
  const channelId = `ch_${crypto.randomUUID()}`;

  try {
    await setDoc(doc(firestoreDb, 'servers', serverId, 'channels', channelId), {
      id: channelId,
      serverId,
      name: cleanName,
      topic: cleanTopic,
      type,
      readOnly,
      voiceLimit,
      position: Math.max(0, Math.min(500, position)),
      createdAt: serverTimestamp(),
    });
    void syncFeaturedServerFromLiveServer(serverId);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `servers/${serverId}/channels/${channelId}`);
  }

  return {
    id: channelId,
    serverId,
    name: cleanName,
    topic: cleanTopic,
    type,
    readOnly,
    voiceLimit,
    position,
    createdAt: Date.now(),
  };
}

export async function updateChannelInFirestore(
  serverId: string,
  channelId: string,
  patch: {
    name?: string;
    topic?: string;
    type?: ChannelType;
    readOnly?: boolean;
    voiceLimit?: number | null;
  },
): Promise<void> {
  const ref = doc(firestoreDb, 'servers', serverId, 'channels', channelId);
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof patch.name === 'string') {
    const cleanName = sanitizeChannelNameSlug(patch.name);
    if (cleanName.length < 2) {
      throw new Error('Kanal adı en az 2 geçerli karakter olmalıdır.');
    }
    payload.name = cleanName;
  }
  if (typeof patch.topic === 'string') {
    payload.topic = clampTextField(patch.topic, 140, '');
  }
  if (patch.type !== undefined) {
    payload.type = normalizeChannelType(patch.type);
  }
  if (typeof patch.readOnly === 'boolean') {
    payload.readOnly = patch.readOnly;
  }
  if (patch.voiceLimit !== undefined) {
    payload.voiceLimit =
      patch.type && normalizeChannelType(patch.type) !== 'voice'
        ? null
        : sanitizeVoiceLimit(patch.voiceLimit);
  }

  try {
    await updateDoc(ref, payload);
    void syncFeaturedServerFromLiveServer(serverId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, ref.path);
  }
}

export async function deleteChannelInFirestore(
  serverId: string,
  channelId: string,
): Promise<void> {
  const ref = doc(firestoreDb, 'servers', serverId, 'channels', channelId);
  try {
    await deleteDoc(ref);
    void syncFeaturedServerFromLiveServer(serverId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, ref.path);
  }
}

export function subscribeChannelMessages(
  serverId: string,
  channelId: string,
  onMessages: (messages: ChatMessage[]) => void,
): Unsubscribe {
  const path = `servers/${serverId}/channels/${channelId}/messages`;
  const q = query(
    collection(firestoreDb, 'servers', serverId, 'channels', channelId, 'messages'),
    orderBy('createdAt', 'desc'),
    limit(120),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapMessageDoc(d.data() as Record<string, unknown>))
        .reverse();
      onMessages(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export function subscribeDmMessages(
  dmThreadId: string,
  onMessages: (messages: ChatMessage[]) => void,
): Unsubscribe {
  const path = `dm_threads/${dmThreadId}/messages`;
  const q = query(
    collection(firestoreDb, 'dm_threads', dmThreadId, 'messages'),
    orderBy('createdAt', 'desc'),
    limit(120),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapMessageDoc(d.data() as Record<string, unknown>))
        .reverse();
      onMessages(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export async function sendMessageInFirestore(input: {
  author: UserProfile;
  serverId?: string | null;
  channelId?: string | null;
  dmThreadId?: string | null;
  content: string;
  gifUrl?: string | null;
  invite?: ServerInviteCard | null;
  replyTo?: ChatMessage | null;
  attachments?: Attachment[];
}): Promise<ChatMessage> {
  const messageId = `msg_${crypto.randomUUID()}`;
  const cleanContent = clampTextField(input.content, 4000, '');
  const gifUrl = input.gifUrl ? clampTextField(input.gifUrl, 512, '') : null;
  const attachments = (input.attachments || []).slice(0, 10);
  const replyTo: ChatMessage['replyTo'] = input.replyTo
    ? {
        id: input.replyTo.id,
        authorName: clampTextField(input.replyTo.author.displayName, 40, 'Kullanıcı'),
        content: clampTextField(input.replyTo.content, 4000, ''),
        hasAttachments: input.replyTo.attachments.length > 0,
      }
    : null;

  const authorSnippet = {
    id: input.author.id,
    username: clampTextField(input.author.username, 32, 'kullanici'),
    displayName: clampTextField(input.author.displayName, 40, 'Kullanıcı'),
    avatarUrl:
      typeof input.author.avatarUrl === 'string' && input.author.avatarUrl.length <= 150_000
        ? input.author.avatarUrl
        : null,
  };

  const payload = {
    id: messageId,
    channelId: input.channelId ?? null,
    dmThreadId: input.dmThreadId ?? null,
    userId: input.author.id,
    author: authorSnippet,
    content: cleanContent,
    gifUrl,
    invite: input.invite ?? null,
    replyToId: input.replyTo?.id ?? null,
    replyTo,
    attachments,
    reactions: [],
    createdAt: serverTimestamp(),
    editedAt: null,
    updatedAt: serverTimestamp(),
  };

  if (input.serverId && input.channelId) {
    const path = `servers/${input.serverId}/channels/${input.channelId}/messages/${messageId}`;
    try {
      await setDoc(
        doc(firestoreDb, 'servers', input.serverId, 'channels', input.channelId, 'messages', messageId),
        payload,
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  } else if (input.dmThreadId) {
    const path = `dm_threads/${input.dmThreadId}/messages/${messageId}`;
    const batch = writeBatch(firestoreDb);
    batch.set(doc(firestoreDb, 'dm_threads', input.dmThreadId, 'messages', messageId), payload);
    const previewText = clampTextField(
      cleanContent || (gifUrl ? 'GIF gönderildi' : input.invite ? 'Sunucu daveti' : ''),
      200,
      '',
    );
    batch.update(doc(firestoreDb, 'dm_threads', input.dmThreadId), {
      lastMessage: {
        content: previewText,
        createdAt: Date.now(),
        hasAttachments: attachments.length > 0,
      },
      updatedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  } else {
    throw new Error('Mesaj hedefi bulunamadı.');
  }

  return {
    id: messageId,
    channelId: input.channelId ?? null,
    dmThreadId: input.dmThreadId ?? null,
    userId: input.author.id,
    author: authorSnippet,
    content: cleanContent,
    gifUrl,
    invite: input.invite ?? null,
    replyToId: input.replyTo?.id ?? null,
    replyTo,
    attachments,
    reactions: [],
    createdAt: Date.now(),
    editedAt: null,
  };
}

export async function toggleMessageReactionInFirestore(input: {
  userId: string;
  messageId: string;
  emoji: string;
  serverId?: string | null;
  channelId?: string | null;
  dmThreadId?: string | null;
}): Promise<void> {
  const msgRef =
    input.serverId && input.channelId
      ? doc(
          firestoreDb,
          'servers',
          input.serverId,
          'channels',
          input.channelId,
          'messages',
          input.messageId,
        )
      : input.dmThreadId
        ? doc(firestoreDb, 'dm_threads', input.dmThreadId, 'messages', input.messageId)
        : null;

  if (!msgRef) return;
  const path = msgRef.path;

  try {
    await runTransaction(firestoreDb, async (tx) => {
      const snap = await tx.get(msgRef);
      if (!snap.exists()) return;
      const existing = Array.isArray(snap.data()?.reactions)
        ? (snap.data()?.reactions as ReactionGroup[])
        : [];
      const next = toggleReactionInList(existing, input.emoji, input.userId, 25);
      tx.update(msgRef, {
        reactions: next,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function editMessageInFirestore(input: {
  messageId: string;
  content: string;
  serverId?: string | null;
  channelId?: string | null;
  dmThreadId?: string | null;
}): Promise<void> {
  const msgRef =
    input.serverId && input.channelId
      ? doc(
          firestoreDb,
          'servers',
          input.serverId,
          'channels',
          input.channelId,
          'messages',
          input.messageId,
        )
      : input.dmThreadId
        ? doc(firestoreDb, 'dm_threads', input.dmThreadId, 'messages', input.messageId)
        : null;
  if (!msgRef) return;
  try {
    await updateDoc(msgRef, {
      content: clampTextField(input.content, 4000, ''),
      editedAt: Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, msgRef.path);
  }
}

export async function deleteMessageInFirestore(input: {
  messageId: string;
  serverId?: string | null;
  channelId?: string | null;
  dmThreadId?: string | null;
}): Promise<void> {
  const msgRef =
    input.serverId && input.channelId
      ? doc(
          firestoreDb,
          'servers',
          input.serverId,
          'channels',
          input.channelId,
          'messages',
          input.messageId,
        )
      : input.dmThreadId
        ? doc(firestoreDb, 'dm_threads', input.dmThreadId, 'messages', input.messageId)
        : null;
  if (!msgRef) return;
  try {
    const existingSnap = await getDoc(msgRef);
    if (!existingSnap.exists()) return;
    await deleteDoc(msgRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, msgRef.path);
  }
}

// --- POLLS ---
export function subscribeChannelPolls(
  serverId: string,
  channelId: string,
  onPolls: (polls: PollItem[]) => void,
): Unsubscribe {
  const path = `servers/${serverId}/channels/${channelId}/polls`;
  const q = query(
    collection(firestoreDb, 'servers', serverId, 'channels', channelId, 'polls'),
    orderBy('createdAt', 'desc'),
    limit(50),
  );
  return onSnapshot(
    q,
    (snap) => {
      const polls: PollItem[] = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const authorRaw = (data.author || {}) as Record<string, unknown>;
        const options = Array.isArray(data.options) ? (data.options as PollOption[]) : [];
        return {
          id: String(data.id || d.id),
          channelId: String(data.channelId || channelId),
          question: String(data.question || ''),
          allowMultiple: Boolean(data.allowMultiple),
          closed: Boolean(data.closed),
          author: {
            id: String(authorRaw.id || data.userId || ''),
            username: String(authorRaw.username || 'kullanici'),
            displayName: String(authorRaw.displayName || 'Kullanıcı'),
            avatarUrl: typeof authorRaw.avatarUrl === 'string' ? authorRaw.avatarUrl : null,
          },
          options,
          totalVotes: typeof data.totalVotes === 'number' ? data.totalVotes : 0,
          createdAt: toMillis(data.createdAt),
        };
      });
      onPolls(polls);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export async function createPollInFirestore(input: {
  serverId: string;
  channelId: string;
  author: UserProfile;
  question: string;
  options: string[];
  allowMultiple: boolean;
}): Promise<PollItem> {
  const pollId = `poll_${crypto.randomUUID()}`;
  const cleanQuestion = clampTextField(input.question, 240);
  const pollOptions: PollOption[] = input.options
    .map((t) => clampTextField(t, 120))
    .filter(Boolean)
    .slice(0, 6)
    .map((text) => ({
      id: `opt_${crypto.randomUUID()}`,
      text,
      voteCount: 0,
      voterIds: [],
    }));

  const authorSnippet = {
    id: input.author.id,
    username: clampTextField(input.author.username, 32, 'kullanici'),
    displayName: clampTextField(input.author.displayName, 40, 'Kullanıcı'),
    avatarUrl:
      typeof input.author.avatarUrl === 'string' && input.author.avatarUrl.length <= 150_000
        ? input.author.avatarUrl
        : null,
  };

  const path = `servers/${input.serverId}/channels/${input.channelId}/polls/${pollId}`;
  try {
    await setDoc(
      doc(firestoreDb, 'servers', input.serverId, 'channels', input.channelId, 'polls', pollId),
      {
        id: pollId,
        channelId: input.channelId,
        userId: input.author.id,
        question: cleanQuestion,
        allowMultiple: Boolean(input.allowMultiple),
        closed: false,
        author: authorSnippet,
        options: pollOptions,
        totalVotes: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  return {
    id: pollId,
    channelId: input.channelId,
    question: cleanQuestion,
    allowMultiple: Boolean(input.allowMultiple),
    closed: false,
    author: authorSnippet,
    options: pollOptions,
    totalVotes: 0,
    createdAt: Date.now(),
  };
}

export async function votePollInFirestore(input: {
  serverId: string;
  channelId: string;
  pollId: string;
  optionId: string;
  userId: string;
}): Promise<PollItem | null> {
  const pollRef = doc(
    firestoreDb,
    'servers',
    input.serverId,
    'channels',
    input.channelId,
    'polls',
    input.pollId,
  );
  try {
    return await runTransaction(firestoreDb, async (tx) => {
      const snap = await tx.get(pollRef);
      if (!snap.exists()) return null;
      const data = snap.data() as Record<string, unknown>;
      if (data.closed) return null;

      const allowMultiple = Boolean(data.allowMultiple);
      const currentOptions = Array.isArray(data.options) ? (data.options as PollOption[]) : [];
      const targetOpt = currentOptions.find((o) => o.id === input.optionId);
      if (!targetOpt) return null;

      const alreadyVotedThis = targetOpt.voterIds.includes(input.userId);
      const nextOptions: PollOption[] = currentOptions.map((opt) => {
        let voters = [...opt.voterIds];
        if (opt.id === input.optionId) {
          voters = alreadyVotedThis
            ? voters.filter((id) => id !== input.userId)
            : [...voters, input.userId];
        } else if (!allowMultiple && !alreadyVotedThis) {
          voters = voters.filter((id) => id !== input.userId);
        }
        return {
          ...opt,
          voterIds: voters,
          voteCount: voters.length,
        };
      });

      const totalVotes = nextOptions.reduce((sum, o) => sum + o.voteCount, 0);
      tx.update(pollRef, {
        options: nextOptions,
        totalVotes,
        updatedAt: serverTimestamp(),
      });

      const authorRaw = (data.author || {}) as Record<string, unknown>;
      return {
        id: String(data.id || input.pollId),
        channelId: String(data.channelId || input.channelId),
        question: String(data.question || ''),
        allowMultiple,
        closed: false,
        author: {
          id: String(authorRaw.id || data.userId || ''),
          username: String(authorRaw.username || 'kullanici'),
          displayName: String(authorRaw.displayName || 'Kullanıcı'),
          avatarUrl: typeof authorRaw.avatarUrl === 'string' ? authorRaw.avatarUrl : null,
        },
        options: nextOptions,
        totalVotes,
        createdAt: toMillis(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, pollRef.path);
  }
}

// --- FORUM ---
export function subscribeForumPosts(
  serverId: string,
  channelId: string,
  viewerUid: string,
  onPosts: (posts: ForumPost[]) => void,
): Unsubscribe {
  const path = `servers/${serverId}/channels/${channelId}/forum_posts`;
  const q = query(
    collection(firestoreDb, 'servers', serverId, 'channels', channelId, 'forum_posts'),
    orderBy('updatedAt', 'desc'),
    limit(80),
  );
  return onSnapshot(
    q,
    (snap) => {
      const posts: ForumPost[] = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const authorRaw = (data.author || {}) as Record<string, unknown>;
        const likedBy = Array.isArray(data.likedByUserIds)
          ? (data.likedByUserIds as string[])
          : [];
        return {
          id: String(data.id || d.id),
          channelId: String(data.channelId || channelId),
          userId: String(data.userId || ''),
          author: {
            id: String(authorRaw.id || data.userId || ''),
            username: String(authorRaw.username || 'kullanici'),
            displayName: String(authorRaw.displayName || 'Kullanıcı'),
            avatarUrl: typeof authorRaw.avatarUrl === 'string' ? authorRaw.avatarUrl : null,
          },
          title: String(data.title || ''),
          content: String(data.content || ''),
          tag: String(data.tag || 'Genel'),
          pinned: Boolean(data.pinned),
          likeCount: typeof data.likeCount === 'number' ? data.likeCount : likedBy.length,
          likedByMe: likedBy.includes(viewerUid),
          replyCount: typeof data.replyCount === 'number' ? data.replyCount : 0,
          createdAt: toMillis(data.createdAt),
          updatedAt: toMillis(data.updatedAt),
        };
      });
      posts.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
      onPosts(posts);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export async function createForumPostInFirestore(input: {
  serverId: string;
  channelId: string;
  author: UserProfile;
  title: string;
  content: string;
  tag: string;
}): Promise<ForumPost> {
  const postId = `fp_${crypto.randomUUID()}`;
  const cleanTitle = clampTextField(input.title, 140);
  const cleanContent = clampTextField(input.content, 4000);
  const cleanTag = clampTextField(input.tag, 32, 'Genel');
  const authorSnippet = {
    id: input.author.id,
    username: clampTextField(input.author.username, 32, 'kullanici'),
    displayName: clampTextField(input.author.displayName, 40, 'Kullanıcı'),
    avatarUrl:
      typeof input.author.avatarUrl === 'string' && input.author.avatarUrl.length <= 150_000
        ? input.author.avatarUrl
        : null,
  };

  const path = `servers/${input.serverId}/channels/${input.channelId}/forum_posts/${postId}`;
  try {
    await setDoc(
      doc(firestoreDb, 'servers', input.serverId, 'channels', input.channelId, 'forum_posts', postId),
      {
        id: postId,
        channelId: input.channelId,
        userId: input.author.id,
        author: authorSnippet,
        title: cleanTitle,
        content: cleanContent,
        tag: cleanTag,
        pinned: false,
        likedByUserIds: [],
        likeCount: 0,
        replyCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  const now = Date.now();
  return {
    id: postId,
    channelId: input.channelId,
    userId: input.author.id,
    author: authorSnippet,
    title: cleanTitle,
    content: cleanContent,
    tag: cleanTag,
    pinned: false,
    likeCount: 0,
    likedByMe: false,
    replyCount: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export async function toggleForumLikeInFirestore(input: {
  serverId: string;
  channelId: string;
  postId: string;
  userId: string;
}): Promise<void> {
  const postRef = doc(
    firestoreDb,
    'servers',
    input.serverId,
    'channels',
    input.channelId,
    'forum_posts',
    input.postId,
  );
  try {
    await runTransaction(firestoreDb, async (tx) => {
      const snap = await tx.get(postRef);
      if (!snap.exists()) return;
      const liked = Array.isArray(snap.data()?.likedByUserIds)
        ? [...(snap.data()?.likedByUserIds as string[])]
        : [];
      const exists = liked.includes(input.userId);
      const next = exists
        ? liked.filter((id) => id !== input.userId)
        : liked.length < 500
          ? [...liked, input.userId]
          : liked;
      tx.update(postRef, {
        likedByUserIds: next,
        likeCount: next.length,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, postRef.path);
  }
}

export function subscribeForumReplies(
  serverId: string,
  channelId: string,
  postId: string,
  onReplies: (replies: ForumReply[]) => void,
): Unsubscribe {
  const path = `servers/${serverId}/channels/${channelId}/forum_posts/${postId}/replies`;
  const q = query(
    collection(
      firestoreDb,
      'servers',
      serverId,
      'channels',
      channelId,
      'forum_posts',
      postId,
      'replies',
    ),
    orderBy('createdAt', 'asc'),
    limit(150),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: ForumReply[] = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const authorRaw = (data.author || {}) as Record<string, unknown>;
        return {
          id: String(data.id || d.id),
          postId: String(data.postId || postId),
          userId: String(data.userId || ''),
          author: {
            id: String(authorRaw.id || data.userId || ''),
            username: String(authorRaw.username || 'kullanici'),
            displayName: String(authorRaw.displayName || 'Kullanıcı'),
            avatarUrl: typeof authorRaw.avatarUrl === 'string' ? authorRaw.avatarUrl : null,
          },
          content: String(data.content || ''),
          createdAt: toMillis(data.createdAt),
        };
      });
      onReplies(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export async function createForumReplyInFirestore(input: {
  serverId: string;
  channelId: string;
  postId: string;
  author: UserProfile;
  content: string;
}): Promise<ForumReply> {
  const replyId = `frp_${crypto.randomUUID()}`;
  const cleanContent = clampTextField(input.content, 2000);
  const authorSnippet = {
    id: input.author.id,
    username: clampTextField(input.author.username, 32, 'kullanici'),
    displayName: clampTextField(input.author.displayName, 40, 'Kullanıcı'),
    avatarUrl:
      typeof input.author.avatarUrl === 'string' && input.author.avatarUrl.length <= 150_000
        ? input.author.avatarUrl
        : null,
  };

  const replyRef = doc(
    firestoreDb,
    'servers',
    input.serverId,
    'channels',
    input.channelId,
    'forum_posts',
    input.postId,
    'replies',
    replyId,
  );
  const postRef = doc(
    firestoreDb,
    'servers',
    input.serverId,
    'channels',
    input.channelId,
    'forum_posts',
    input.postId,
  );

  const batch = writeBatch(firestoreDb);
  batch.set(replyRef, {
    id: replyId,
    postId: input.postId,
    userId: input.author.id,
    author: authorSnippet,
    content: cleanContent,
    createdAt: serverTimestamp(),
  });
  batch.update(postRef, {
    replyCount: increment(1),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, replyRef.path);
  }

  return {
    id: replyId,
    postId: input.postId,
    userId: input.author.id,
    author: authorSnippet,
    content: cleanContent,
    createdAt: Date.now(),
  };
}

// --- DIRECT MESSAGES & GROUP CHATS ---
function makeGroupFallbackPeer(threadId: string, groupName: string, groupAvatarColor: string): UserProfile {
  return {
    id: threadId,
    username: 'grup',
    displayName: groupName,
    avatarUrl: null,
    bio: 'Grup sohbeti',
    bannerColor: groupAvatarColor,
    accentColor: groupAvatarColor,
    online: false,
    createdAt: Date.now(),
  };
}

export function subscribeDmThreads(
  uid: string,
  directoryById: Map<string, UserProfile>,
  onThreads: (threads: DmThread[]) => void,
): Unsubscribe {
  const path = 'dm_threads';
  const q = query(
    collection(firestoreDb, path),
    where('participantIds', 'array-contains', uid),
    limit(60),
  );
  return onSnapshot(
    q,
    async (snap) => {
      const rawThreads = snap.docs.map((d) => ({
        id: d.id,
        data: d.data() as Record<string, unknown>,
      }));

      const missingPeerIds = new Set<string>();
      for (const item of rawThreads) {
        const d = item.data;
        const pIds = Array.isArray(d.participantIds)
          ? (d.participantIds as unknown[]).filter((x): x is string => typeof x === 'string')
          : [];
        if (d.isGroup === true) {
          for (const pid of pIds) {
            if (pid && !directoryById.has(pid)) missingPeerIds.add(pid);
          }
        } else {
          const u1 = String(d.user1Id || '');
          const u2 = String(d.user2Id || '');
          const peerId = u1 === uid ? u2 : u1;
          if (peerId && !directoryById.has(peerId)) {
            missingPeerIds.add(peerId);
          }
        }
      }

      const fetchedPeers = new Map<string, UserProfile>();
      await Promise.all(
        [...missingPeerIds].slice(0, 80).map(async (peerId) => {
          try {
            const pSnap = await getDoc(doc(firestoreDb, 'public_profiles', peerId));
            if (pSnap.exists()) {
              fetchedPeers.set(
                peerId,
                mapPublicProfileDoc(pSnap.data() as Record<string, unknown>, uid),
              );
            }
          } catch {
            // ignore inaccessible peer
          }
        }),
      );

      const threads: DmThread[] = [];
      for (const item of rawThreads) {
        const d = item.data;
        const threadId = String(d.id || item.id);
        const participantIds = Array.isArray(d.participantIds)
          ? (d.participantIds as unknown[]).filter((x): x is string => typeof x === 'string')
          : [];

        if (d.isGroup === true) {
          const groupName = clampTextField(String(d.groupName || 'Grup Sohbeti'), 64, 'Grup Sohbeti');
          const groupAvatarColor = sanitizeHexColor(d.groupAvatarColor, '#22D3EE');
          const participantProfiles = participantIds
            .map((pid) => directoryById.get(pid) || fetchedPeers.get(pid))
            .filter((p): p is UserProfile => Boolean(p));
          threads.push({
            id: threadId,
            peer: makeGroupFallbackPeer(threadId, groupName, groupAvatarColor),
            isGroup: true,
            groupName,
            groupAvatarColor,
            createdBy: typeof d.createdBy === 'string' ? d.createdBy : undefined,
            participantIds,
            participantProfiles,
            lastMessage: (d.lastMessage as DmThread['lastMessage'] | undefined) ?? null,
            createdAt: toMillis(d.createdAt),
          });
          continue;
        }

        const u1 = String(d.user1Id || '');
        const u2 = String(d.user2Id || '');
        const peerId = u1 === uid ? u2 : u1;
        const peer = directoryById.get(peerId) || fetchedPeers.get(peerId);
        if (!peer) continue;
        threads.push({
          id: threadId,
          peer,
          isGroup: false,
          participantIds,
          participantProfiles: [peer],
          lastMessage: (d.lastMessage as DmThread['lastMessage'] | undefined) ?? null,
          createdAt: toMillis(d.createdAt),
        });
      }
      threads.sort(
        (a, b) =>
          (b.lastMessage?.createdAt ?? b.createdAt) - (a.lastMessage?.createdAt ?? a.createdAt),
      );
      onThreads(threads);
    },
    (error) => {
      if (isFirestoreOfflineError(error)) return;
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function startDmWithUserInFirestore(
  me: UserProfile,
  targetUser: UserProfile,
): Promise<DmThread> {
  if (!targetUser.id || targetUser.id === me.id) {
    throw new Error('Geçerli bir kullanıcı seçin.');
  }
  const [u1, u2] = [me.id, targetUser.id].sort();
  const threadId = buildDeterministicPairId('dm', u1, u2);
  const ref = doc(firestoreDb, 'dm_threads', threadId);

  const existing = await getDoc(ref).catch((err) =>
    handleFirestoreError(err, OperationType.GET, `dm_threads/${threadId}`),
  );

  if (existing.exists()) {
    const d = existing.data() as Record<string, unknown>;
    return {
      id: threadId,
      peer: targetUser,
      isGroup: false,
      participantIds: [u1, u2],
      participantProfiles: [targetUser],
      lastMessage: (d.lastMessage as DmThread['lastMessage'] | undefined) ?? null,
      createdAt: toMillis(d.createdAt),
    };
  }

  try {
    await setDoc(ref, {
      id: threadId,
      user1Id: u1,
      user2Id: u2,
      participantIds: [u1, u2],
      lastMessage: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `dm_threads/${threadId}`);
  }

  return {
    id: threadId,
    peer: targetUser,
    isGroup: false,
    participantIds: [u1, u2],
    participantProfiles: [targetUser],
    lastMessage: null,
    createdAt: Date.now(),
  };
}

export async function createGroupDmThreadInFirestore(input: {
  creator: UserProfile;
  members: UserProfile[];
  groupName: string;
  groupAvatarColor?: string;
}): Promise<DmThread> {
  const uniqueMembers = new Map<string, UserProfile>();
  for (const m of input.members) {
    if (m.id && m.id !== input.creator.id) {
      uniqueMembers.set(m.id, m);
    }
  }
  const others = [...uniqueMembers.values()].slice(0, 31);
  if (others.length < 1) {
    throw new Error('Grup kurmak için en az 1 arkadaş seçin.');
  }

  const cleanName = clampTextField(input.groupName, 64, 'Yeni Grup');
  const avatarColor = sanitizeHexColor(input.groupAvatarColor, '#22D3EE');
  const threadId = `grp_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  const participantIds = [input.creator.id, ...others.map((m) => m.id)];
  const ref = doc(firestoreDb, 'dm_threads', threadId);

  try {
    await setDoc(ref, {
      id: threadId,
      user1Id: input.creator.id,
      user2Id: others[0].id,
      participantIds,
      isGroup: true,
      groupName: cleanName,
      groupAvatarColor: avatarColor,
      createdBy: input.creator.id,
      lastMessage: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `dm_threads/${threadId}`);
  }

  return {
    id: threadId,
    peer: makeGroupFallbackPeer(threadId, cleanName, avatarColor),
    isGroup: true,
    groupName: cleanName,
    groupAvatarColor: avatarColor,
    createdBy: input.creator.id,
    participantIds,
    participantProfiles: [input.creator, ...others],
    lastMessage: null,
    createdAt: Date.now(),
  };
}

export async function addGroupDmMembersInFirestore(
  threadId: string,
  currentParticipantIds: string[],
  newMemberIds: string[],
): Promise<string[]> {
  const merged = [...new Set([...currentParticipantIds, ...newMemberIds.filter(Boolean)])].slice(0, 32);
  const ref = doc(firestoreDb, 'dm_threads', threadId);
  try {
    await updateDoc(ref, {
      participantIds: merged,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `dm_threads/${threadId}`);
  }
  return merged;
}

export async function updateGroupDmNameInFirestore(
  threadId: string,
  groupName: string,
  groupAvatarColor?: string,
): Promise<void> {
  const cleanName = clampTextField(groupName, 64, 'Grup Sohbeti');
  const patch: Record<string, unknown> = {
    groupName: cleanName,
    updatedAt: serverTimestamp(),
  };
  if (groupAvatarColor) {
    patch.groupAvatarColor = sanitizeHexColor(groupAvatarColor, '#22D3EE');
  }
  const ref = doc(firestoreDb, 'dm_threads', threadId);
  try {
    await updateDoc(ref, patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `dm_threads/${threadId}`);
  }
}

export async function leaveGroupDmThreadInFirestore(
  threadId: string,
  currentParticipantIds: string[],
  myUid: string,
): Promise<void> {
  const nextIds = currentParticipantIds.filter((id) => id !== myUid);
  const ref = doc(firestoreDb, 'dm_threads', threadId);
  try {
    await deleteDoc(doc(firestoreDb, 'dm_threads', threadId, 'voice_participants', myUid)).catch(() => {});
    if (nextIds.length >= 1) {
      await updateDoc(ref, {
        participantIds: nextIds,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `dm_threads/${threadId}`);
  }
}

// --- DM & GROUP VOICE CALLS ---
export function subscribeDmVoiceParticipants(
  threadId: string,
  onParticipants: (threadId: string, participants: VoiceParticipant[]) => void,
): Unsubscribe {
  const path = `dm_threads/${threadId}/voice_participants`;
  return onSnapshot(
    query(collection(firestoreDb, 'dm_threads', threadId, 'voice_participants'), limit(32)),
    (snap) => {
      const list: VoiceParticipant[] = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          userId: String(data.userId || d.id),
          username: String(data.username || 'kullanici'),
          displayName: String(data.displayName || 'Üye'),
          avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : null,
          channelId: String(data.channelId || threadId),
          serverId: String(data.serverId || threadId),
          muted: Boolean(data.muted),
          deafened: Boolean(data.deafened),
          serverMuted: false,
          mutedBy: null,
          speaking: Boolean(data.speaking),
          isStreaming: Boolean(data.isStreaming),
          streamTitle: typeof data.streamTitle === 'string' ? data.streamTitle : '',
          streamSource:
            data.streamSource === 'screen' || data.streamSource === 'camera'
              ? data.streamSource
              : null,
          streamStartedAt:
            typeof data.streamStartedAt === 'number' && Number.isFinite(data.streamStartedAt)
              ? data.streamStartedAt
              : null,
          joinedAt: toMillis(data.joinedAt),
        };
      });
      onParticipants(threadId, list);
    },
    (error) => {
      if (isFirestoreOfflineError(error)) return;
      onParticipants(threadId, []);
    },
  );
}

export async function joinDmVoiceInFirestore(input: {
  user: UserProfile;
  threadId: string;
  muted: boolean;
  deafened: boolean;
}): Promise<void> {
  if (!input.threadId || !input.user?.id) return;
  const ref = doc(firestoreDb, 'dm_threads', input.threadId, 'voice_participants', input.user.id);
  const safeUsername = clampTextField(input.user.username, 32, 'kullanici').trim() || 'kullanici';
  const safeDisplayName = clampTextField(input.user.displayName, 40, 'Üye').trim() || 'Üye';
  const safeAvatarUrl =
    typeof input.user.avatarUrl === 'string' &&
    input.user.avatarUrl.trim().length > 0 &&
    input.user.avatarUrl.length <= 150_000
      ? input.user.avatarUrl
      : null;
  try {
    await setDoc(ref, {
      userId: input.user.id,
      username: safeUsername,
      displayName: safeDisplayName,
      avatarUrl: safeAvatarUrl,
      channelId: input.threadId,
      serverId: input.threadId,
      muted: Boolean(input.muted),
      deafened: Boolean(input.deafened),
      speaking: false,
      isStreaming: false,
      streamTitle: '',
      streamSource: null,
      streamStartedAt: null,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, ref.path);
  }
}

export async function updateDmVoiceStateInFirestore(input: {
  userId: string;
  threadId: string;
  muted?: boolean;
  deafened?: boolean;
  speaking?: boolean;
  isStreaming?: boolean;
  streamTitle?: string;
  streamSource?: 'screen' | 'camera' | null;
  streamStartedAt?: number | null;
}): Promise<void> {
  const ref = doc(firestoreDb, 'dm_threads', input.threadId, 'voice_participants', input.userId);
  const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (typeof input.muted === 'boolean') patch.muted = input.muted;
  if (typeof input.deafened === 'boolean') patch.deafened = input.deafened;
  if (typeof input.speaking === 'boolean') patch.speaking = input.speaking;
  if (typeof input.isStreaming === 'boolean') patch.isStreaming = input.isStreaming;
  if (typeof input.streamTitle === 'string') {
    patch.streamTitle = clampTextField(input.streamTitle, 80, '');
  }
  if (input.streamSource !== undefined) {
    patch.streamSource =
      input.streamSource === 'screen' || input.streamSource === 'camera'
        ? input.streamSource
        : null;
  }
  if (input.streamStartedAt !== undefined) {
    patch.streamStartedAt =
      typeof input.streamStartedAt === 'number' && Number.isFinite(input.streamStartedAt)
        ? Math.max(0, Math.floor(input.streamStartedAt))
        : null;
  }
  try {
    await updateDoc(ref, patch);
  } catch {
    // Ignore if already left call
  }
}

export async function leaveDmVoiceInFirestore(userId: string, threadId: string): Promise<void> {
  try {
    await deleteDoc(doc(firestoreDb, 'dm_threads', threadId, 'voice_participants', userId));
  } catch {
    // Ignore if already removed
  }
}

// --- FRIENDS ---
export function subscribeFriendships(
  uid: string,
  directoryById: Map<string, UserProfile>,
  onFriends: (friends: FriendRelation[]) => void,
): Unsubscribe {
  const path = 'friendships';
  const q = query(
    collection(firestoreDb, path),
    where('participantIds', 'array-contains', uid),
    limit(100),
  );
  return onSnapshot(
    q,
    async (snap) => {
      const missingPeerIds = new Set<string>();
      const rows = snap.docs.map((d) => ({
        id: d.id,
        data: d.data() as Record<string, unknown>,
      }));

      for (const r of rows) {
        const reqId = String(r.data.requesterId || '');
        const addId = String(r.data.addresseeId || '');
        const peerId = reqId === uid ? addId : reqId;
        if (peerId && !directoryById.has(peerId)) missingPeerIds.add(peerId);
      }

      const fetchedPeers = new Map<string, UserProfile>();
      await Promise.all(
        [...missingPeerIds].map(async (peerId) => {
          try {
            const pSnap = await getDoc(doc(firestoreDb, 'public_profiles', peerId));
            if (pSnap.exists()) {
              fetchedPeers.set(
                peerId,
                mapPublicProfileDoc(pSnap.data() as Record<string, unknown>, uid),
              );
            }
          } catch {
            // ignore missing peer
          }
        }),
      );

      const list: FriendRelation[] = [];
      for (const r of rows) {
        const d = r.data;
        const reqId = String(d.requesterId || '');
        const addId = String(d.addresseeId || '');
        const isRequester = reqId === uid;
        const isAddressee = addId === uid;
        if (!isRequester && !isAddressee) continue;
        const peerId = isRequester ? addId : reqId;
        const peer = directoryById.get(peerId) || fetchedPeers.get(peerId);
        if (!peer) continue;
        const status = d.status === 'accepted' ? 'accepted' : 'pending';
        list.push({
          id: String(d.id || r.id),
          status,
          direction: status === 'accepted' ? 'accepted' : isAddressee ? 'incoming' : 'outgoing',
          peer,
          createdAt: toMillis(d.createdAt),
        });
      }
      list.sort((a, b) => b.createdAt - a.createdAt);
      onFriends(list);
    },
    (error) => {
      if (isFirestoreOfflineError(error)) return;
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function sendFriendRequestInFirestore(
  myUid: string,
  input: { username?: string; userId?: string },
): Promise<void> {
  let targetUid = input.userId?.trim() || '';
  if (!targetUid && input.username) {
    const cleanHandle = input.username.trim().replace(/^@/, '').toLowerCase();
    if (!cleanHandle) {
      throw new Error('Arkadaş eklemek için kullanıcı adı girin.');
    }
    const uSnap = await resilientGetDoc(doc(firestoreDb, 'usernames', cleanHandle)).catch((err) =>
      handleFirestoreError(err, OperationType.GET, `usernames/${cleanHandle}`),
    );
    if (!uSnap.exists()) {
      throw new Error('Bu kullanıcı adına sahip kimse bulunamadı.');
    }
    targetUid = String(uSnap.data()?.uid || '');
  }

  if (!targetUid) {
    throw new Error('Bu kullanıcı adına sahip kimse bulunamadı.');
  }
  if (targetUid === myUid) {
    throw new Error('Kendinizi arkadaş olarak ekleyemezsiniz.');
  }

  const relationId = buildDeterministicPairId('fr', myUid, targetUid);
  const ref = doc(firestoreDb, 'friendships', relationId);
  const existingSnap = await resilientGetDoc(ref).catch((err) =>
    handleFirestoreError(err, OperationType.GET, `friendships/${relationId}`),
  );

  if (existingSnap.exists()) {
    const d = existingSnap.data() as Record<string, unknown>;
    if (d.status === 'accepted') {
      throw new Error('Bu kullanıcıyla zaten arkadaşsınız.');
    }
    if (d.requesterId === targetUid && d.addresseeId === myUid) {
      await acceptFriendInFirestore(relationId);
      return;
    }
    throw new Error('Zaten arkadaşlık isteği gönderildi.');
  }

  const participantIds = [myUid, targetUid].sort();
  try {
    await setDoc(ref, {
      id: relationId,
      requesterId: myUid,
      addresseeId: targetUid,
      participantIds,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `friendships/${relationId}`);
  }
}

export async function acceptFriendInFirestore(relationId: string): Promise<void> {
  const ref = doc(firestoreDb, 'friendships', relationId);
  await auth.authStateReady().catch(() => {});
  const myUid = auth.currentUser?.uid || '';
  if (!myUid) {
    throw new Error('İsteği kabul etmek için oturum açmış olmanız gerekir.');
  }

  let snap;
  try {
    snap = await resilientGetDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `friendships/${relationId}`);
  }

  if (!snap.exists()) {
    throw new Error('Bu arkadaşlık isteği artık mevcut değil.');
  }
  const data = snap.data() as Record<string, unknown>;
  if (data.status === 'accepted') {
    return;
  }
  if (String(data.addresseeId || '') !== myUid) {
    throw new Error('Bu arkadaşlık isteğini yalnızca alıcı kabul edebilir.');
  }

  try {
    await updateDoc(ref, {
      status: 'accepted',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `friendships/${relationId}`);
  }
}

export async function removeFriendInFirestore(relationId: string): Promise<void> {
  const ref = doc(firestoreDb, 'friendships', relationId);
  try {
    await deleteDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `friendships/${relationId}`);
  }
}

// --- TYPING INDICATORS ---
export function subscribeTypingStatus(
  target: { mode: 'server' | 'dm'; serverId?: string | null; channelId?: string | null; dmThreadId?: string | null },
  myUid: string,
  onTypingUsers: (typingMap: Map<string, string>) => void,
): Unsubscribe {
  const coll =
    target.mode === 'server' && target.serverId
      ? collection(firestoreDb, 'servers', target.serverId, 'typing')
      : target.mode === 'dm' && target.dmThreadId
        ? collection(firestoreDb, 'dm_threads', target.dmThreadId, 'typing')
        : null;

  if (!coll) return () => {};
  const path = coll.path;

  return onSnapshot(
    query(coll, limit(30)),
    (snap) => {
      const now = Date.now();
      const map = new Map<string, string>();
      for (const d of snap.docs) {
        const data = d.data() as Record<string, unknown>;
        if (!data.isTyping || data.userId === myUid) continue;
        if (target.mode === 'server' && data.channelId !== target.channelId) continue;
        if (target.mode === 'dm' && data.dmThreadId !== target.dmThreadId) continue;
        const updatedMs = toMillis(data.updatedAt);
        if (now - updatedMs > 8000) continue;
        map.set(String(data.userId), String(data.displayName || 'Üye'));
      }
      onTypingUsers(map);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export async function setTypingInFirestore(input: {
  user: UserProfile;
  serverId?: string | null;
  channelId?: string | null;
  dmThreadId?: string | null;
  isTyping: boolean;
}): Promise<void> {
  const ref =
    input.serverId && input.channelId
      ? doc(firestoreDb, 'servers', input.serverId, 'typing', input.user.id)
      : input.dmThreadId
        ? doc(firestoreDb, 'dm_threads', input.dmThreadId, 'typing', input.user.id)
        : null;
  if (!ref) return;
  try {
    await setDoc(ref, {
      userId: input.user.id,
      displayName: clampTextField(input.user.displayName, 40, 'Üye'),
      channelId: input.channelId ?? null,
      dmThreadId: input.dmThreadId ?? null,
      isTyping: Boolean(input.isTyping),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore transient typing indicator write failure
  }
}

// --- VOICE ROOMS & WEBRTC SIGNALING ---
export function subscribeServerVoiceParticipants(
  serverId: string,
  onParticipants: (serverId: string, participants: VoiceParticipant[]) => void,
): Unsubscribe {
  const path = `servers/${serverId}/voice_participants`;
  return onSnapshot(
    query(collection(firestoreDb, 'servers', serverId, 'voice_participants'), limit(50)),
    (snap) => {
      const list: VoiceParticipant[] = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          userId: String(data.userId || d.id),
          username: String(data.username || 'kullanici'),
          displayName: String(data.displayName || 'Üye'),
          avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : null,
          channelId: String(data.channelId || ''),
          serverId: String(data.serverId || serverId),
          muted: Boolean(data.muted),
          deafened: Boolean(data.deafened),
          serverMuted: Boolean(data.serverMuted),
          mutedBy: typeof data.mutedBy === 'string' ? data.mutedBy : null,
          speaking: Boolean(data.speaking),
          isStreaming: Boolean(data.isStreaming),
          streamTitle: typeof data.streamTitle === 'string' ? data.streamTitle : '',
          streamSource:
            data.streamSource === 'screen' || data.streamSource === 'camera'
              ? data.streamSource
              : null,
          streamStartedAt:
            typeof data.streamStartedAt === 'number' && Number.isFinite(data.streamStartedAt)
              ? data.streamStartedAt
              : null,
          joinedAt: toMillis(data.joinedAt),
        };
      });
      onParticipants(serverId, list);
    },
    (error) => {
      void getDoc(doc(firestoreDb, 'servers', serverId))
        .then((srvSnap) => {
          if (!srvSnap.exists()) {
            onParticipants(serverId, []);
            return;
          }
          handleFirestoreError(error, OperationType.LIST, path);
        })
        .catch(() => onParticipants(serverId, []));
    },
  );
}

export async function joinVoiceInFirestore(input: {
  user: UserProfile;
  serverId: string;
  channelId: string;
  muted: boolean;
  deafened: boolean;
}): Promise<void> {
  const ref = doc(firestoreDb, 'servers', input.serverId, 'voice_participants', input.user.id);
  try {
    await setDoc(ref, {
      userId: input.user.id,
      username: clampTextField(input.user.username, 32, 'kullanici'),
      displayName: clampTextField(input.user.displayName, 40, 'Üye'),
      avatarUrl:
        typeof input.user.avatarUrl === 'string' && input.user.avatarUrl.length <= 150_000
          ? input.user.avatarUrl
          : null,
      channelId: input.channelId,
      serverId: input.serverId,
      muted: Boolean(input.muted),
      deafened: Boolean(input.deafened),
      speaking: false,
      isStreaming: false,
      streamTitle: '',
      streamSource: null,
      streamStartedAt: null,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, ref.path);
  }
}

export async function updateVoiceStateInFirestore(input: {
  userId: string;
  serverId: string;
  muted?: boolean;
  deafened?: boolean;
  speaking?: boolean;
  isStreaming?: boolean;
  streamTitle?: string;
  streamSource?: 'screen' | 'camera' | null;
  streamStartedAt?: number | null;
}): Promise<void> {
  const ref = doc(firestoreDb, 'servers', input.serverId, 'voice_participants', input.userId);
  const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (typeof input.muted === 'boolean') patch.muted = input.muted;
  if (typeof input.deafened === 'boolean') patch.deafened = input.deafened;
  if (typeof input.speaking === 'boolean') patch.speaking = input.speaking;
  if (typeof input.isStreaming === 'boolean') patch.isStreaming = input.isStreaming;
  if (typeof input.streamTitle === 'string') {
    patch.streamTitle = clampTextField(input.streamTitle, 80, '');
  }
  if (input.streamSource !== undefined) {
    patch.streamSource =
      input.streamSource === 'screen' || input.streamSource === 'camera'
        ? input.streamSource
        : null;
  }
  if (input.streamStartedAt !== undefined) {
    patch.streamStartedAt =
      typeof input.streamStartedAt === 'number' && Number.isFinite(input.streamStartedAt)
        ? Math.max(0, Math.floor(input.streamStartedAt))
        : null;
  }
  try {
    await updateDoc(ref, patch);
  } catch {
    // Ignore if already left channel
  }
}

export async function leaveVoiceInFirestore(userId: string, serverId: string): Promise<void> {
  try {
    await deleteDoc(doc(firestoreDb, 'servers', serverId, 'voice_participants', userId));
  } catch {
    // Ignore if already removed
  }
}

export async function kickMemberFromVoiceInFirestore(
  serverId: string,
  targetUserId: string,
): Promise<void> {
  const ref = doc(firestoreDb, 'servers', serverId, 'voice_participants', targetUserId);
  try {
    await deleteDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, ref.path);
  }
}

export async function setVoiceServerMuteInFirestore(
  serverId: string,
  targetUserId: string,
  serverMuted: boolean,
  actorUserId: string,
): Promise<void> {
  const ref = doc(firestoreDb, 'servers', serverId, 'voice_participants', targetUserId);
  try {
    await updateDoc(ref, {
      serverMuted: Boolean(serverMuted),
      muted: Boolean(serverMuted),
      speaking: false,
      mutedBy: serverMuted ? actorUserId : null,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, ref.path);
  }
}

export async function kickServerMemberInFirestore(
  serverId: string,
  targetUserId: string,
): Promise<void> {
  const memberRef = doc(firestoreDb, 'servers', serverId, 'members', targetUserId);
  const voiceRef = doc(firestoreDb, 'servers', serverId, 'voice_participants', targetUserId);
  try {
    await deleteDoc(voiceRef).catch(() => {});
    await deleteDoc(memberRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, memberRef.path);
  }
}

export async function banServerMemberInFirestore(
  serverId: string,
  target: UserProfile,
  actor: UserProfile,
  reason = '',
): Promise<void> {
  const banRef = doc(firestoreDb, 'servers', serverId, 'bans', target.id);
  const memberRef = doc(firestoreDb, 'servers', serverId, 'members', target.id);
  const voiceRef = doc(firestoreDb, 'servers', serverId, 'voice_participants', target.id);
  const cleanReason = clampTextField(reason, 200, '');
  const cleanActorName = clampTextField(actor.displayName || actor.username, 40, 'Yönetici');

  try {
    await deleteDoc(voiceRef).catch(() => {});
    const batch = writeBatch(firestoreDb);
    batch.set(banRef, {
      uid: target.id,
      username: clampTextField(target.username, 32, 'kullanici'),
      displayName: clampTextField(target.displayName, 40, 'Kullanıcı'),
      avatarUrl:
        typeof target.avatarUrl === 'string' && target.avatarUrl.length <= 150_000
          ? target.avatarUrl
          : null,
      reason: cleanReason,
      bannedBy: actor.id,
      bannedByName: cleanActorName,
      createdAt: serverTimestamp(),
    });
    batch.delete(memberRef);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, banRef.path);
  }
}

export async function unbanServerMemberInFirestore(
  serverId: string,
  targetUserId: string,
): Promise<void> {
  const banRef = doc(firestoreDb, 'servers', serverId, 'bans', targetUserId);
  try {
    await deleteDoc(banRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, banRef.path);
  }
}

export function subscribeServerBans(
  serverId: string,
  onBans: (bans: ServerBan[]) => void,
): Unsubscribe {
  const path = `servers/${serverId}/bans`;
  const q = query(collection(firestoreDb, 'servers', serverId, 'bans'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list: ServerBan[] = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          uid: String(data.uid || d.id),
          username: String(data.username || 'kullanici'),
          displayName: String(data.displayName || 'Kullanıcı'),
          avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : null,
          reason: typeof data.reason === 'string' ? data.reason : '',
          bannedBy: String(data.bannedBy || ''),
          bannedByName: String(data.bannedByName || 'Yetkili'),
          createdAt: toMillis(data.createdAt),
        };
      });
      list.sort((a, b) => b.createdAt - a.createdAt);
      onBans(list);
    },
    () => {
      onBans([]);
    },
  );
}

export async function purgeDemoMembersFromCommunityInFirestore(
  serverId: string,
  members: UserProfile[],
  currentUserId: string,
  channelIds: string[] = ['ch_genel', 'ch_duyurular', 'ch_medya_akisi', 'ch_dosya_merkezi'],
): Promise<{ removedMembers: number; removedMessages: number }> {
  const demoMembers = members.filter(
    (m) => m.id !== currentUserId && isSeededOrDemoMemberRecord(m),
  );
  const demoIds = new Set(demoMembers.map((m) => m.id));
  let removedMembers = 0;
  let removedMessages = 0;

  const voiceSnap = await getDocs(
    query(collection(firestoreDb, 'servers', serverId, 'voice_participants'), limit(100)),
  ).catch(() => null);
  if (voiceSnap) {
    for (const vDoc of voiceSnap.docs) {
      const vd = vDoc.data() as Record<string, unknown>;
      if (
        vDoc.id !== currentUserId &&
        (demoIds.has(vDoc.id) ||
          isSeededOrDemoMemberRecord({
            id: vDoc.id,
            username: typeof vd.username === 'string' ? vd.username : '',
            displayName: typeof vd.displayName === 'string' ? vd.displayName : '',
          }))
      ) {
        demoIds.add(vDoc.id);
        await deleteDoc(vDoc.ref).catch(() => {});
      }
    }
  }

  for (const m of demoMembers) {
    await deleteDoc(doc(firestoreDb, 'servers', serverId, 'members', m.id))
      .then(() => {
        removedMembers += 1;
      })
      .catch(() => {});
  }

  for (const chId of channelIds) {
    const msgSnap = await getDocs(
      query(collection(firestoreDb, 'servers', serverId, 'channels', chId, 'messages'), limit(120)),
    ).catch(() => null);
    if (!msgSnap) continue;
    const refsToDelete = msgSnap.docs.filter((msgDoc) => {
      const d = msgDoc.data() as Record<string, unknown>;
      const uid = String(d.userId || '');
      const author = (d.author || {}) as Record<string, unknown>;
      return (
        uid !== currentUserId &&
        (demoIds.has(uid) ||
          isSeededOrDemoMemberRecord({
            id: uid,
            username: typeof author.username === 'string' ? author.username : '',
            displayName: typeof author.displayName === 'string' ? author.displayName : '',
          }))
      );
    });
    for (let i = 0; i < refsToDelete.length; i += 400) {
      const batch = writeBatch(firestoreDb);
      const slice = refsToDelete.slice(i, i + 400);
      for (const r of slice) batch.delete(r.ref);
      await batch
        .commit()
        .then(() => {
          removedMessages += slice.length;
        })
        .catch(() => {});
    }
  }

  return { removedMembers, removedMessages };
}

export async function sendVoiceReactionInFirestore(
  serverId: string,
  channelId: string,
  userId: string,
  emoji: string,
): Promise<void> {
  const reactionId = `vr_${crypto.randomUUID()}`;
  const ref = doc(firestoreDb, 'servers', serverId, 'voice_reactions', reactionId);
  try {
    await setDoc(ref, {
      id: reactionId,
      channelId,
      userId,
      emoji: clampTextField(emoji, 16, '🔥'),
      createdAt: serverTimestamp(),
    });
    window.setTimeout(() => {
      deleteDoc(ref).catch(() => {});
    }, 4500);
  } catch {
    // Ignore ephemeral reaction error
  }
}

export function subscribeVoiceReactions(
  serverId: string,
  channelId: string,
  onReaction: (reaction: { id: string; userId: string; emoji: string; createdAt: number }) => void,
): Unsubscribe {
  const seen = new Set<string>();
  const path = `servers/${serverId}/voice_reactions`;
  const q = query(
    collection(firestoreDb, 'servers', serverId, 'voice_reactions'),
    where('channelId', '==', channelId),
    limit(20),
  );
  return onSnapshot(
    q,
    (snap) => {
      const now = Date.now();
      for (const change of snap.docChanges()) {
        if (change.type !== 'added' || seen.has(change.doc.id)) continue;
        seen.add(change.doc.id);
        const d = change.doc.data() as Record<string, unknown>;
        const createdAt = toMillis(d.createdAt);
        if (now - createdAt > 8000) continue;
        onReaction({
          id: change.doc.id,
          userId: String(d.userId || ''),
          emoji: String(d.emoji || '🔥'),
          createdAt,
        });
      }
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

function sanitizeVoiceSignalPayload(signal: WebRtcSignalPayload): WebRtcSignalPayload | null {
  const clean: WebRtcSignalPayload = {};
  if (signal.sdp && typeof signal.sdp.type === 'string' && typeof signal.sdp.sdp === 'string') {
    clean.sdp = {
      type: signal.sdp.type,
      sdp: signal.sdp.sdp,
    };
  }
  if (signal.candidate && typeof signal.candidate.candidate === 'string') {
    const c: RTCIceCandidateInit = {
      candidate: signal.candidate.candidate,
    };
    if (typeof signal.candidate.sdpMid === 'string' || signal.candidate.sdpMid === null) {
      c.sdpMid = signal.candidate.sdpMid;
    }
    if (
      typeof signal.candidate.sdpMLineIndex === 'number' ||
      signal.candidate.sdpMLineIndex === null
    ) {
      c.sdpMLineIndex = signal.candidate.sdpMLineIndex;
    }
    if (
      typeof signal.candidate.usernameFragment === 'string' ||
      signal.candidate.usernameFragment === null
    ) {
      c.usernameFragment = signal.candidate.usernameFragment;
    }
    clean.candidate = c;
  }
  if (!clean.sdp && !clean.candidate) return null;
  return clean;
}

export async function sendVoiceSignalInFirestore(
  fromUserId: string,
  toUserId: string,
  channelId: string,
  signal: WebRtcSignalPayload,
): Promise<void> {
  if (!fromUserId || !toUserId || fromUserId === toUserId || !channelId) return;
  const cleanSignal = sanitizeVoiceSignalPayload(signal);
  if (!cleanSignal) return;
  const signalId = `sig_${crypto.randomUUID()}`;
  const ref = doc(firestoreDb, 'voice_signals', signalId);
  try {
    await setDoc(ref, {
      id: signalId,
      fromUserId,
      toUserId,
      channelId,
      signal: cleanSignal,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    if (!isFirestoreOfflineError(err)) {
      console.warn('Ses sinyali gönderilemedi:', err);
    }
  }
}

export function subscribeMyVoiceSignals(
  myUid: string,
  onSignal: (payload: {
    fromUserId: string;
    channelId: string;
    signal: WebRtcSignalPayload;
  }) => void,
): Unsubscribe {
  const path = 'voice_signals';
  const q = query(
    collection(firestoreDb, path),
    where('toUserId', '==', myUid),
    limit(50),
  );
  const seen = new Set<string>();
  return onSnapshot(
    q,
    (snap) => {
      const sdpBatch: Array<{
        fromUserId: string;
        channelId: string;
        signal: WebRtcSignalPayload;
      }> = [];
      const iceBatch: Array<{
        fromUserId: string;
        channelId: string;
        signal: WebRtcSignalPayload;
      }> = [];

      for (const change of snap.docChanges()) {
        if (change.type === 'removed') {
          seen.delete(change.doc.id);
          continue;
        }
        if (change.type !== 'added' || seen.has(change.doc.id)) continue;
        seen.add(change.doc.id);
        if (seen.size > 400) {
          const oldest = seen.values().next().value;
          if (oldest) seen.delete(oldest);
        }
        const d = change.doc.data() as Record<string, unknown>;
        const signal = (d.signal || {}) as WebRtcSignalPayload;
        const payload = {
          fromUserId: String(d.fromUserId || ''),
          channelId: String(d.channelId || ''),
          signal,
        };
        if (signal.sdp) {
          sdpBatch.push(payload);
        } else {
          iceBatch.push(payload);
        }
        deleteDoc(change.doc.ref).catch(() => {});
      }

      for (const payload of sdpBatch) onSignal(payload);
      for (const payload of iceBatch) onSignal(payload);
    },
    (error) => {
      if (isFirestoreOfflineError(error)) return;
      console.warn('Ses sinyali dinleyicisi hatası:', error);
    },
  );
}

// --- OPEN ACCESS & OPTIONAL ADMIN INVITES ---
export async function checkUserAccessAllowed(fbUser: FirebaseUser): Promise<boolean> {
  return Boolean(fbUser);
}

export async function redeemAccessInviteCode(
  fbUser: FirebaseUser,
  rawCode: string,
): Promise<void> {
  if (!fbUser.email) {
    throw new Error('Oturum e-posta bilgisi bulunamadı.');
  }
  const code = normalizeAccessInviteCode(rawCode);
  if (code.length < 6 || code.length > 32) {
    throw new Error('Geçerli bir davet kodu girin (en az 6 karakter).');
  }

  const invPath = `access_invites/${code}`;
  const invRef = doc(firestoreDb, 'access_invites', code);
  const invSnap = await getDoc(invRef).catch((err) =>
    handleFirestoreError(err, OperationType.GET, invPath),
  );

  if (!invSnap.exists()) {
    throw new Error('Bu davet kodu geçersiz veya bulunamadı.');
  }
  const data = invSnap.data() as Record<string, unknown>;
  if (data.status === 'used') {
    throw new Error('Bu davet kodu daha önce kullanılmış.');
  }
  if (data.status === 'revoked') {
    throw new Error('Bu davet kodu yönetici tarafından iptal edilmiş.');
  }

  const emailKey = normalizeAccessEmail(fbUser.email);
  const label = typeof data.label === 'string' ? data.label.trim() : '';
  const note = clampTextField(label ? `Davet: ${label}` : `Davet Kodu: ${code}`, 80, '');

  const batch = writeBatch(firestoreDb);
  batch.set(doc(firestoreDb, 'allowed_emails', emailKey), {
    email: emailKey,
    uid: fbUser.uid,
    note,
    addedBy: 'invite_code',
    inviteCode: code,
    createdAt: serverTimestamp(),
  });
  batch.update(invRef, {
    status: 'used',
    usedByUid: fbUser.uid,
    usedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `allowed_emails/${emailKey}`);
  }
}

export function subscribeAllowedFriends(
  onItems: (items: AllowedFriendEntry[]) => void,
): Unsubscribe {
  const path = 'allowed_emails';
  const q = query(collection(firestoreDb, path), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list: AllowedFriendEntry[] = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          email: String(data.email || d.id),
          uid: typeof data.uid === 'string' ? data.uid : null,
          note: typeof data.note === 'string' ? data.note : '',
          addedBy: data.addedBy === 'invite_code' ? 'invite_code' : 'admin',
          inviteCode: typeof data.inviteCode === 'string' ? data.inviteCode : null,
          createdAt: toMillis(data.createdAt),
        };
      });
      list.sort((a, b) => b.createdAt - a.createdAt);
      onItems(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export function subscribeAccessInvites(
  onItems: (items: AccessInviteEntry[]) => void,
): Unsubscribe {
  const path = 'access_invites';
  const q = query(collection(firestoreDb, path), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list: AccessInviteEntry[] = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const rawStatus = data.status;
        const status: AccessInviteEntry['status'] =
          rawStatus === 'used' || rawStatus === 'revoked' ? rawStatus : 'active';
        return {
          code: String(data.code || d.id),
          label: typeof data.label === 'string' ? data.label : '',
          status,
          createdBy: String(data.createdBy || ''),
          usedByUid: typeof data.usedByUid === 'string' ? data.usedByUid : null,
          createdAt: toMillis(data.createdAt),
          usedAt: data.usedAt ? toMillis(data.usedAt) : null,
        };
      });
      list.sort((a, b) => b.createdAt - a.createdAt);
      onItems(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export async function addAllowedFriendEmail(rawEmail: string, note = ''): Promise<void> {
  const emailKey = normalizeAccessEmail(rawEmail);
  if (!isValidEmailAddress(emailKey)) {
    throw new Error('Geçerli bir e-posta adresi girin.');
  }
  if (emailKey === OWNER_ADMIN_EMAIL) {
    throw new Error('Yönetici hesabı zaten her zaman yetkilidir.');
  }
  const cleanNote = clampTextField(note, 80, '');
  const path = `allowed_emails/${emailKey}`;
  try {
    await setDoc(doc(firestoreDb, 'allowed_emails', emailKey), {
      email: emailKey,
      uid: null,
      note: cleanNote,
      addedBy: 'admin',
      inviteCode: null,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeAllowedFriendEmail(rawEmail: string): Promise<void> {
  const emailKey = normalizeAccessEmail(rawEmail);
  if (!emailKey || emailKey === OWNER_ADMIN_EMAIL) return;
  const path = `allowed_emails/${emailKey}`;
  try {
    await deleteDoc(doc(firestoreDb, 'allowed_emails', emailKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createAccessInviteCode(
  adminUid: string,
  label = '',
): Promise<AccessInviteEntry> {
  const code = generateAccessInviteCode('KORA');
  const cleanLabel = clampTextField(label, 60, '');
  const path = `access_invites/${code}`;
  try {
    await setDoc(doc(firestoreDb, 'access_invites', code), {
      code,
      label: cleanLabel,
      status: 'active',
      createdBy: adminUid,
      usedByUid: null,
      createdAt: serverTimestamp(),
      usedAt: null,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  return {
    code,
    label: cleanLabel,
    status: 'active',
    createdBy: adminUid,
    usedByUid: null,
    createdAt: Date.now(),
    usedAt: null,
  };
}

export async function revokeAccessInviteCode(rawCode: string): Promise<void> {
  const code = normalizeAccessInviteCode(rawCode);
  if (!code) return;
  const path = `access_invites/${code}`;
  try {
    await updateDoc(doc(firestoreDb, 'access_invites', code), {
      status: 'revoked',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAccessInviteCode(rawCode: string): Promise<void> {
  const code = normalizeAccessInviteCode(rawCode);
  if (!code) return;
  const path = `access_invites/${code}`;
  try {
    await deleteDoc(doc(firestoreDb, 'access_invites', code));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function mapFeaturedServerDoc(data: Record<string, unknown>, docId: string): FeaturedServerEntry {
  const rawChannels = Array.isArray(data.channelsSummary) ? data.channelsSummary : [];
  const channelsSummary: FeaturedChannelSummary[] = rawChannels
    .slice(0, 20)
    .map((item, idx) => {
      const ch = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const chType = normalizeChannelType(ch.type);
      return {
        id: String(ch.id || `ch_${idx}`),
        name: String(ch.name || 'kanal'),
        type: chType,
        topic: typeof ch.topic === 'string' ? ch.topic : '',
        voiceLimit: chType === 'voice' ? sanitizeVoiceLimit(ch.voiceLimit) : null,
        readOnly: Boolean(ch.readOnly),
      };
    });

  const rawRoles = Array.isArray(data.rolesSummary) ? data.rolesSummary : [];
  const rolesSummary: FeaturedRoleSummary[] = rawRoles.slice(0, 15).map((item, idx) => {
    const r = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      id: String(r.id || `rol_${idx}`),
      name: String(r.name || 'Rol'),
      color: sanitizeHexColor(r.color, '#E8A33D'),
    };
  });

  return {
    serverId: String(data.serverId || docId),
    name: String(data.name || 'Sunucu'),
    description: typeof data.description === 'string' ? data.description : '',
    iconText: String(data.iconText || 'KS'),
    iconColor: sanitizeHexColor(data.iconColor, '#5B6BFF'),
    avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : null,
    bannerUrl: typeof data.bannerUrl === 'string' ? data.bannerUrl : null,
    bannerColor: sanitizeHexColor(data.bannerColor, DEFAULT_SERVER_BANNER_COLOR),
    inviteCode: String(data.inviteCode || ''),
    ownerId: String(data.ownerId || ''),
    memberCount:
      typeof data.memberCount === 'number' && Number.isFinite(data.memberCount)
        ? Math.max(1, Math.floor(data.memberCount))
        : 1,
    channelsSummary,
    rolesSummary,
    featured: data.featured === undefined ? true : Boolean(data.featured),
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  };
}

export function subscribeFeaturedServers(
  onList: (entries: FeaturedServerEntry[]) => void,
): Unsubscribe {
  const q = query(
    collection(firestoreDb, 'featured_servers'),
    where('featured', '==', true),
    limit(50),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapFeaturedServerDoc(d.data() as Record<string, unknown>, d.id))
        .filter((e) => e.featured !== false);
      list.sort((a, b) => b.memberCount - a.memberCount || b.updatedAt - a.updatedAt);
      onList(list);
    },
    () => {
      onList([]);
    },
  );
}

export async function ensureCommunityFeaturedEntryInFirestore(): Promise<void> {
  try {
    const featRef = doc(firestoreDb, 'featured_servers', DEFAULT_SERVER_ID);
    const featSnap = await getDoc(featRef).catch(() => null);
    if (featSnap?.exists()) return;

    const srvSnap = await getDoc(doc(firestoreDb, 'servers', DEFAULT_SERVER_ID)).catch(() => null);
    if (!srvSnap?.exists()) return;
    const sd = srvSnap.data() as Record<string, unknown>;
    if (sd.featured === false) return;

    const preset = pickDefaultBannerForServer(DEFAULT_SERVER_ID);
    const chSnap = await getDocs(
      query(collection(firestoreDb, 'servers', DEFAULT_SERVER_ID, 'channels'), orderBy('position', 'asc'), limit(20)),
    ).catch(() => null);

    const channelsSummary: FeaturedChannelSummary[] = (chSnap?.docs ?? []).map((c) => {
      const cd = c.data() as Record<string, unknown>;
      const chType = normalizeChannelType(cd.type);
      return {
        id: String(cd.id || c.id),
        name: String(cd.name || 'kanal'),
        type: chType,
        topic: typeof cd.topic === 'string' ? cd.topic : '',
        voiceLimit: chType === 'voice' ? sanitizeVoiceLimit(cd.voiceLimit) : null,
        readOnly: Boolean(cd.readOnly),
      };
    });

    await setDoc(featRef, {
      serverId: DEFAULT_SERVER_ID,
      name: String(sd.name || 'Kora Topluluk'),
      description:
        typeof sd.description === 'string' && sd.description.trim()
          ? sd.description
          : 'Kora Sohbet ana topluluk alanı — metin, medya, duyuru ve canlı sesli odalar.',
      iconText: String(sd.iconText || 'KT'),
      iconColor: sanitizeHexColor(sd.iconColor, '#5B6BFF'),
      avatarUrl: typeof sd.avatarUrl === 'string' ? sd.avatarUrl : DEFAULT_SERVER_EMBLEM,
      bannerUrl: typeof sd.bannerUrl === 'string' ? sd.bannerUrl : preset.url,
      bannerColor: sanitizeHexColor(sd.bannerColor, preset.accentColor),
      inviteCode: String(sd.inviteCode || 'KORA2026'),
      ownerId: String(sd.ownerId || 'system'),
      memberCount: 1,
      channelsSummary,
      rolesSummary: [
        { id: 'rol_kurucu', name: 'Kurucu', color: '#E8A33D' },
        { id: 'rol_admin', name: 'Admin', color: '#38BDF8' },
        { id: 'rol_yonetici', name: 'Yönetici', color: '#2EC486' },
      ],
      featured: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  } catch {
    // Ignore non-critical seed error
  }
}

export function subscribeShowcasePackage(
  uid: string,
  onChange: (entitlement: ShowcasePackageEntitlement | null) => void,
): Unsubscribe {
  const storageKey = buildShowcasePackageStorageKey(uid);
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw) as ShowcasePackageEntitlement;
      if (parsed && parsed.userId === uid) {
        onChange(parsed);
      }
    }
  } catch {
    // Ignore local cache read error
  }

  return onSnapshot(
    doc(firestoreDb, 'showcase_packages', uid),
    (snap) => {
      if (!snap.exists()) {
        onChange(null);
        return;
      }
      const d = snap.data() as Record<string, unknown>;
      const ent: ShowcasePackageEntitlement = {
        userId: String(d.userId || uid),
        packageId: String(d.packageId || KORA_SHOWCASE_PACKAGE_ID),
        active: Boolean(d.active),
        unlockedAt: toMillis(d.unlockedAt),
        updatedAt: toMillis(d.updatedAt),
      };
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(ent));
      } catch {
        // Ignore storage write error
      }
      onChange(ent);
    },
    () => {
      // Keep local cache value on transient read error
    },
  );
}

export async function activateShowcasePackageInFirestore(
  uid: string,
): Promise<ShowcasePackageEntitlement> {
  const ref = doc(firestoreDb, 'showcase_packages', uid);
  const now = Date.now();
  const nextEntitlement: ShowcasePackageEntitlement = {
    userId: uid,
    packageId: KORA_SHOWCASE_PACKAGE_ID,
    active: true,
    unlockedAt: now,
    updatedAt: now,
  };

  try {
    window.localStorage.setItem(
      buildShowcasePackageStorageKey(uid),
      JSON.stringify(nextEntitlement),
    );
  } catch {
    // Ignore storage error
  }

  try {
    const existing = await getDoc(ref).catch(() => null);
    if (existing?.exists()) {
      await updateDoc(ref, {
        packageId: KORA_SHOWCASE_PACKAGE_ID,
        active: true,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId: uid,
        packageId: KORA_SHOWCASE_PACKAGE_ID,
        active: true,
        unlockedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, ref.path);
  }

  return nextEntitlement;
}



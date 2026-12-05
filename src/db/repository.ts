import crypto from 'node:crypto';
import { and, asc, desc, eq, ilike, inArray, isNotNull, or } from 'drizzle-orm';
import { db } from './index.ts';
import {
  complaintEvents,
  complaints,
  duplicateDismissals,
  sessions,
  settings,
  uploadedImages,
  users,
} from './schema.ts';
import { hashPassword, hashSessionToken } from './seed.ts';

export interface AuthUserDto {
  id: string;
  name: string;
  email: string;
  phone: string;
  ward: string;
  role: 'citizen' | 'admin';
  preferred_lang: 'en' | 'ta';
}

export interface ComplaintDto {
  id: string;
  user_id: string | null;
  reporter_name: string;
  reporter_contact: string;
  category: string;
  title: string;
  description: string;
  image_url: string;
  latitude: number | null;
  longitude: number | null;
  address: string;
  ward: string;
  status: string;
  priority: string;
  ai_recommended_priority: string | null;
  ai_summary: string | null;
  ai_department: string | null;
  ai_reasoning: string | null;
  ai_confidence: number | null;
  ai_reviewed_by_admin: number;
  duplicate_of_id: string | null;
  duplicate_score: number | null;
  is_demo: number;
  created_at: string;
  updated_at: string;
}

export interface ComplaintEventDto {
  id: string;
  complaint_id: string;
  status: string;
  note: string;
  actor_name: string;
  actor_role: string;
  created_at: string;
}

function toUserDto(row: typeof users.$inferSelect): AuthUserDto {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    ward: row.ward,
    role: row.role === 'admin' ? 'admin' : 'citizen',
    preferred_lang: row.preferredLang === 'ta' ? 'ta' : 'en',
  };
}

export function toComplaintDto(row: typeof complaints.$inferSelect): ComplaintDto {
  return {
    id: row.id,
    user_id: row.userId,
    reporter_name: row.reporterName,
    reporter_contact: row.reporterContact,
    category: row.category,
    title: row.title,
    description: row.description,
    image_url: row.imageUrl,
    latitude: row.latitude,
    longitude: row.longitude,
    address: row.address,
    ward: row.ward,
    status: row.status,
    priority: row.priority,
    ai_recommended_priority: row.aiRecommendedPriority,
    ai_summary: row.aiSummary,
    ai_department: row.aiDepartment,
    ai_reasoning: row.aiReasoning,
    ai_confidence: row.aiConfidence,
    ai_reviewed_by_admin: row.aiReviewedByAdmin,
    duplicate_of_id: row.duplicateOfId,
    duplicate_score: row.duplicateScore,
    is_demo: row.isDemo,
    created_at: row.createdAt,
    updated_at: row.updatedAt,
  };
}

export function toEventDto(row: typeof complaintEvents.$inferSelect): ComplaintEventDto {
  return {
    id: row.id,
    complaint_id: row.complaintId,
    status: row.status,
    note: row.note,
    actor_name: row.actorName,
    actor_role: row.actorRole,
    created_at: row.createdAt,
  };
}

export function sanitizePublicComplaint(dto: ComplaintDto) {
  const { reporter_contact: _contact, user_id: _userId, ...safe } = dto;
  return safe;
}

function wrapDbError(label: string, error: unknown): never {
  console.error(`${label}:`, error);
  throw new Error('Database operation failed. Please try again shortly.', { cause: error });
}

export async function findUserBySessionToken(rawToken: string): Promise<AuthUserDto | null> {
  try {
    const tokenHash = hashSessionToken(rawToken);
    const rows = await db
      .select({ user: users, expiresAt: sessions.expiresAt })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(eq(sessions.tokenHash, tokenHash))
      .limit(1);

    const match = rows[0];
    if (!match || Date.parse(match.expiresAt) <= Date.now()) {
      return null;
    }
    return toUserDto(match.user);
  } catch (error) {
    wrapDbError('findUserBySessionToken failed', error);
  }
}

export async function createSessionForUser(userId: string): Promise<string> {
  try {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashSessionToken(rawToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    await db.insert(sessions).values({
      tokenHash,
      userId,
      expiresAt: expiresAt.toISOString(),
      createdAt: now.toISOString(),
    });
    return rawToken;
  } catch (error) {
    wrapDbError('createSessionForUser failed', error);
  }
}

export async function deleteSessionByToken(rawToken: string): Promise<void> {
  try {
    await db.delete(sessions).where(eq(sessions.tokenHash, hashSessionToken(rawToken)));
  } catch (error) {
    wrapDbError('deleteSessionByToken failed', error);
  }
}

export async function upsertFirebaseUser(params: {
  uid: string;
  email: string;
  name: string;
  initialAdminEmail?: string;
}): Promise<AuthUserDto> {
  try {
    const normalizedEmail = params.email.trim().toLowerCase();
    const cleanName = params.name.trim() || normalizedEmail.split('@')[0] || 'Citizen User';
    const isInitialAdmin =
      Boolean(params.initialAdminEmail) &&
      normalizedEmail === params.initialAdminEmail!.trim().toLowerCase();

    const existingByUid = await db.select().from(users).where(eq(users.uid, params.uid)).limit(1);
    if (existingByUid[0]) {
      const nextRole = existingByUid[0].role === 'admin' || isInitialAdmin ? 'admin' : 'citizen';
      const updated = await db
        .update(users)
        .set({
          email: normalizedEmail,
          name: existingByUid[0].name || cleanName,
          role: nextRole,
        })
        .where(eq(users.uid, params.uid))
        .returning();
      return toUserDto(updated[0]);
    }

    const existingByEmail = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
    if (existingByEmail[0]) {
      const nextRole = existingByEmail[0].role === 'admin' || isInitialAdmin ? 'admin' : 'citizen';
      const updated = await db
        .update(users)
        .set({
          uid: params.uid,
          role: nextRole,
        })
        .where(eq(users.id, existingByEmail[0].id))
        .returning();
      return toUserDto(updated[0]);
    }

    const inserted = await db
      .insert(users)
      .values({
        id: `fb-${params.uid}`,
        uid: params.uid,
        name: cleanName,
        email: normalizedEmail,
        phone: '',
        ward: 'Anna Nagar (Ward 102)',
        role: isInitialAdmin ? 'admin' : 'citizen',
        passwordHash: '',
        preferredLang: 'en',
        createdAt: new Date().toISOString(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email: normalizedEmail, name: cleanName },
      })
      .returning();

    return toUserDto(inserted[0]);
  } catch (error) {
    wrapDbError('upsertFirebaseUser failed', error);
  }
}

export async function findUserByEmailWithPassword(email: string) {
  try {
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, email.trim().toLowerCase()))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('findUserByEmailWithPassword failed', error);
  }
}

export async function createCitizenAccount(input: {
  name: string;
  email: string;
  password: string;
  phone: string;
  ward: string;
  preferredLang: 'en' | 'ta';
}): Promise<AuthUserDto> {
  try {
    const userId = `citizen-${crypto.randomUUID()}`;
    const inserted = await db
      .insert(users)
      .values({
        id: userId,
        uid: null,
        name: input.name,
        email: input.email.trim().toLowerCase(),
        phone: input.phone,
        ward: input.ward,
        role: 'citizen',
        passwordHash: hashPassword(input.password),
        preferredLang: input.preferredLang,
        createdAt: new Date().toISOString(),
      })
      .returning();
    return toUserDto(inserted[0]);
  } catch (error) {
    wrapDbError('createCitizenAccount failed', error);
  }
}

export async function findDemoCitizen(): Promise<AuthUserDto | null> {
  try {
    const rows = await db.select().from(users).where(eq(users.id, 'citizen-demo-priya')).limit(1);
    return rows[0] ? toUserDto(rows[0]) : null;
  } catch (error) {
    wrapDbError('findDemoCitizen failed', error);
  }
}

export async function findFirstPasswordAdmin(): Promise<typeof users.$inferSelect | null> {
  try {
    const rows = await db.select().from(users).where(eq(users.role, 'admin'));
    // Note: if an admin exists with a passwordHash (or any admin), report it
    return rows.find((u) => Boolean(u.passwordHash)) ?? rows[0] ?? null;
  } catch (error) {
    wrapDbError('findFirstPasswordAdmin failed', error);
  }
}

export async function createClaimedAdmin(input: {
  name: string;
  email: string;
  password: string;
}): Promise<AuthUserDto> {
  try {
    const adminId = `admin-${crypto.randomUUID()}`;
    const inserted = await db
      .insert(users)
      .values({
        id: adminId,
        uid: null,
        name: input.name,
        email: input.email.trim().toLowerCase(),
        phone: '',
        ward: 'Municipal HQ',
        role: 'admin',
        passwordHash: hashPassword(input.password),
        preferredLang: 'en',
        createdAt: new Date().toISOString(),
      })
      .returning();
    return toUserDto(inserted[0]);
  } catch (error) {
    wrapDbError('createClaimedAdmin failed', error);
  }
}

export async function findOrCreateEnvPasscodeAdmin(): Promise<AuthUserDto> {
  try {
    const existing = await db.select().from(users).where(eq(users.role, 'admin')).limit(1);
    if (existing[0]) {
      return toUserDto(existing[0]);
    }
    const inserted = await db
      .insert(users)
      .values({
        id: 'admin-env-primary',
        uid: null,
        name: 'Municipal Commissioner',
        email: 'commissioner@civicsense.gov',
        phone: '',
        ward: 'Municipal HQ',
        role: 'admin',
        passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
        preferredLang: 'en',
        createdAt: new Date().toISOString(),
      })
      .onConflictDoNothing({ target: users.id })
      .returning();

    if (inserted[0]) return toUserDto(inserted[0]);
    const fallback = await db.select().from(users).where(eq(users.id, 'admin-env-primary')).limit(1);
    return toUserDto(fallback[0]);
  } catch (error) {
    wrapDbError('findOrCreateEnvPasscodeAdmin failed', error);
  }
}

export async function findAdminByEmail(email: string) {
  try {
    const rows = await db
      .select()
      .from(users)
      .where(and(eq(users.email, email.trim().toLowerCase()), eq(users.role, 'admin')))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('findAdminByEmail failed', error);
  }
}

export async function updateUserProfile(
  userId: string,
  updates: { name: string; phone: string; ward: string; preferredLang: 'en' | 'ta' }
): Promise<AuthUserDto> {
  try {
    const updated = await db
      .update(users)
      .set({
        name: updates.name,
        phone: updates.phone,
        ward: updates.ward,
        preferredLang: updates.preferredLang,
      })
      .where(eq(users.id, userId))
      .returning();
    return toUserDto(updated[0]);
  } catch (error) {
    wrapDbError('updateUserProfile failed', error);
  }
}

export async function getSetting(key: string, fallback: string): Promise<string> {
  try {
    const rows = await db.select().from(settings).where(eq(settings.key, key)).limit(1);
    return rows[0]?.value ?? fallback;
  } catch (error) {
    wrapDbError('getSetting failed', error);
  }
}

export async function getAllSettings(): Promise<Record<string, string>> {
  try {
    const rows = await db.select().from(settings);
    const map: Record<string, string> = {};
    for (const r of rows) {
      map[r.key] = r.value;
    }
    return map;
  } catch (error) {
    wrapDbError('getAllSettings failed', error);
  }
}

export async function upsertSettings(updates: Array<{ key: string; value: string }>): Promise<Record<string, string>> {
  try {
    for (const item of updates) {
      await db
        .insert(settings)
        .values(item)
        .onConflictDoUpdate({
          target: settings.key,
          set: { value: item.value },
        });
    }
    return getAllSettings();
  } catch (error) {
    wrapDbError('upsertSettings failed', error);
  }
}

export async function saveUploadedImageRecord(input: {
  filename: string;
  mimeType: string;
  dataBase64: string;
  sizeBytes: number;
}): Promise<void> {
  try {
    await db
      .insert(uploadedImages)
      .values({
        filename: input.filename,
        mimeType: input.mimeType,
        dataBase64: input.dataBase64,
        sizeBytes: input.sizeBytes,
        createdAt: new Date().toISOString(),
      })
      .onConflictDoNothing({ target: uploadedImages.filename });
  } catch (error) {
    wrapDbError('saveUploadedImageRecord failed', error);
  }
}

export async function getUploadedImageRecord(filename: string) {
  try {
    const rows = await db
      .select()
      .from(uploadedImages)
      .where(eq(uploadedImages.filename, filename))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('getUploadedImageRecord failed', error);
  }
}

export async function getPublicComplaintsAndStats(showDemo: boolean) {
  try {
    const allMatching = showDemo
      ? await db.select().from(complaints).orderBy(desc(complaints.createdAt))
      : await db.select().from(complaints).where(eq(complaints.isDemo, 0)).orderBy(desc(complaints.createdAt));

    const stats = {
      total: allMatching.length,
      pending: allMatching.filter((r) => r.status === 'pending').length,
      inProgress: allMatching.filter((r) => r.status === 'in_progress').length,
      resolved: allMatching.filter((r) => r.status === 'resolved').length,
      liveCount: allMatching.filter((r) => r.isDemo === 0).length,
      demoCount: allMatching.filter((r) => r.isDemo === 1).length,
    };

    return {
      complaints: allMatching.slice(0, 40).map((r) => sanitizePublicComplaint(toComplaintDto(r))),
      stats,
    };
  } catch (error) {
    wrapDbError('getPublicComplaintsAndStats failed', error);
  }
}

export async function getComplaintWithEvents(trackingId: string) {
  try {
    const normalized = trackingId.trim().toUpperCase();
    const rows = await db.select().from(complaints).where(eq(complaints.id, normalized)).limit(1);
    const complaint = rows[0];
    if (!complaint) return null;

    const events = await db
      .select()
      .from(complaintEvents)
      .where(eq(complaintEvents.complaintId, complaint.id))
      .orderBy(asc(complaintEvents.createdAt));

    return {
      complaint: toComplaintDto(complaint),
      events: events.map(toEventDto),
    };
  } catch (error) {
    wrapDbError('getComplaintWithEvents failed', error);
  }
}

export async function getUserComplaintsWithEvents(userId: string) {
  try {
    const rows = await db
      .select()
      .from(complaints)
      .where(eq(complaints.userId, userId))
      .orderBy(desc(complaints.createdAt));

    const ids = rows.map((r) => r.id);
    const allEvents =
      ids.length > 0
        ? await db
            .select()
            .from(complaintEvents)
            .where(inArray(complaintEvents.complaintId, ids))
            .orderBy(asc(complaintEvents.createdAt))
        : [];

    const eventsById: Record<string, ComplaintEventDto[]> = {};
    for (const ev of allEvents) {
      if (!eventsById[ev.complaintId]) eventsById[ev.complaintId] = [];
      eventsById[ev.complaintId].push(toEventDto(ev));
    }

    const enriched = rows.map((r) => ({
      ...sanitizePublicComplaint(toComplaintDto(r)),
      events: eventsById[r.id] ?? [],
    }));

    return {
      complaints: enriched,
      stats: {
        total: rows.length,
        pending: rows.filter((r) => r.status === 'pending').length,
        inProgress: rows.filter((r) => r.status === 'in_progress').length,
        resolved: rows.filter((r) => r.status === 'resolved').length,
      },
    };
  } catch (error) {
    wrapDbError('getUserComplaintsWithEvents failed', error);
  }
}

export async function listOpenGeoComplaintsByCategory(category: string) {
  try {
    return await db
      .select({
        id: complaints.id,
        latitude: complaints.latitude,
        longitude: complaints.longitude,
      })
      .from(complaints)
      .where(
        and(
          eq(complaints.category, category),
          inArray(complaints.status, ['pending', 'in_progress']),
          isNotNull(complaints.latitude),
          isNotNull(complaints.longitude)
        )
      );
  } catch (error) {
    wrapDbError('listOpenGeoComplaintsByCategory failed', error);
  }
}

export async function generateNextTrackingId(): Promise<string> {
  try {
    const rows = await db.select({ id: complaints.id }).from(complaints);
    let maxNum = 1010;
    for (const r of rows) {
      const m = /^CS-2026-(\d+)$/.exec(r.id);
      if (m) {
        const n = Number.parseInt(m[1], 10);
        if (n > maxNum) maxNum = n;
      }
    }
    return `CS-2026-${maxNum + 1}`;
  } catch (error) {
    wrapDbError('generateNextTrackingId failed', error);
  }
}

export async function insertComplaintWithEvent(
  record: typeof complaints.$inferInsert,
  initialNote: string,
  actorName: string
) {
  try {
    const inserted = await db.insert(complaints).values(record).returning();
    const ev = await db
      .insert(complaintEvents)
      .values({
        id: crypto.randomUUID(),
        complaintId: record.id,
        status: 'pending',
        note: initialNote,
        actorName,
        actorRole: 'citizen',
        createdAt: record.createdAt,
      })
      .returning();

    return {
      complaint: toComplaintDto(inserted[0]),
      events: ev.map(toEventDto),
    };
  } catch (error) {
    wrapDbError('insertComplaintWithEvent failed', error);
  }
}

export async function listAllComplaints(includeDemo: boolean): Promise<ComplaintDto[]> {
  try {
    const rows = includeDemo
      ? await db.select().from(complaints).orderBy(desc(complaints.createdAt))
      : await db.select().from(complaints).where(eq(complaints.isDemo, 0)).orderBy(desc(complaints.createdAt));
    return rows.map(toComplaintDto);
  } catch (error) {
    wrapDbError('listAllComplaints failed', error);
  }
}

export async function listFilteredAdminComplaints(filters: {
  search?: string;
  status?: string;
  priority?: string;
  category?: string;
  source?: string;
}): Promise<ComplaintDto[]> {
  try {
    const conditions = [];
    if (filters.status && filters.status !== 'all') {
      conditions.push(eq(complaints.status, filters.status));
    }
    if (filters.priority && filters.priority !== 'all') {
      conditions.push(eq(complaints.priority, filters.priority));
    }
    if (filters.category && filters.category !== 'all') {
      conditions.push(eq(complaints.category, filters.category));
    }
    if (filters.source === 'live') {
      conditions.push(eq(complaints.isDemo, 0));
    } else if (filters.source === 'demo') {
      conditions.push(eq(complaints.isDemo, 1));
    }
    if (filters.search && filters.search.trim()) {
      const q = `%${filters.search.trim()}%`;
      conditions.push(
        or(
          ilike(complaints.id, q),
          ilike(complaints.title, q),
          ilike(complaints.description, q),
          ilike(complaints.address, q),
          ilike(complaints.ward, q),
          ilike(complaints.reporterName, q)
        )
      );
    }

    const rows =
      conditions.length > 0
        ? await db.select().from(complaints).where(and(...conditions)).orderBy(desc(complaints.createdAt))
        : await db.select().from(complaints).orderBy(desc(complaints.createdAt));

    const priorityRank: Record<string, number> = { critical: 1, high: 2, medium: 3, low: 4 };
    rows.sort((a, b) => {
      const ra = priorityRank[a.priority] ?? 9;
      const rb = priorityRank[b.priority] ?? 9;
      if (ra !== rb) return ra - rb;
      return b.createdAt.localeCompare(a.createdAt);
    });

    return rows.map(toComplaintDto);
  } catch (error) {
    wrapDbError('listFilteredAdminComplaints failed', error);
  }
}

export async function updateComplaintAndLogEvent(input: {
  id: string;
  nextStatus: string;
  nextPriority: string;
  nextReviewed: number;
  nextDept: string | null;
  note: string;
  actorName: string;
}) {
  try {
    const now = new Date().toISOString();
    const updated = await db
      .update(complaints)
      .set({
        status: input.nextStatus,
        priority: input.nextPriority,
        aiReviewedByAdmin: input.nextReviewed,
        aiDepartment: input.nextDept,
        updatedAt: now,
      })
      .where(eq(complaints.id, input.id))
      .returning();

    await db.insert(complaintEvents).values({
      id: crypto.randomUUID(),
      complaintId: input.id,
      status: input.nextStatus,
      note: input.note,
      actorName: input.actorName,
      actorRole: 'admin',
      createdAt: now,
    });

    const events = await db
      .select()
      .from(complaintEvents)
      .where(eq(complaintEvents.complaintId, input.id))
      .orderBy(asc(complaintEvents.createdAt));

    return {
      complaint: toComplaintDto(updated[0]),
      events: events.map(toEventDto),
    };
  } catch (error) {
    wrapDbError('updateComplaintAndLogEvent failed', error);
  }
}

export async function updateComplaintAiSuggestion(input: {
  id: string;
  recommendedPriority: string;
  summary: string;
  suggestedDepartment: string;
  reasoning: string;
  confidence: number;
}) {
  try {
    const now = new Date().toISOString();
    const updated = await db
      .update(complaints)
      .set({
        aiRecommendedPriority: input.recommendedPriority,
        aiSummary: input.summary,
        aiDepartment: input.suggestedDepartment,
        aiReasoning: input.reasoning,
        aiConfidence: input.confidence,
        aiReviewedByAdmin: 0,
        updatedAt: now,
      })
      .where(eq(complaints.id, input.id))
      .returning();
    return toComplaintDto(updated[0]);
  } catch (error) {
    wrapDbError('updateComplaintAiSuggestion failed', error);
  }
}

export async function listOpenGeoComplaintsAll(includeDemo: boolean): Promise<ComplaintDto[]> {
  try {
    const conditions = [
      inArray(complaints.status, ['pending', 'in_progress']),
      isNotNull(complaints.latitude),
      isNotNull(complaints.longitude),
    ];
    if (!includeDemo) {
      conditions.push(eq(complaints.isDemo, 0));
    }
    const rows = await db
      .select()
      .from(complaints)
      .where(and(...conditions))
      .orderBy(asc(complaints.createdAt));
    return rows.map(toComplaintDto);
  } catch (error) {
    wrapDbError('listOpenGeoComplaintsAll failed', error);
  }
}

export async function listDismissedDuplicateKeys(): Promise<Set<string>> {
  try {
    const rows = await db.select().from(duplicateDismissals);
    return new Set(rows.map((r) => r.pairKey));
  } catch (error) {
    wrapDbError('listDismissedDuplicateKeys failed', error);
  }
}

export async function dismissDuplicatePairRecord(pairKey: string, dismissedBy: string): Promise<void> {
  try {
    await db
      .insert(duplicateDismissals)
      .values({
        pairKey,
        dismissedBy,
        createdAt: new Date().toISOString(),
      })
      .onConflictDoUpdate({
        target: duplicateDismissals.pairKey,
        set: {
          dismissedBy,
          createdAt: new Date().toISOString(),
        },
      });
  } catch (error) {
    wrapDbError('dismissDuplicatePairRecord failed', error);
  }
}

export async function mergeDuplicateComplaintRecords(input: {
  primaryId: string;
  primaryStatus: string;
  duplicateId: string;
  actorName: string;
}): Promise<void> {
  try {
    const now = new Date().toISOString();
    await db.transaction(async (tx) => {
      await tx
        .update(complaints)
        .set({
          status: 'merged',
          duplicateOfId: input.primaryId,
          updatedAt: now,
        })
        .where(eq(complaints.id, input.duplicateId));

      await tx.insert(complaintEvents).values([
        {
          id: crypto.randomUUID(),
          complaintId: input.duplicateId,
          status: 'merged',
          note: `Verified as duplicate of ${input.primaryId}. Linked to primary field ticket.`,
          actorName: input.actorName,
          actorRole: 'admin',
          createdAt: now,
        },
        {
          id: crypto.randomUUID(),
          complaintId: input.primaryId,
          status: input.primaryStatus,
          note: `Merged duplicate report ${input.duplicateId} into this primary ticket.`,
          actorName: input.actorName,
          actorRole: 'admin',
          createdAt: now,
        },
      ]);
    });
  } catch (error) {
    wrapDbError('mergeDuplicateComplaintRecords failed', error);
  }
}

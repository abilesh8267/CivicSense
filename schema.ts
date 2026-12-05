import { relations } from 'drizzle-orm';
import {
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
} from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(),
    uid: text('uid').unique(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    phone: text('phone').notNull().default(''),
    ward: text('ward').notNull().default('Anna Nagar (Ward 102)'),
    role: text('role').notNull().default('citizen'),
    passwordHash: text('password_hash').notNull().default(''),
    preferredLang: text('preferred_lang').notNull().default('en'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_users_email').on(table.email),
    index('idx_users_uid').on(table.uid),
  ]
);

export const sessions = pgTable(
  'sessions',
  {
    tokenHash: text('token_hash').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: text('expires_at').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_sessions_user').on(table.userId)]
);

export const complaints = pgTable(
  'complaints',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    reporterName: text('reporter_name').notNull(),
    reporterContact: text('reporter_contact').notNull().default(''),
    category: text('category').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    imageUrl: text('image_url').notNull().default(''),
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    address: text('address').notNull(),
    ward: text('ward').notNull(),
    status: text('status').notNull(),
    priority: text('priority').notNull(),
    aiRecommendedPriority: text('ai_recommended_priority'),
    aiSummary: text('ai_summary'),
    aiDepartment: text('ai_department'),
    aiReasoning: text('ai_reasoning'),
    aiConfidence: doublePrecision('ai_confidence'),
    aiReviewedByAdmin: integer('ai_reviewed_by_admin').notNull().default(0),
    duplicateOfId: text('duplicate_of_id'),
    duplicateScore: doublePrecision('duplicate_score'),
    isDemo: integer('is_demo').notNull().default(0),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_complaints_status').on(table.status),
    index('idx_complaints_category').on(table.category),
    index('idx_complaints_priority').on(table.priority),
    index('idx_complaints_user').on(table.userId),
    index('idx_complaints_created').on(table.createdAt),
    index('idx_complaints_geo').on(table.latitude, table.longitude),
  ]
);

export const complaintEvents = pgTable(
  'complaint_events',
  {
    id: text('id').primaryKey(),
    complaintId: text('complaint_id')
      .notNull()
      .references(() => complaints.id, { onDelete: 'cascade' }),
    status: text('status').notNull(),
    note: text('note').notNull(),
    actorName: text('actor_name').notNull(),
    actorRole: text('actor_role').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_events_complaint').on(table.complaintId, table.createdAt)]
);

export const duplicateDismissals = pgTable('duplicate_dismissals', {
  pairKey: text('pair_key').primaryKey(),
  dismissedBy: text('dismissed_by').notNull(),
  createdAt: text('created_at').notNull(),
});

export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export const uploadedImages = pgTable('uploaded_images', {
  filename: text('filename').primaryKey(),
  mimeType: text('mime_type').notNull(),
  dataBase64: text('data_base64').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  createdAt: text('created_at').notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  complaints: many(complaints),
  sessions: many(sessions),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, {
    fields: [sessions.userId],
    references: [users.id],
  }),
}));

export const complaintsRelations = relations(complaints, ({ one, many }) => ({
  user: one(users, {
    fields: [complaints.userId],
    references: [users.id],
  }),
  events: many(complaintEvents),
}));

export const complaintEventsRelations = relations(complaintEvents, ({ one }) => ({
  complaint: one(complaints, {
    fields: [complaintEvents.complaintId],
    references: [complaints.id],
  }),
}));

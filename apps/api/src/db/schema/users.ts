import { sql } from 'drizzle-orm';
import {
  check,
  date,
  integer,
  pgEnum,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const userRole = pgEnum('user_role', ['USER', 'ADMIN']);
export const jobRoleCategory = pgEnum('job_role_category', [
  'DEV',
  'PM',
  'DESIGN',
  'DATA',
  'QA',
  'ETC',
]);

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: varchar('email', { length: 255 }).notNull(),
    nickname: varchar('nickname', { length: 50 }).notNull(),
    role: userRole('role').notNull().default('USER'),
    preferredCategory: jobRoleCategory('preferred_category')
      .notNull()
      .default('DEV'),
    githubUsername: varchar('github_username', { length: 100 }),
    aiConsentAt: timestamp('ai_consent_at', { withTimezone: true }),
    aiConsentVersion: varchar('ai_consent_version', { length: 20 }),
    dailyAiQuotaLimit: integer('daily_ai_quota_limit').notNull().default(30),
    dailyAiQuotaUsed: integer('daily_ai_quota_used').notNull().default(0),
    quotaResetDate: date('quota_reset_date')
      .notNull()
      .default(sql`(now() AT TIME ZONE 'Asia/Seoul')::date`),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('users_email_active_uk')
      .on(t.email)
      .where(sql`${t.deletedAt} IS NULL`),
    check('users_quota_limit_ck', sql`${t.dailyAiQuotaLimit} >= 0`),
    check('users_quota_used_ck', sql`${t.dailyAiQuotaUsed} >= 0`),
  ],
);

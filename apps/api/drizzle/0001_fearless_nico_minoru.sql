CREATE TYPE "public"."job_role_category" AS ENUM('DEV', 'PM', 'DESIGN', 'DATA', 'QA', 'ETC');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('USER', 'ADMIN');--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar(255) NOT NULL,
	"nickname" varchar(50) NOT NULL,
	"role" "user_role" DEFAULT 'USER' NOT NULL,
	"preferred_category" "job_role_category" DEFAULT 'DEV' NOT NULL,
	"github_username" varchar(100),
	"ai_consent_at" timestamp with time zone,
	"ai_consent_version" varchar(20),
	"daily_ai_quota_limit" integer DEFAULT 30 NOT NULL,
	"daily_ai_quota_used" integer DEFAULT 0 NOT NULL,
	"quota_reset_date" date DEFAULT (now() AT TIME ZONE 'Asia/Seoul')::date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "users_quota_limit_ck" CHECK ("users"."daily_ai_quota_limit" >= 0),
	CONSTRAINT "users_quota_used_ck" CHECK ("users"."daily_ai_quota_used" >= 0)
);
--> statement-breakpoint
DROP TABLE "test" CASCADE;--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_active_uk" ON "users" USING btree ("email") WHERE "users"."deleted_at" IS NULL;
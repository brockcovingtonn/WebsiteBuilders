import {
  boolean,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgSchema,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { SiteAudit, ScoreReason } from "@/lib/scoring";
import type { ProposalItem } from "@/lib/proposal";
import type { SiteDoc } from "@/lib/site/doc";

/**
 * Everything lives in its own Postgres schema rather than `public`. Hosted
 * Postgres providers such as Supabase publish `public` through an auto-generated
 * API, and none of this should ever be reachable that way.
 */
export const app = pgSchema("app");

const bytea = customType<{ data: Buffer; driverData: Uint8Array }>({
  dataType: () => "bytea",
  fromDriver: (v) => Buffer.from(v),
});

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const users = app.table("users", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  createdAt: createdAt(),
});

export const sessions = app.table("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const invites = app.table("invites", {
  tokenHash: text("token_hash").primaryKey(),
  email: text("email").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const settings = app.table("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const rateLimits = app.table("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
});

/** One row per AI request, so the settings page can show what it costs. */
export const aiUsage = app.table("ai_usage", {
  id: id(),
  task: text("task").notNull(),
  model: text("model").notNull(),
  inputTokens: integer("input_tokens").notNull(),
  outputTokens: integer("output_tokens").notNull(),
  createdAt: createdAt(),
});

export const searches = app.table("searches", {
  id: id(),
  label: text("label").notNull(),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  radiusMiles: doublePrecision("radius_miles").notNull(),
  groups: jsonb("groups").$type<string[]>().notNull(),
  scanned: integer("scanned").notNull(),
  kept: integer("kept").notNull(),
  createdAt: createdAt(),
});

export const businesses = app.table(
  "businesses",
  {
    id: id(),
    /** Stable directory ID ("cslb:" plus the license for contractors with no listing), null for businesses added by hand or from an inquiry. */
    directoryId: text("directory_id"),
    searchId: uuid("search_id").references(() => searches.id, { onDelete: "set null" }),
    origin: text("origin").$type<"directory" | "license" | "inquiry" | "manual">().notNull(),
    name: text("name").notNull(),
    category: text("category"),
    phone: text("phone"),
    email: text("email"),
    website: text("website"),
    /** False until someone looks, for sources that never list websites. */
    websiteKnown: boolean("website_known").notNull().default(true),
    /** State contractor license. Empty means a person said the matched one isn't theirs. */
    licenseNo: text("license_no"),
    socials: jsonb("socials").$type<string[]>().notNull().default([]),
    address: text("address"),
    city: text("city"),
    region: text("region"),
    postcode: text("postcode"),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    confidence: doublePrecision("confidence"),
    attribution: text("attribution"),

    stage: text("stage").$type<Stage>().notNull().default("found"),
    score: integer("score"),
    scoreReasons: jsonb("score_reasons").$type<ScoreReason[]>().notNull().default([]),
    audit: jsonb("audit").$type<SiteAudit>(),
    auditedAt: timestamp("audited_at", { withTimezone: true }),

    contactName: text("contact_name"),
    contactRole: text("contact_role"),
    details: text("details"),
    plan: text("plan"),
    setupFee: integer("setup_fee"),
    monthlyFee: integer("monthly_fee"),
    renewalDate: date("renewal_date"),
    /** The client's own web address, like "example.com", with no www. */
    domain: text("domain").unique(),
    /** Last time someone reached their live site through it. */
    domainSeenAt: timestamp("domain_seen_at", { withTimezone: true }),
    domainRenewsOn: date("domain_renews_on"),
    /** Opens their private page for change requests. Null when it's off. */
    clientToken: text("client_token").unique(),
    followUpOn: date("follow_up_on"),
    /** What to do on that day. */
    followUpNote: text("follow_up_note"),
    doNotContact: boolean("do_not_contact").notNull().default(false),
    optOutToken: text("opt_out_token").unique(),
    /** Made-up practice records, removable in one go. */
    sample: boolean("sample").notNull().default(false),

    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("businesses_directory_id").on(t.directoryId),
    index("businesses_license").on(t.licenseNo),
    index("businesses_stage_score").on(t.stage, t.score),
    index("businesses_follow_up").on(t.followUpOn),
  ],
);

/** The state's licensed contractors for the counties we work in, replaced on every load. */
export const contractors = app.table(
  "contractors",
  {
    licenseNo: text("license_no").primaryKey(),
    name: text("name").notNull(),
    otherNames: text("other_names").array().notNull(),
    /** Where the state sends mail. Often someone's home, so never shown to clients. */
    mailingAddress: text("mailing_address"),
    city: text("city"),
    postcode: text("postcode"),
    county: text("county").notNull(),
    /** Ten digits. */
    phone: text("phone"),
    entity: text("entity"),
    issuedOn: date("issued_on"),
    expiresOn: date("expires_on"),
    status: text("status").notNull(),
    classes: text("classes").array().notNull(),
    workersComp: text("workers_comp"),
    loadedAt: timestamp("loaded_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("contractors_phone").on(t.phone), index("contractors_postcode").on(t.postcode)],
);

export const activities = app.table(
  "activities",
  {
    id: id(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    kind: text("kind")
      .$type<"note" | "stage" | "outreach" | "share" | "feedback" | "site" | "inquiry" | "optout" | "proposal" | "done">()
      .notNull(),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("activities_business").on(t.businessId, t.createdAt)],
);

export const outreach = app.table(
  "outreach",
  {
    id: id(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    channel: text("channel").$type<"email" | "phone" | "visit" | "social">().notNull(),
    subject: text("subject"),
    body: text("body").notNull(),
    status: text("status").$type<"draft" | "sent">().notNull().default("draft"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("outreach_business").on(t.businessId)],
);

export const inquiries = app.table(
  "inquiries",
  {
    id: id(),
    businessId: uuid("business_id").references(() => businesses.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    businessName: text("business_name"),
    website: text("website"),
    service: text("service"),
    budget: text("budget"),
    message: text("message").notNull(),
    source: text("source"),
    page: text("page"),
    status: text("status").$type<"new" | "handled" | "spam">().notNull().default("new"),
    sample: boolean("sample").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("inquiries_status").on(t.status, t.createdAt)],
);

export const sites = app.table(
  "sites",
  {
    id: id(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    doc: jsonb("doc").$type<SiteDoc>().notNull(),
    /** Bumped on every save so two people editing cannot silently overwrite each other. */
    revision: integer("revision").notNull().default(1),
    /** What the public sees. Editing `doc` changes nothing here until someone puts it live. */
    liveDoc: jsonb("live_doc").$type<SiteDoc>(),
    liveRevision: integer("live_revision"),
    liveAt: timestamp("live_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sites_business").on(t.businessId)],
);

export const siteVersions = app.table(
  "site_versions",
  {
    id: id(),
    siteId: uuid("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    doc: jsonb("doc").$type<SiteDoc>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("site_versions_site").on(t.siteId, t.createdAt)],
);

export const assets = app.table("assets", {
  id: id(),
  siteId: uuid("site_id")
    .notNull()
    .references(() => sites.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  mime: text("mime").notNull(),
  bytes: bytea("bytes").notNull(),
  createdAt: createdAt(),
});

export const shares = app.table(
  "shares",
  {
    id: id(),
    siteId: uuid("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    passcodeHash: text("passcode_hash"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    views: integer("views").notNull().default(0),
    lastViewedAt: timestamp("last_viewed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("shares_site").on(t.siteId)],
);

export const proposals = app.table(
  "proposals",
  {
    id: id(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    status: text("status").$type<ProposalStatus>().notNull().default("draft"),
    title: text("title").notNull(),
    intro: text("intro").notNull().default(""),
    items: jsonb("items").$type<ProposalItem[]>().notNull(),
    terms: text("terms").notNull().default(""),
    /** Last day it can be accepted. */
    validUntil: date("valid_until").notNull(),
    /** Bumped on every change, so a client can only accept the version they read. */
    revision: integer("revision").notNull().default(1),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    views: integer("views").notNull().default(0),
    lastViewedAt: timestamp("last_viewed_at", { withTimezone: true }),
    answeredBy: text("answered_by"),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("proposals_business").on(t.businessId, t.createdAt)],
);

/** What has to happen between a client's yes and a live site. */
export const launchSteps = app.table(
  "launch_steps",
  {
    id: id(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    text: text("text").notNull(),
    /** The client has to do it, so it shows on their page. */
    forClient: boolean("for_client").notNull(),
    doneAt: timestamp("done_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("launch_steps_order").on(t.businessId, t.position)],
);

export const requests = app.table(
  "requests",
  {
    id: id(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    /** IDs of pictures they sent, stored with the site's images. */
    photos: jsonb("photos").$type<string[]>().notNull().default([]),
    status: text("status").$type<RequestStatus>().notNull().default("new"),
    /** Our answer, shown to the client. */
    reply: text("reply"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("requests_business").on(t.businessId, t.createdAt), index("requests_status").on(t.status)],
);

export type RequestStatus = "new" | "doing" | "done" | "declined";
export type ChangeRequest = typeof requests.$inferSelect;
export type LaunchStep = typeof launchSteps.$inferSelect;
export type ProposalStatus = "draft" | "sent" | "accepted" | "declined" | "withdrawn";

export const STAGES = [
  "found",
  "good_fit",
  "contacted",
  "talking",
  "proposal",
  "client",
  "lost",
  "not_a_fit",
] as const;
export type Stage = (typeof STAGES)[number];

export type Business = typeof businesses.$inferSelect;
export type Contractor = typeof contractors.$inferSelect;
export type Site = typeof sites.$inferSelect;
export type Share = typeof shares.$inferSelect;
export type Inquiry = typeof inquiries.$inferSelect;
export type Outreach = typeof outreach.$inferSelect;
export type Proposal = typeof proposals.$inferSelect;

import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const reportSnapshots = sqliteTable('report_snapshots', {
  id: text('id').primaryKey(),
  propertySlug: text('property_slug').notNull(),
  propertyName: text('property_name').notNull(),
  reportDate: text('report_date').notNull(),
  visibilityScorePct: real('visibility_score_pct').notNull(),
  shareOfVoicePct: real('share_of_voice_pct').notNull(),
  brandSentimentScore: real('brand_sentiment_score'),
  netRefDomains: integer('net_ref_domains').notNull(),
  payloadJson: text('payload_json').notNull(),
  createdAt: text('created_at').notNull(),
});

export type ReportSnapshotRow = typeof reportSnapshots.$inferSelect;
export type NewReportSnapshotRow = typeof reportSnapshots.$inferInsert;

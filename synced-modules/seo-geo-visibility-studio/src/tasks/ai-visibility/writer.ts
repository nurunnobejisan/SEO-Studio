import ExcelJS from 'exceljs';
import {
  classifyHospitalityUrl,
  summarizeChannelCitations,
} from '@/lib/hospitality-classifier';
import { EXCEL_THEME } from '../semrush-refdomains/config';
import { styleDataRow, styleHeaderRow } from '../shared/excelStyles';
import { RawAiPromptRow } from './parser';
import { AiVisibilitySummary } from './transformer';

export async function writeAiVisibilityWorkbook(
  summary: AiVisibilitySummary,
  promptRows: RawAiPromptRow[]
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SEO & AI Visibility Studio';
  workbook.created = new Date();

  const channelBreakdown =
    summary.channelBreakdown ??
    summarizeChannelCitations(summary.top10CitedDomains, {
      propertyName: summary.propertyName,
      propertyDomain: summary.propertyDomain,
    });

  // Tab 1: Slide 4 KPIs
  const kpiSheet = workbook.addWorksheet('AI KPIs (Slide 4)');
  styleHeaderRow(kpiSheet.addRow(['Metric', 'Value', 'Benchmark / Notes']));
  const kpiRows: Array<[string, string | number, string]> = [
    ['Property Name', summary.propertyName, 'Sidebar Property Selection'],
    ['Visibility Score (%)', summary.visibilityScorePct, 'Benchmark Target: > 30%'],
    ['Brand Sentiment (0-100)', summary.brandSentimentScore ?? '', '50 = Factual Neutral; > 50 = Positive'],
    ['Brand Mentions', summary.brandMentions, 'Total mentions across 4 AI platforms'],
    ['Pages Cited (Unique URLs)', summary.pagesCited, 'Unique source URLs cited'],
    [
      'Brand Direct AI Citation Share (%)',
      channelBreakdown.brandDirectPct,
      `${channelBreakdown.brandDirectCitations} citations from property/brand domain`,
    ],
    [
      'OTA AI Citation Share (%)',
      channelBreakdown.otaPct,
      `${channelBreakdown.otaCitations} citations from OTAs (Booking, Expedia, TripAdvisor, etc.)`,
    ],
    [
      'Direct vs. OTA Share (%)',
      channelBreakdown.directVsOtaSharePct,
      'Brand Direct % of (Brand Direct + OTA) AI citations',
    ],
  ];
  kpiRows.forEach(([m, v, note]) => {
    const r = kpiSheet.addRow([m, v, note]);
    r.getCell(1).font = { name: EXCEL_THEME.fontFamily, size: 10, bold: true };
    r.getCell(2).font = { name: EXCEL_THEME.fontFamily, size: 10 };
    r.getCell(3).font = { name: EXCEL_THEME.fontFamily, size: 10, color: { argb: 'FF4A5568' } };
  });
  [34, 22, 44].forEach((w, i) => {
    kpiSheet.getColumn(i + 1).width = w;
  });

  // Tab 2: Share of Voice (Slide 5)
  const sovSheet = workbook.addWorksheet('Share of Voice (Slide 5)');
  styleHeaderRow(sovSheet.addRow(['Property / Competitor', 'Mentions', 'Share of Voice (%)', 'Client']));
  summary.shareOfVoice.forEach((s, idx) => {
    const row = sovSheet.addRow([s.hotelName, s.mentions, s.sovPct, s.isClient ? 'Yes' : '']);
    styleDataRow(row, idx, [2, 3]);
  });
  [44, 14, 20, 12].forEach((w, i) => {
    sovSheet.getColumn(i + 1).width = w;
  });

  // Tab 3: Top Cited Domains (Slide 5) with Hospitality Channel classification
  const citedSheet = workbook.addWorksheet('Top Cited Domains');
  styleHeaderRow(citedSheet.addRow(['Domain', 'Citations', 'Hospitality Channel']));
  summary.top10CitedDomains.forEach((d, idx) => {
    const channel =
      d.channel ??
      classifyHospitalityUrl(d.domain, {
        propertyName: summary.propertyName,
        propertyDomain: summary.propertyDomain,
      });
    const row = citedSheet.addRow([d.domain, d.citations, channel]);
    styleDataRow(row, idx, [2]);
  });
  [38, 16, 22].forEach((w, i) => {
    citedSheet.getColumn(i + 1).width = w;
  });

  // Tab 3b: Hospitality Channel Split (Direct vs. OTA)
  const channelSheet = workbook.addWorksheet('Channel Split (Direct vs OTA)');
  styleHeaderRow(channelSheet.addRow(['Channel', 'Citations', 'Share (%)']));
  const channelRows: Array<[string, number, number]> = [
    ['Brand Direct', channelBreakdown.brandDirectCitations, channelBreakdown.brandDirectPct],
    ['OTA', channelBreakdown.otaCitations, channelBreakdown.otaPct],
    ['Editorial & Press', channelBreakdown.editorialPressCitations, channelBreakdown.editorialPressPct],
    ['Local & Maps', channelBreakdown.localMapsCitations, channelBreakdown.localMapsPct],
  ];
  channelRows.forEach(([ch, count, share], idx) => {
    const row = channelSheet.addRow([ch, count, share]);
    styleDataRow(row, idx, [2, 3]);
  });
  [26, 16, 16].forEach((w, i) => {
    channelSheet.getColumn(i + 1).width = w;
  });

  // Tab 4: Topic Visibility (Slide 6)
  const topicSheet = workbook.addWorksheet('Topic Visibility (Slide 6)');
  styleHeaderRow(topicSheet.addRow(['Guest Search Topic', 'Visibility Score (%)', 'Meets >30% Target']));
  summary.topicScores.forEach((t, idx) => {
    const row = topicSheet.addRow([t.topic, t.visibilityPct, t.visibilityPct > 30 ? 'Yes' : 'No']);
    styleDataRow(row, idx, [2]);
  });
  [42, 22, 20].forEach((w, i) => {
    topicSheet.getColumn(i + 1).width = w;
  });

  // Tab 5: Prompt Audit Log
  if (promptRows.length > 0) {
    const logSheet = workbook.addWorksheet('Prompt Audit Log');
    styleHeaderRow(
      logSheet.addRow(['Prompt', 'Topic', 'Platform', 'Mentioned', 'Sentiment', 'Mentions', 'Cited Domains'])
    );
    promptRows.forEach((p, idx) => {
      const row = logSheet.addRow([
        p.prompt,
        p.topic,
        p.platform,
        p.mentioned ? 'Yes' : 'No',
        p.sentimentScore ?? '',
        p.mentionsCount,
        p.citedDomains.join(', '),
      ]);
      styleDataRow(row, idx, [5, 6]);
    });
    [48, 24, 20, 12, 12, 12, 38].forEach((w, i) => {
      logSheet.getColumn(i + 1).width = w;
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

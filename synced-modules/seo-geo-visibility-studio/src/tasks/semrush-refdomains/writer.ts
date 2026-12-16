import ExcelJS from 'exceljs';
import { styleDataRow, styleHeaderRow } from '../shared/excelStyles';
import { RefDomainsTransformOutput } from './transformer';

export async function writeRefDomainsWorkbook(data: RefDomainsTransformOutput): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SEO & GEO Visibility Studio';
  workbook.created = new Date();

  // Tab 1: Verified Safe Referring Domains
  const sheet = workbook.addWorksheet('Referring Domains');
  sheet.views = [{ state: 'frozen', ySplit: 1 }];

  const headers = ['Domain ascore', 'Domain', 'Backlinks', 'First seen', 'Last seen'];
  styleHeaderRow(sheet.addRow(headers));

  data.activeAndNewDomains.forEach((item, idx) => {
    const row = sheet.addRow([
      item.ascore,
      item.domain,
      item.backlinks ?? '',
      item.firstSeen,
      item.lastSeen,
    ]);
    styleDataRow(row, idx, [1, 3]);
  });

  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, data.activeAndNewDomains.length + 1), column: headers.length },
  };

  [16, 36, 14, 16, 16].forEach((w, i) => {
    sheet.getColumn(i + 1).width = w;
  });

  // Tab 2: Bot-Blocked Review (HTTP 403/429 on high-authority domains)
  const reviewSheet = workbook.addWorksheet('Bot-Blocked Review');
  reviewSheet.views = [{ state: 'frozen', ySplit: 1 }];

  const reviewHeaders = [
    'Domain ascore',
    'Domain',
    'Backlinks',
    'HTTP Status',
    'First seen',
    'Last seen',
    'Review Note',
  ];
  styleHeaderRow(reviewSheet.addRow(reviewHeaders));

  data.botBlockedReviewDomains.forEach((item, idx) => {
    const row = reviewSheet.addRow([
      item.ascore,
      item.domain,
      item.backlinks ?? '',
      item.httpStatus ?? '',
      item.firstSeen,
      item.lastSeen,
      item.rejectionReason ?? 'HTTP 403/429 bot protection (manual review)',
    ]);
    styleDataRow(row, idx, [1, 3, 4]);
  });

  reviewSheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: {
      row: Math.max(1, data.botBlockedReviewDomains.length + 1),
      column: reviewHeaders.length,
    },
  };

  [16, 36, 14, 14, 16, 16, 48].forEach((w, i) => {
    reviewSheet.getColumn(i + 1).width = w;
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

import ExcelJS from 'exceljs';
import { styleDataRow, styleHeaderRow } from '../shared/excelStyles';
import { PositionsTransformOutput } from './transformer';

export async function writePositionsWorkbook(data: PositionsTransformOutput): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SEO & GEO Visibility Studio';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Organic Positions');
  sheet.views = [{ state: 'frozen', ySplit: 1 }];

  const headers = [
    'Keyword',
    'Position',
    'Search Volume',
    'Keyword Difficulty',
    'CPC',
    'URL',
  ];
  styleHeaderRow(sheet.addRow(headers));

  data.records.forEach((rec, idx) => {
    const row = sheet.addRow([
      rec.keyword,
      rec.position,
      rec.volume ?? '',
      rec.keywordDifficulty ?? '',
      rec.cpc ?? '',
      rec.url,
    ]);
    styleDataRow(row, idx, [2, 3, 4, 5]);
    if (typeof rec.cpc === 'number') {
      row.getCell(5).numFmt = '$#,##0.00';
    }
  });

  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, data.records.length + 1), column: headers.length },
  };

  [44, 12, 16, 20, 12, 54].forEach((w, i) => {
    sheet.getColumn(i + 1).width = w;
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

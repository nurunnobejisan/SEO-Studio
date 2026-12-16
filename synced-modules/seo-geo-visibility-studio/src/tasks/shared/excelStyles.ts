import ExcelJS from 'exceljs';
import { EXCEL_THEME } from '../semrush-refdomains/config';

/**
 * Applies hospitality navy header styling to an ExcelJS header row.
 */
export function styleHeaderRow(row: ExcelJS.Row, fillArgb = EXCEL_THEME.headerFill): void {
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = {
      name: EXCEL_THEME.fontFamily,
      size: 11,
      bold: true,
      color: { argb: 'FFFFFFFF' },
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: fillArgb },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = {
      top: { style: 'thin', color: { argb: EXCEL_THEME.borderColor } },
      bottom: { style: 'thin', color: { argb: EXCEL_THEME.borderColor } },
      left: { style: 'thin', color: { argb: EXCEL_THEME.borderColor } },
      right: { style: 'thin', color: { argb: EXCEL_THEME.borderColor } },
    };
  });
}

/**
 * Applies standard zebra striping, borders, and numeric formatting to a data row.
 */
export function styleDataRow(
  row: ExcelJS.Row,
  rowIndex: number,
  numericColumns: number[]
): void {
  row.height = 20;
  const isEven = rowIndex % 2 === 1;

  row.eachCell((cell, colNumber) => {
    cell.font = {
      name: EXCEL_THEME.fontFamily,
      size: 10,
      color: { argb: 'FF1A202C' },
    };
    if (isEven) {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: EXCEL_THEME.zebraFill },
      };
    }
    if (numericColumns.includes(colNumber)) {
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      if (typeof cell.value === 'number') {
        cell.numFmt = '#,##0';
      }
    } else {
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
    }
    cell.border = {
      bottom: { style: 'thin', color: { argb: EXCEL_THEME.borderColor } },
    };
  });
}

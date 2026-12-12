import React from 'react';
import { Download, Printer, FileSpreadsheet } from 'lucide-react';
import { exportToCSV, exportToExcel, exportTablePDF } from '../lib/exportUtils.js';

export default function ExportBar({
  filename,
  title,
  subtitle = '',
  sheetName = 'Export',
  company,
  headers,
  rows,
  orientation = 'portrait',
  compact = false,
}) {
  const disabled = !rows || rows.length === 0;
  return (
    <div className="export-bar">
      <button
        type="button"
        className="small"
        disabled={disabled}
        title="Download PDF"
        onClick={() =>
          exportTablePDF({ filename, title, subtitle, company, headers, rows, orientation, mode: 'download' })
        }
      >
        <Download size={13} /> {compact ? 'PDF' : 'Export PDF'}
      </button>
      <button
        type="button"
        className="small"
        disabled={disabled}
        title="Print PDF"
        onClick={() =>
          exportTablePDF({ filename, title, subtitle, company, headers, rows, orientation, mode: 'print' })
        }
      >
        <Printer size={13} /> Print
      </button>
      <button
        type="button"
        className="small"
        disabled={disabled}
        title="Export Excel (.xlsx)"
        onClick={() => exportToExcel(filename, sheetName, headers, rows)}
      >
        <FileSpreadsheet size={13} /> Excel
      </button>
      <button
        type="button"
        className="small"
        disabled={disabled}
        title="Export CSV"
        onClick={() => exportToCSV(filename, headers, rows)}
      >
        CSV
      </button>
    </div>
  );
}

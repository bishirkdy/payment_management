import { useState } from 'react';

type Cell = string | number;
type Props = { title: string; headers: string[]; rows: Cell[][] };

function safeName(title: string) { return title.replace(/[^a-z0-9-_]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'report'; }
function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function csvFile(title: string, headers: string[], rows: Cell[][]) {
  const escape = (value: Cell) => `"${String(value ?? '').replace(/^[=+@\-\t\r]/, "'$&").replaceAll('"', '""')}"`;
  return new File(['\uFEFF', [headers, ...rows].map(row => row.map(escape).join(',')).join('\r\n')], `${safeName(title)}.csv`, { type: 'text/csv;charset=utf-8' });
}

export function ReportActions({ title, headers, rows }: Props) {
  const [error, setError] = useState('');
  async function xlsx() {
    try {
      setError('');
      const ExcelJS = (await import('exceljs')).default;
      const book = new ExcelJS.Workbook();
      book.creator = 'CM Memorial Centre Madavoor';
      const sheet = book.addWorksheet(title.slice(0, 31).replace(/[\\/?*:[\]]/g, '-'));
      sheet.addRow(headers);
      sheet.getRow(1).font = { bold: true };
      sheet.getRow(1).alignment = { wrapText: true };
      for (const row of rows) sheet.addRow(row);
      sheet.columns.forEach(col => { col.width = 24; });
      const bytes = await book.xlsx.writeBuffer();
      download(new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${safeName(title)}.xlsx`);
    } catch (e) { setError((e as Error).message); }
  }
  async function docx() {
    try {
      setError('');
      const { Document, HeadingLevel, Packer, Paragraph, Table, TableRow, TableCell, WidthType } = await import('docx');
      const line = (cells: Cell[]) => new TableRow({ children: cells.map(v => new TableCell({ children: [new Paragraph(String(v ?? ''))] })) });
      const doc = new Document({ sections: [{ properties: { page: { size: { orientation: 'landscape' } } }, children: [
        new Paragraph({ text: 'CM Memorial Centre Madavoor', heading: HeadingLevel.HEADING_1 }),
        new Paragraph({ text: title, heading: HeadingLevel.HEADING_2 }),
        new Table({ rows: [line(headers), ...rows.map(line)], width: { size: 100, type: WidthType.PERCENTAGE } }),
      ] }] });
      download(await Packer.toBlob(doc), `${safeName(title)}.docx`);
    } catch (e) { setError((e as Error).message); }
  }
  async function share() {
    const file = csvFile(title, headers, rows);
    try {
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title }); return; }
    } catch (e) { if ((e as Error).name === 'AbortError') return; }
    download(file, file.name);
    setError('The report was downloaded. Attach it to a WhatsApp message to share.');
  }
  return <div className="no-print flex flex-wrap items-center gap-2"><button type="button" className="ghost" onClick={() => download(csvFile(title, headers, rows), `${safeName(title)}.csv`)}>CSV</button><button type="button" className="ghost" onClick={() => void xlsx()}>Excel (.xlsx)</button><button type="button" className="ghost" onClick={() => void docx()}>Word (.docx)</button><button type="button" className="ghost" onClick={() => window.print()}>Print / PDF</button><button type="button" className="ghost" onClick={() => void share()}>WhatsApp Share</button>{error && <span role="status" className="text-sm text-amber-800">{error}</span>}</div>;
}

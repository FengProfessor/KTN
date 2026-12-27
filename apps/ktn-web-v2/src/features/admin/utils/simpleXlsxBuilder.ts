/**
 * Zero-dependency OOXML (.xlsx) workbook builder with UTF-8 inline strings,
 * formula-injection protection, frozen headers, AutoFilter, and ZIP STORE packaging.
 */

export type SimpleXlsxCellValue = string | number | boolean | null | undefined;

export interface SimpleXlsxSheet {
  name: string;
  headers: string[];
  rows: SimpleXlsxCellValue[][];
  totalsRow?: SimpleXlsxCellValue[];
  autoFilter?: boolean;
  colWidths?: number[];
}

const UTF8_ENCODER = new TextEncoder();

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function escapeXmlText(raw: string): string {
  // Strip invalid XML 1.0 control characters cleanly
  // eslint-disable-next-line no-control-regex
  const cleaned = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  return cleaned
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeSpreadsheetString(raw: string): string {
  if (/^[\s]*[=+\-@\t\r]/.test(raw)) {
    return `'${raw}`;
  }
  return raw;
}

function sanitizeSheetName(raw: string, usedNames: Set<string>, index: number): string {
  const cleaned =
    String(raw || '')
      .replace(/[\\/?*[\]:]/g, '_')
      .trim()
      .slice(0, 31) || `Sheet${index + 1}`;
  let candidate = cleaned;
  let suffix = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const tail = `_${suffix}`;
    candidate = `${cleaned.slice(0, 31 - tail.length)}${tail}`;
    suffix += 1;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

function toColumnLetter(zeroBasedColIdx: number): string {
  let n = zeroBasedColIdx + 1;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result || 'A';
}

interface WorksheetHyperlink {
  ref: string;
  rId: string;
  url: string;
}

function renderCellXml(
  colIdx: number,
  rowNumberOneBased: number,
  value: SimpleXlsxCellValue,
  styleIndex: number,
  hyperlinks?: WorksheetHyperlink[]
): string {
  const ref = `${toColumnLetter(colIdx)}${rowNumberOneBased}`;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `<c r="${ref}" s="${styleIndex}" t="n"><v>${value}</v></c>`;
  }
  if (typeof value === 'boolean') {
    return `<c r="${ref}" s="${styleIndex}" t="inlineStr"><is><t>${value ? 'Có' : 'Không'}</t></is></c>`;
  }
  const str = value === null || value === undefined ? '' : String(value);
  if (!str) {
    return `<c r="${ref}" s="${styleIndex}" t="inlineStr"><is><t></t></is></c>`;
  }
  if (styleIndex === 0 && hyperlinks && /^https?:\/\/\S+$/i.test(str.trim())) {
    const cleanUrl = str.trim();
    const rId = `rId${hyperlinks.length + 1}`;
    hyperlinks.push({ ref, rId, url: cleanUrl });
    return `<c r="${ref}" s="3" t="inlineStr"><is><t xml:space="preserve">${escapeXmlText(
      cleanUrl
    )}</t></is></c>`;
  }
  const safeStr = sanitizeSpreadsheetString(str);
  return `<c r="${ref}" s="${styleIndex}" t="inlineStr"><is><t xml:space="preserve">${escapeXmlText(
    safeStr
  )}</t></is></c>`;
}

function buildWorksheetXml(sheet: SimpleXlsxSheet): { xml: string; relsXml: string } {
  const headers = Array.isArray(sheet.headers) ? sheet.headers : [];
  const dataRows = Array.isArray(sheet.rows) ? sheet.rows : [];
  const totalsRow = Array.isArray(sheet.totalsRow) && sheet.totalsRow.length > 0 ? sheet.totalsRow : null;
  const colCount = Math.max(
    1,
    headers.length,
    ...dataRows.map((r) => (Array.isArray(r) ? r.length : 0)),
    totalsRow ? totalsRow.length : 0
  );

  // Compute readable column widths
  const computedWidths = Array.from({ length: colCount }, (_, cIdx) => {
    if (sheet.colWidths && Number.isFinite(sheet.colWidths[cIdx])) {
      return Math.max(8, Math.min(60, Number(sheet.colWidths[cIdx])));
    }
    let maxLen = String(headers[cIdx] ?? '').length;
    for (const r of dataRows) {
      const val = r?.[cIdx];
      const len = val === null || val === undefined ? 0 : String(val).length;
      if (len > maxLen) maxLen = len;
    }
    if (totalsRow && totalsRow[cIdx] !== null && totalsRow[cIdx] !== undefined) {
      maxLen = Math.max(maxLen, String(totalsRow[cIdx]).length);
    }
    return Math.max(10, Math.min(44, maxLen + 4));
  });

  const colsXml = `<cols>${computedWidths
    .map(
      (w, idx) =>
        `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`
    )
    .join('')}</cols>`;

  const hyperlinks: WorksheetHyperlink[] = [];
  const rowXmlParts: string[] = [];
  if (headers.length > 0) {
    const headerCells = Array.from({ length: colCount }, (_, cIdx) =>
      renderCellXml(cIdx, 1, headers[cIdx] ?? '', 1)
    ).join('');
    rowXmlParts.push(`<row r="1" ht="22" customHeight="1">${headerCells}</row>`);
  }

  let rowNum = headers.length > 0 ? 2 : 1;
  for (const row of dataRows) {
    const cells = Array.from({ length: colCount }, (_, cIdx) =>
      renderCellXml(cIdx, rowNum, row?.[cIdx] ?? '', 0, hyperlinks)
    ).join('');
    rowXmlParts.push(`<row r="${rowNum}">${cells}</row>`);
    rowNum += 1;
  }

  const lastDataRowNum = Math.max(1, rowNum - 1);

  if (totalsRow) {
    const totalCells = Array.from({ length: colCount }, (_, cIdx) =>
      renderCellXml(cIdx, rowNum, totalsRow[cIdx] ?? '', 2)
    ).join('');
    rowXmlParts.push(`<row r="${rowNum}" ht="20" customHeight="1">${totalCells}</row>`);
  }

  const autoFilterXml =
    sheet.autoFilter && headers.length > 0
      ? `<autoFilter ref="A1:${toColumnLetter(colCount - 1)}${lastDataRowNum}"/>`
      : '';

  const frozenViewsXml =
    headers.length > 0
      ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
      : `<sheetViews><sheetView workbookViewId="0"/></sheetViews>`;

  const hyperlinksXml =
    hyperlinks.length > 0
      ? `<hyperlinks>${hyperlinks
          .map((h) => `<hyperlink ref="${h.ref}" r:id="${h.rId}"/>`)
          .join('')}</hyperlinks>`
      : '';

  const xml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    frozenViewsXml +
    colsXml +
    `<sheetData>${rowXmlParts.join('')}</sheetData>` +
    autoFilterXml +
    hyperlinksXml +
    `</worksheet>`;

  const relsXml =
    hyperlinks.length > 0
      ? `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        hyperlinks
          .map(
            (h) =>
              `<Relationship Id="${h.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${escapeXmlText(
                h.url
              )}" TargetMode="External"/>`
          )
          .join('') +
        `</Relationships>`
      : '';

  return { xml, relsXml };
}

function buildStylesXml(): string {
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<fonts count="3">` +
    `<font><sz val="11"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="11"/><name val="Calibri"/></font>` +
    `<font><u/><sz val="11"/><color rgb="FF1D4ED8"/><name val="Calibri"/></font>` +
    `</fonts>` +
    `<fills count="4">` +
    `<fill><patternFill patternType="none"/></fill>` +
    `<fill><patternFill patternType="gray125"/></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FFFCE7E7"/></patternFill></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FFF5F5F4"/></patternFill></fill>` +
    `</fills>` +
    `<borders count="3">` +
    `<border><left/><right/><top/><bottom/><diagonal/></border>` +
    `<border><left/><right/><top/><bottom style="thin"><color rgb="FFD6D3D1"/></bottom><diagonal/></border>` +
    `<border><left/><right/><top style="medium"><color rgb="FF78716C"/></top><bottom style="double"><color rgb="FF78716C"/></bottom><diagonal/></border>` +
    `</borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="4">` +
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf>` +
    `<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>` +
    `<xf numFmtId="0" fontId="1" fillId="3" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>` +
    `<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>` +
    `</cellXfs>` +
    `</styleSheet>`
  );
}

interface ZipEntryInput {
  name: string;
  data: Uint8Array;
}

function writeUint16LE(view: DataView, offset: number, val: number): void {
  view.setUint16(offset, val & 0xffff, true);
}

function writeUint32LE(view: DataView, offset: number, val: number): void {
  view.setUint32(offset, val >>> 0, true);
}

function buildZipStoreArchive(entries: ZipEntryInput[]): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let localOffset = 0;

  // Fixed valid DOS date/time (2026-12-01 09:00)
  const dosTime = (9 << 11) | (0 << 5);
  const dosDate = ((2026 - 1980) << 9) | (12 << 5) | 1;

  for (const entry of entries) {
    const nameBytes = UTF8_ENCODER.encode(entry.name);
    const dataBytes = entry.data;
    const entryCrc = crc32(dataBytes);
    const size = dataBytes.byteLength;

    const localHeader = new Uint8Array(30 + nameBytes.byteLength);
    const lhView = new DataView(localHeader.buffer);
    writeUint32LE(lhView, 0, 0x04034b50); // Local file header signature
    writeUint16LE(lhView, 4, 20); // Version needed (2.0)
    writeUint16LE(lhView, 6, 0x0800); // UTF-8 filename flag
    writeUint16LE(lhView, 8, 0); // STORE (no compression)
    writeUint16LE(lhView, 10, dosTime);
    writeUint16LE(lhView, 12, dosDate);
    writeUint32LE(lhView, 14, entryCrc);
    writeUint32LE(lhView, 18, size);
    writeUint32LE(lhView, 22, size);
    writeUint16LE(lhView, 26, nameBytes.byteLength);
    writeUint16LE(lhView, 28, 0);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.byteLength);
    const chView = new DataView(centralHeader.buffer);
    writeUint32LE(chView, 0, 0x02014b50); // Central directory signature
    writeUint16LE(chView, 4, 20);
    writeUint16LE(chView, 6, 20);
    writeUint16LE(chView, 8, 0x0800); // UTF-8 filename flag
    writeUint16LE(chView, 10, 0); // STORE
    writeUint16LE(chView, 12, dosTime);
    writeUint16LE(chView, 14, dosDate);
    writeUint32LE(chView, 16, entryCrc);
    writeUint32LE(chView, 20, size);
    writeUint32LE(chView, 24, size);
    writeUint16LE(chView, 28, nameBytes.byteLength);
    writeUint16LE(chView, 30, 0);
    writeUint16LE(chView, 32, 0);
    writeUint16LE(chView, 34, 0);
    writeUint16LE(chView, 36, 0);
    writeUint32LE(chView, 38, 0);
    writeUint32LE(chView, 42, localOffset);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    localOffset += localHeader.byteLength + dataBytes.byteLength;
  }

  const centralSize = centralParts.reduce((s, b) => s + b.byteLength, 0);
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  writeUint32LE(eocdView, 0, 0x06054b50); // End of central directory signature
  writeUint16LE(eocdView, 4, 0);
  writeUint16LE(eocdView, 6, 0);
  writeUint16LE(eocdView, 8, entries.length);
  writeUint16LE(eocdView, 10, entries.length);
  writeUint32LE(eocdView, 12, centralSize);
  writeUint32LE(eocdView, 16, localOffset);
  writeUint16LE(eocdView, 20, 0);

  const totalBytes = localOffset + centralSize + eocd.byteLength;
  const output = new Uint8Array(totalBytes);
  let cursor = 0;
  for (const part of localParts) {
    output.set(part, cursor);
    cursor += part.byteLength;
  }
  for (const part of centralParts) {
    output.set(part, cursor);
    cursor += part.byteLength;
  }
  output.set(eocd, cursor);
  return output;
}

export function buildXlsxUint8Array(sheets: SimpleXlsxSheet[]): Uint8Array {
  const inputSheets = Array.isArray(sheets) && sheets.length > 0
    ? sheets
    : [{ name: 'Sheet1', headers: [], rows: [] }];

  const usedNames = new Set<string>();
  const normalizedSheets = inputSheets.map((s, idx) => ({
    ...s,
    safeName: sanitizeSheetName(s.name, usedNames, idx),
    path: `xl/worksheets/sheet${idx + 1}.xml`,
    relTarget: `worksheets/sheet${idx + 1}.xml`,
    rId: `rId${idx + 1}`,
  }));

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    normalizedSheets
      .map(
        (s) =>
          `<Override PartName="/${s.path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
      )
      .join('') +
    `</Types>`;

  const rootRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
    `</Relationships>`;

  const workbookXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets>` +
    normalizedSheets
      .map(
        (s, idx) =>
          `<sheet name="${escapeXmlText(s.safeName)}" sheetId="${idx + 1}" r:id="${s.rId}"/>`
      )
      .join('') +
    `</sheets>` +
    `</workbook>`;

  const stylesRelId = `rId${normalizedSheets.length + 1}`;
  const workbookRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    normalizedSheets
      .map(
        (s) =>
          `<Relationship Id="${s.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="${s.relTarget}"/>`
      )
      .join('') +
    `<Relationship Id="${stylesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `</Relationships>`;

  const builtSheets = normalizedSheets.map((s, idx) => {
    const built = buildWorksheetXml(s);
    return { s, idx, xml: built.xml, relsXml: built.relsXml };
  });

  const entries: ZipEntryInput[] = [
    { name: '[Content_Types].xml', data: UTF8_ENCODER.encode(contentTypesXml) },
    { name: '_rels/.rels', data: UTF8_ENCODER.encode(rootRelsXml) },
    { name: 'xl/workbook.xml', data: UTF8_ENCODER.encode(workbookXml) },
    { name: 'xl/_rels/workbook.xml.rels', data: UTF8_ENCODER.encode(workbookRelsXml) },
    { name: 'xl/styles.xml', data: UTF8_ENCODER.encode(buildStylesXml()) },
    ...builtSheets.map((b) => ({
      name: b.s.path,
      data: UTF8_ENCODER.encode(b.xml),
    })),
    ...builtSheets
      .filter((b) => Boolean(b.relsXml))
      .map((b) => ({
        name: `xl/worksheets/_rels/sheet${b.idx + 1}.xml.rels`,
        data: UTF8_ENCODER.encode(b.relsXml),
      })),
  ];

  return buildZipStoreArchive(entries);
}

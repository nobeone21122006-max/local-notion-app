import type { Page, TiptapDocJson } from '../db';

// ============================================================================
// Pure TypeScript OOXML (.docx) Builder — Zero External Dependencies
// Generates a standards-compliant Word document with full UTF-8 / Vietnamese support.
// ============================================================================

const UTF8_ENCODER = new TextEncoder();

// Standard CRC-32 lookup table for ZIP archive entries
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipEntry {
  name: string;
  data: Uint8Array;
}

function buildZip(entries: ZipEntry[]): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  for (const entry of entries) {
    const nameBytes = UTF8_ENCODER.encode(entry.name);
    const data = entry.data;
    const crc = crc32(data);
    const size = data.length;

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true);         // Version needed (2.0)
    lv.setUint16(6, 0x0800, true);     // General purpose bit flag (UTF-8)
    lv.setUint16(8, 0, true);          // Compression method: 0 (STORE)
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory signature
    cv.setUint16(4, 20, true);         // Version made by
    cv.setUint16(6, 20, true);         // Version needed
    cv.setUint16(8, 0x0800, true);     // UTF-8 flag
    cv.setUint16(10, 0, true);         // Compression: STORE
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);         // Extra field length
    cv.setUint16(32, 0, true);         // Comment length
    cv.setUint16(34, 0, true);         // Disk number start
    cv.setUint16(36, 0, true);         // Internal file attributes
    cv.setUint32(38, 0, true);         // External file attributes
    cv.setUint32(42, offset, true);    // Relative offset of local header
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  let centralSize = 0;
  for (const p of centralParts) centralSize += p.length;

  // End of central directory record (22 bytes)
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLength = offset + centralSize + eocd.length;
  const result = new Uint8Array(totalLength);
  let pos = 0;
  for (const p of localParts) {
    result.set(p, pos);
    pos += p.length;
  }
  for (const p of centralParts) {
    result.set(p, pos);
    pos += p.length;
  }
  result.set(eocd, pos);

  return result;
}

// ============================================================================
// XML & BlockNote -> OOXML Conversion
// ============================================================================

function escapeXml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const COLOR_MAP: Record<string, string> = {
  gray: '6B7280',
  brown: '92400E',
  red: 'DC2626',
  orange: 'EA580C',
  yellow: 'CA8A04',
  green: '16A34A',
  blue: '2563EB',
  purple: '7C3AED',
  pink: 'DB2777',
};

const BG_COLOR_MAP: Record<string, string> = {
  gray: 'F3F4F6',
  brown: 'FEF3C7',
  red: 'FEE2E2',
  orange: 'FFEDD5',
  yellow: 'FEF9C3',
  green: 'DCFCE7',
  blue: 'DBEAFE',
  purple: 'F3E8FF',
  pink: 'FCE7F3',
};

interface RelLink {
  id: string;
  url: string;
}

interface BuildContext {
  links: RelLink[];
}

function registerLink(ctx: BuildContext, url: string): string {
  const id = `rIdLink${ctx.links.length + 1}`;
  ctx.links.push({ id, url });
  return id;
}

function renderTextRun(text: string, styles: Record<string, any> = {}): string {
  const rPrParts: string[] = [];
  if (styles.code) {
    rPrParts.push('<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>');
    rPrParts.push('<w:shd w:val="clear" w:color="auto" w:fill="F3F4F6"/>');
    rPrParts.push('<w:sz w:val="20"/><w:szCs w:val="20"/>');
  }
  if (styles.bold) rPrParts.push('<w:b/>');
  if (styles.italic) rPrParts.push('<w:i/>');
  if (styles.underline) rPrParts.push('<w:u w:val="single"/>');
  if (styles.strike) rPrParts.push('<w:strike/>');
  if (styles.textColor && COLOR_MAP[styles.textColor]) {
    rPrParts.push(`<w:color w:val="${COLOR_MAP[styles.textColor]}"/>`);
  }
  if (!styles.code && styles.backgroundColor && BG_COLOR_MAP[styles.backgroundColor]) {
    rPrParts.push(
      `<w:shd w:val="clear" w:color="auto" w:fill="${BG_COLOR_MAP[styles.backgroundColor]}"/>`
    );
  }

  const rPr = rPrParts.length > 0 ? `<w:rPr>${rPrParts.join('')}</w:rPr>` : '';

  // Handle line breaks inside a single text run
  const lines = String(text ?? '').split('\n');
  const inner = lines
    .map((line, idx) => {
      const t = `<w:t xml:space="preserve">${escapeXml(line)}</w:t>`;
      return idx === 0 ? t : `<w:br/>${t}`;
    })
    .join('');

  return `<w:r>${rPr}${inner}</w:r>`;
}

function renderInlineContent(content: any, ctx: BuildContext): string {
  if (typeof content === 'string') {
    return renderTextRun(content);
  }
  if (!Array.isArray(content) || content.length === 0) {
    return '';
  }

  return content
    .map((item: any) => {
      if (!item) return '';
      if (item.type === 'text') {
        return renderTextRun(item.text ?? '', item.styles || {});
      }
      if (item.type === 'link') {
        const href = typeof item.href === 'string' ? item.href.trim() : '';
        const linkRuns = Array.isArray(item.content)
          ? item.content
              .map((c: any) =>
                renderTextRun(c?.text ?? '', {
                  ...(c?.styles || {}),
                  underline: true,
                  textColor: c?.styles?.textColor || 'blue',
                })
              )
              .join('')
          : renderTextRun(href, { underline: true, textColor: 'blue' });
        if (href && /^https?:\/\//i.test(href)) {
          const rId = registerLink(ctx, href);
          return `<w:hyperlink r:id="${rId}">${linkRuns}</w:hyperlink>`;
        }
        return linkRuns;
      }
      if (typeof item.text === 'string') {
        return renderTextRun(item.text, item.styles || {});
      }
      return '';
    })
    .join('');
}

function buildParagraph(
  runsXml: string,
  opts: {
    style?: string;
    indentLeft?: number;
    numId?: number;
    ilvl?: number;
    spaceBefore?: number;
    spaceAfter?: number;
    shadingFill?: string;
    leftBorderColor?: string;
  } = {}
): string {
  const pPr: string[] = [];
  if (opts.style) {
    pPr.push(`<w:pStyle w:val="${opts.style}"/>`);
  }
  if (opts.numId !== undefined) {
    const level = Math.min(Math.max(opts.ilvl ?? 0, 0), 8);
    pPr.push(
      `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${opts.numId}"/></w:numPr>`
    );
  } else if (opts.indentLeft && opts.indentLeft > 0) {
    pPr.push(`<w:ind w:left="${opts.indentLeft}"/>`);
  }
  if (opts.leftBorderColor) {
    pPr.push(
      `<w:pBdr><w:left w:val="single" w:sz="24" w:space="10" w:color="${opts.leftBorderColor}"/></w:pBdr>`
    );
  }
  if (opts.shadingFill) {
    pPr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${opts.shadingFill}"/>`);
  }
  if (opts.spaceBefore !== undefined || opts.spaceAfter !== undefined) {
    const before = opts.spaceBefore !== undefined ? ` w:before="${opts.spaceBefore}"` : '';
    const after = opts.spaceAfter !== undefined ? ` w:after="${opts.spaceAfter}"` : '';
    pPr.push(`<w:spacing${before}${after}/>`);
  }

  const pPrXml = pPr.length > 0 ? `<w:pPr>${pPr.join('')}</w:pPr>` : '';
  return `<w:p>${pPrXml}${runsXml}</w:p>`;
}

function renderTableBlock(block: any, ctx: BuildContext): string {
  const rows: any[] = block?.content?.rows || [];
  if (!Array.isArray(rows) || rows.length === 0) return '';

  const colCount = Math.max(
    1,
    ...rows.map((r) => (Array.isArray(r?.cells) ? r.cells.length : 0))
  );
  const colWidth = Math.floor(9360 / colCount);

  const gridCols = Array.from({ length: colCount })
    .map(() => `<w:gridCol w:w="${colWidth}"/>`)
    .join('');

  const rowsXml = rows
    .map((row, rowIndex) => {
      const cells: any[] = Array.isArray(row?.cells) ? row.cells : [];
      const cellsXml = Array.from({ length: colCount })
        .map((_, colIdx) => {
          const cellContent = cells[colIdx];
          const runs = renderInlineContent(cellContent, ctx);
          const isHeader = rowIndex === 0;
          const cellShading = isHeader
            ? '<w:shd w:val="clear" w:color="auto" w:fill="F3F0E6"/>'
            : '';
          const pXml = buildParagraph(
            isHeader && runs
              ? runs
              : runs,
            { spaceBefore: 40, spaceAfter: 40 }
          );
          return `<w:tc><w:tcPr><w:tcW w:w="${colWidth}" w:type="dxa"/>${cellShading}<w:tcMar><w:top w:w="80" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tcMar></w:tcPr>${pXml}</w:tc>`;
        })
        .join('');
      return `<w:tr>${cellsXml}</w:tr>`;
    })
    .join('');

  return `<w:tbl><w:tblPr><w:tblW w:w="9360" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/><w:left w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/><w:right w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="E5E7EB"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="E5E7EB"/></w:tblBorders></w:tblPr><w:tblGrid>${gridCols}</w:tblGrid>${rowsXml}</w:tbl>`;
}

function renderBlocks(blocks: any[], ctx: BuildContext, depth = 0): string {
  if (!Array.isArray(blocks) || blocks.length === 0) return '';

  const parts: string[] = [];

  for (const block of blocks) {
    if (!block || typeof block !== 'object') continue;
    const type = block.type;
    const indent = depth * 360;

    if (type === 'heading') {
      const level = Math.min(Math.max(Number(block.props?.level) || 1, 1), 3);
      const runs = renderInlineContent(block.content, ctx);
      parts.push(buildParagraph(runs, { style: `Heading${level}` }));
    } else if (type === 'bulletListItem') {
      const runs = renderInlineContent(block.content, ctx);
      parts.push(
        buildParagraph(runs, {
          numId: 1,
          ilvl: depth,
          spaceBefore: 40,
          spaceAfter: 60,
        })
      );
    } else if (type === 'numberedListItem') {
      const runs = renderInlineContent(block.content, ctx);
      parts.push(
        buildParagraph(runs, {
          numId: 2,
          ilvl: depth,
          spaceBefore: 40,
          spaceAfter: 60,
        })
      );
    } else if (type === 'checkListItem') {
      const checked = Boolean(block.props?.checked);
      const prefix = renderTextRun(checked ? '☑ ' : '☐ ', { bold: true });
      const runs = renderInlineContent(block.content, ctx);
      parts.push(
        buildParagraph(prefix + runs, {
          indentLeft: indent + 240,
          spaceBefore: 40,
          spaceAfter: 60,
        })
      );
    } else if (type === 'callout') {
      const icon = block.props?.icon || '💡';
      const prefix = renderTextRun(`${icon} `, { bold: true });
      const runs = renderInlineContent(block.content, ctx);
      parts.push(
        buildParagraph(prefix + runs, {
          indentLeft: indent + 200,
          shadingFill: 'FAF6EC',
          leftBorderColor: 'D97706',
          spaceBefore: 120,
          spaceAfter: 120,
        })
      );
    } else if (type === 'math') {
      const formula = block.props?.formula || '';
      const runs = renderTextRun(formula, { code: true });
      parts.push(
        buildParagraph(runs, {
          indentLeft: indent + 200,
          shadingFill: 'F3F4F6',
          leftBorderColor: '6366F1',
          spaceBefore: 100,
          spaceAfter: 100,
        })
      );
    } else if (type === 'codeBlock') {
      const runs = renderInlineContent(block.content, ctx);
      parts.push(
        buildParagraph(runs, {
          indentLeft: indent + 160,
          shadingFill: 'F3F4F6',
          spaceBefore: 100,
          spaceAfter: 100,
        })
      );
    } else if (type === 'table') {
      parts.push(renderTableBlock(block, ctx));
      parts.push(buildParagraph('', { spaceBefore: 0, spaceAfter: 80 }));
    } else if (type === 'image') {
      const caption = block.props?.caption || block.props?.name || block.props?.url || 'Hình ảnh';
      const runs = renderTextRun(`[Hình ảnh: ${caption}]`, { italic: true, textColor: 'gray' });
      parts.push(buildParagraph(runs, { indentLeft: indent, spaceBefore: 60, spaceAfter: 80 }));
    } else {
      // Default: paragraph or any text-bearing block
      const runs = renderInlineContent(block.content, ctx);
      parts.push(
        buildParagraph(runs, {
          indentLeft: indent,
          spaceBefore: 40,
          spaceAfter: 100,
        })
      );
    }

    if (Array.isArray(block.children) && block.children.length > 0) {
      parts.push(renderBlocks(block.children, ctx, depth + 1));
    }
  }

  return parts.join('');
}

// ============================================================================
// OOXML Static Part Templates
// ============================================================================

const CONTENT_TYPES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
</Types>`;

const ROOT_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>
        <w:sz w:val="22"/>
        <w:szCs w:val="22"/>
        <w:color w:val="1F2937"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr>
        <w:spacing w:after="120" w:line="276" w:lineRule="auto"/>
      </w:pPr>
    </w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Title">
    <w:name w:val="Title"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:spacing w:before="0" w:after="160"/></w:pPr>
    <w:rPr>
      <w:b/>
      <w:sz w:val="48"/>
      <w:szCs w:val="48"/>
      <w:color w:val="111827"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:keepNext/><w:spacing w:before="280" w:after="120"/></w:pPr>
    <w:rPr>
      <w:b/>
      <w:sz w:val="36"/>
      <w:szCs w:val="36"/>
      <w:color w:val="111827"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:keepNext/><w:spacing w:before="220" w:after="100"/></w:pPr>
    <w:rPr>
      <w:b/>
      <w:sz w:val="30"/>
      <w:szCs w:val="30"/>
      <w:color w:val="1F2937"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading3">
    <w:name w:val="heading 3"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:keepNext/><w:spacing w:before="180" w:after="80"/></w:pPr>
    <w:rPr>
      <w:b/>
      <w:sz w:val="26"/>
      <w:szCs w:val="26"/>
      <w:color w:val="374151"/>
    </w:rPr>
  </w:style>
</w:styles>`;

const NUMBERING_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:abstractNum w:abstractNumId="0">
    <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl>
    <w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="◦"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="1440" w:hanging="360"/></w:pPr></w:lvl>
    <w:lvl w:ilvl="2"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="▪"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="2160" w:hanging="360"/></w:pPr></w:lvl>
  </w:abstractNum>
  <w:abstractNum w:abstractNumId="1">
    <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl>
    <w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="%2."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="1440" w:hanging="360"/></w:pPr></w:lvl>
    <w:lvl w:ilvl="2"><w:start w:val="1"/><w:numFmt w:val="lowerRoman"/><w:lvlText w:val="%3."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="2160" w:hanging="360"/></w:pPr></w:lvl>
  </w:abstractNum>
  <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
  <w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
</w:numbering>`;

function buildDocumentRelsXml(links: RelLink[]): string {
  const linkRels = links
    .map(
      (l) =>
        `  <Relationship Id="${l.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${escapeXml(l.url)}" TargetMode="External"/>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>
${linkRels}
</Relationships>`;
}

// ============================================================================
// Tiptap 3 JSON -> OOXML Conversion
// ============================================================================

function renderTiptapInline(nodes: any[] | undefined, ctx: BuildContext): string {
  if (!Array.isArray(nodes) || nodes.length === 0) return '';
  return nodes
    .map((node: any) => {
      if (!node || typeof node !== 'object') return '';
      if (node.type === 'hardBreak') return '<w:r><w:br/></w:r>';
      if (node.type === 'inlineMath') {
        return renderTextRun(String(node.attrs?.latex || ''), { code: true });
      }
      if (node.type !== 'text') {
        return renderTiptapInline(node.content, ctx);
      }

      const styles: Record<string, any> = {};
      let linkHref = '';
      const marks: any[] = Array.isArray(node.marks) ? node.marks : [];
      for (const m of marks) {
        if (m.type === 'bold') styles.bold = true;
        else if (m.type === 'italic') styles.italic = true;
        else if (m.type === 'underline') styles.underline = true;
        else if (m.type === 'strike') styles.strike = true;
        else if (m.type === 'code') styles.code = true;
        else if (m.type === 'link' && typeof m.attrs?.href === 'string') {
          linkHref = m.attrs.href.trim();
        }
      }

      if (linkHref && /^https?:\/\//i.test(linkHref)) {
        const rId = registerLink(ctx, linkHref);
        const run = renderTextRun(node.text ?? '', {
          ...styles,
          underline: true,
          textColor: 'blue',
        });
        return `<w:hyperlink r:id="${rId}">${run}</w:hyperlink>`;
      }
      return renderTextRun(node.text ?? '', styles);
    })
    .join('');
}

function renderTiptapTable(node: any, ctx: BuildContext): string {
  const rows: any[] = Array.isArray(node?.content) ? node.content : [];
  if (rows.length === 0) return '';

  const colCount = Math.max(
    1,
    ...rows.map((r) => (Array.isArray(r?.content) ? r.content.length : 0))
  );
  const colWidth = Math.floor(9360 / colCount);
  const gridCols = Array.from({ length: colCount })
    .map(() => `<w:gridCol w:w="${colWidth}"/>`)
    .join('');

  const rowsXml = rows
    .map((row, rowIndex) => {
      const cells: any[] = Array.isArray(row?.content) ? row.content : [];
      const cellsXml = Array.from({ length: colCount })
        .map((_, colIdx) => {
          const cell = cells[colIdx];
          const isHeader = cell?.type === 'tableHeader' || rowIndex === 0;
          const cellShading = isHeader
            ? '<w:shd w:val="clear" w:color="auto" w:fill="F3F0E6"/>'
            : '';
          const innerXml = Array.isArray(cell?.content)
            ? renderTiptapBlocks(cell.content, ctx, 0)
            : buildParagraph('');
          return `<w:tc><w:tcPr><w:tcW w:w="${colWidth}" w:type="dxa"/>${cellShading}<w:tcMar><w:top w:w="80" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tcMar></w:tcPr>${innerXml || buildParagraph('')}</w:tc>`;
        })
        .join('');
      return `<w:tr>${cellsXml}</w:tr>`;
    })
    .join('');

  return `<w:tbl><w:tblPr><w:tblW w:w="9360" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/><w:left w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/><w:right w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="E5E7EB"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="E5E7EB"/></w:tblBorders></w:tblPr><w:tblGrid>${gridCols}</w:tblGrid>${rowsXml}</w:tbl>`;
}

function renderTiptapBlocks(nodes: any[] | undefined, ctx: BuildContext, depth = 0): string {
  if (!Array.isArray(nodes) || nodes.length === 0) return '';
  const parts: string[] = [];
  const indent = depth * 360;

  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    switch (node.type) {
      case 'heading': {
        const level = Math.min(Math.max(Number(node.attrs?.level) || 1, 1), 3);
        parts.push(
          buildParagraph(renderTiptapInline(node.content, ctx), {
            style: `Heading${level}`,
          })
        );
        break;
      }
      case 'paragraph': {
        parts.push(
          buildParagraph(renderTiptapInline(node.content, ctx), {
            indentLeft: indent,
            spaceBefore: 40,
            spaceAfter: 100,
          })
        );
        break;
      }
      case 'bulletList': {
        for (const li of node.content || []) {
          const children: any[] = Array.isArray(li?.content) ? li.content : [];
          children.forEach((child, idx) => {
            if (child.type === 'paragraph' && idx === 0) {
              parts.push(
                buildParagraph(renderTiptapInline(child.content, ctx), {
                  numId: 1,
                  ilvl: depth,
                  spaceBefore: 40,
                  spaceAfter: 60,
                })
              );
            } else {
              parts.push(renderTiptapBlocks([child], ctx, depth + 1));
            }
          });
        }
        break;
      }
      case 'orderedList': {
        for (const li of node.content || []) {
          const children: any[] = Array.isArray(li?.content) ? li.content : [];
          children.forEach((child, idx) => {
            if (child.type === 'paragraph' && idx === 0) {
              parts.push(
                buildParagraph(renderTiptapInline(child.content, ctx), {
                  numId: 2,
                  ilvl: depth,
                  spaceBefore: 40,
                  spaceAfter: 60,
                })
              );
            } else {
              parts.push(renderTiptapBlocks([child], ctx, depth + 1));
            }
          });
        }
        break;
      }
      case 'taskList': {
        for (const ti of node.content || []) {
          const checked = Boolean(ti?.attrs?.checked);
          const prefix = renderTextRun(checked ? '☑ ' : '☐ ', { bold: true });
          const firstP = (ti?.content || []).find((c: any) => c.type === 'paragraph');
          parts.push(
            buildParagraph(prefix + renderTiptapInline(firstP?.content, ctx), {
              indentLeft: indent + 240,
              spaceBefore: 40,
              spaceAfter: 60,
            })
          );
        }
        break;
      }
      case 'blockquote': {
        const innerRuns = (node.content || [])
          .map((c: any) => renderTiptapInline(c.content, ctx))
          .join('<w:r><w:br/></w:r>');
        parts.push(
          buildParagraph(innerRuns, {
            indentLeft: indent + 200,
            leftBorderColor: '2563EB',
            shadingFill: 'F8FAFC',
            spaceBefore: 100,
            spaceAfter: 100,
          })
        );
        break;
      }
      case 'callout': {
        const icon = String(node.attrs?.icon || '💡');
        const prefix = renderTextRun(`${icon} `, { bold: true });
        const innerRuns = (node.content || [])
          .map((c: any) => renderTiptapInline(c.content, ctx))
          .join('<w:r><w:br/></w:r>');
        parts.push(
          buildParagraph(prefix + innerRuns, {
            indentLeft: indent + 200,
            shadingFill: 'FAF6EC',
            leftBorderColor: '0D9488',
            spaceBefore: 120,
            spaceAfter: 120,
          })
        );
        break;
      }
      case 'details': {
        const summary = (node.content || []).find((c: any) => c.type === 'detailsSummary');
        const content = (node.content || []).find((c: any) => c.type === 'detailsContent');
        parts.push(
          buildParagraph(
            renderTextRun('▸ ', { bold: true }) + renderTiptapInline(summary?.content, ctx),
            {
              indentLeft: indent + 120,
              shadingFill: 'F3F4F6',
              spaceBefore: 100,
              spaceAfter: 60,
            }
          )
        );
        if (content?.content) {
          parts.push(renderTiptapBlocks(content.content, ctx, depth + 1));
        }
        break;
      }
      case 'codeBlock': {
        const codeText = (node.content || []).map((c: any) => c.text || '').join('');
        parts.push(
          buildParagraph(renderTextRun(codeText, { code: true }), {
            indentLeft: indent + 160,
            shadingFill: 'F3F4F6',
            spaceBefore: 100,
            spaceAfter: 100,
          })
        );
        break;
      }
      case 'blockMath': {
        const latex = String(node.attrs?.latex || '');
        parts.push(
          buildParagraph(renderTextRun(latex, { code: true }), {
            indentLeft: indent + 200,
            shadingFill: 'F3F4F6',
            leftBorderColor: '6366F1',
            spaceBefore: 100,
            spaceAfter: 100,
          })
        );
        break;
      }
      case 'table': {
        parts.push(renderTiptapTable(node, ctx));
        parts.push(buildParagraph('', { spaceBefore: 0, spaceAfter: 80 }));
        break;
      }
      case 'flashcard': {
        const label = String(node.attrs?.label || 'Ôn tập');
        const front = String(node.attrs?.front || '');
        const back = String(node.attrs?.back || '');
        parts.push(
          buildParagraph(
            renderTextRun(`🃏 Flashcard (${label}) — Q: `, { bold: true }) +
              renderTextRun(front) +
              '<w:r><w:br/></w:r>' +
              renderTextRun('A: ', { bold: true }) +
              renderTextRun(back),
            {
              indentLeft: indent + 200,
              shadingFill: 'EFF6FF',
              leftBorderColor: '2563EB',
              spaceBefore: 100,
              spaceAfter: 100,
            }
          )
        );
        break;
      }
      case 'mermaidDiagram': {
        const code = String(node.attrs?.code || '');
        parts.push(
          buildParagraph(
            renderTextRun('[Sơ đồ Mermaid]\n', { bold: true, textColor: 'gray' }) +
              renderTextRun(code, { code: true }),
            {
              indentLeft: indent + 160,
              shadingFill: 'F3F4F6',
              spaceBefore: 100,
              spaceAfter: 100,
            }
          )
        );
        break;
      }
      case 'image': {
        const alt = String(node.attrs?.alt || node.attrs?.src || 'Hình ảnh');
        parts.push(
          buildParagraph(
            renderTextRun(`[Hình ảnh: ${alt}]`, { italic: true, textColor: 'gray' }),
            { indentLeft: indent, spaceBefore: 60, spaceAfter: 80 }
          )
        );
        break;
      }
      case 'horizontalRule': {
        parts.push(
          buildParagraph(renderTextRun('────────────────────', { textColor: 'gray' }), {
            spaceBefore: 80,
            spaceAfter: 80,
          })
        );
        break;
      }
      default: {
        if (Array.isArray(node.content)) {
          parts.push(renderTiptapBlocks(node.content, ctx, depth));
        }
        break;
      }
    }
  }

  return parts.join('');
}

export function buildDocxBytes(
  page: Page,
  overrideTitle?: string,
  overrideDocJson?: TiptapDocJson
): Uint8Array {
  const ctx: BuildContext = { links: [] };
  const title = (overrideTitle ?? page.title ?? '').trim() || 'Không tiêu đề';

  const bodyParts: string[] = [];

  // Title
  bodyParts.push(buildParagraph(renderTextRun(title), { style: 'Title' }));

  // Metadata (tags + date)
  const metaPieces: string[] = [];
  if (Array.isArray(page.tags) && page.tags.length > 0) {
    metaPieces.push(`Tags: ${page.tags.map((t) => `#${t}`).join(', ')}`);
  }
  const updatedStr = new Date(page.updatedAt || Date.now()).toLocaleDateString('vi-VN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  metaPieces.push(`Cập nhật: ${updatedStr}`);
  bodyParts.push(
    buildParagraph(
      renderTextRun(metaPieces.join('  •  '), { italic: true, textColor: 'gray' }),
      { spaceBefore: 0, spaceAfter: 240 }
    )
  );

  // Content blocks (ưu tiên Tiptap JSON, tương thích ngược BlockNote cũ)
  const tiptapDoc =
    overrideDocJson ??
    (page.docJson && page.docJson.type === 'doc' ? page.docJson : null);
  const contentXml = tiptapDoc
    ? renderTiptapBlocks(tiptapDoc.content, ctx, 0)
    : renderBlocks(page.content || [], ctx, 0);
  if (contentXml) {
    bodyParts.push(contentXml);
  } else {
    bodyParts.push(buildParagraph(''));
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${bodyParts.join('\n    ')}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const entries: ZipEntry[] = [
    { name: '[Content_Types].xml', data: UTF8_ENCODER.encode(CONTENT_TYPES_XML) },
    { name: '_rels/.rels', data: UTF8_ENCODER.encode(ROOT_RELS_XML) },
    { name: 'word/document.xml', data: UTF8_ENCODER.encode(documentXml) },
    {
      name: 'word/_rels/document.xml.rels',
      data: UTF8_ENCODER.encode(buildDocumentRelsXml(ctx.links)),
    },
    { name: 'word/styles.xml', data: UTF8_ENCODER.encode(STYLES_XML) },
    { name: 'word/numbering.xml', data: UTF8_ENCODER.encode(NUMBERING_XML) },
  ];

  return buildZip(entries);
}

function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'tai-lieu';
}

export function exportPageToDocx(
  page: Page,
  overrideTitle?: string,
  overrideDocJson?: TiptapDocJson
): void {
  const bytes = buildDocxBytes(page, overrideTitle, overrideDocJson);
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeFilename(overrideTitle ?? page.title)}.docx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

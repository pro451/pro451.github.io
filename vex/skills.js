/* Vex built-in skills by Veltrix Solutions — original, no libraries.
   Makes real PDF / Word (.docx) / PowerPoint (.pptx) files in the browser,
   so they work live and on the pendrive, offline. */
(function (root) {
"use strict";
const enc = new TextEncoder();
const escXml = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]));
const slug = s => (String(s || "vex-file").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "vex-file").slice(0, 60);
const THEMES = {
  beige: {bg:"F3EAD8", ink:"1E1B14", accent:"B7791F", soft:"E7DCC3"},
  dark:  {bg:"171717", ink:"F2F2F2", accent:"10A37F", soft:"2A2A2A"},
  teal:  {bg:"0B3B39", ink:"EFFFFB", accent:"2DD4BF", soft:"114F4B"},
  coral: {bg:"FFF1E8", ink:"33180D", accent:"E4572E", soft:"FFE0CF"}
};
const theme = n => THEMES[n] || THEMES.beige;

/* ---------- tiny ZIP writer (store only) for .docx / .pptx ---------- */
const CRC_TABLE = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(bytes) { let c = 0xFFFFFFFF;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function zip(files) { // files: [{name, data:Uint8Array|string}]
  const chunks = [], central = []; let offset = 0;
  const u16 = v => new Uint8Array([v & 255, (v >> 8) & 255]);
  const u32 = v => new Uint8Array([v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255]);
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = typeof f.data === "string" ? enc.encode(f.data) : f.data;
    const crc = crc32(data);
    const local = [u32(0x04034b50), u16(20), u16(0x800), u16(0), u16(0), u16(0x21),
      u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0), name, data];
    const localLen = local.reduce((a, c) => a + c.length, 0);
    chunks.push(...local);
    central.push(u32(0x02014b50), u16(20), u16(20), u16(0x800), u16(0), u16(0), u16(0x21),
      u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0), u16(0),
      u16(0), u16(0), u32(0), u32(offset), name);
    offset += localLen;
  }
  const centralLen = central.reduce((a, c) => a + c.length, 0);
  chunks.push(...central, u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length),
    u32(centralLen), u32(offset), u16(0));
  const out = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0));
  let p = 0; for (const c of chunks) { out.set(c, p); p += c.length; }
  return out;
}

/* ---------- PDF ---------- */
function pdfText(s) {
  return String(s ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-")
    .replace(/•/g, "-").replace(/[^\x20-\x7E]/g, "?")
    .replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}
function wrap(line, width) {
  const words = String(line).split(/\s+/).filter(Boolean); const out = []; let cur = "";
  for (const w of words) { if ((cur + " " + w).trim().length > width && cur) { out.push(cur); cur = w; }
    else cur = (cur + " " + w).trim(); }
  if (cur) out.push(cur); return out.length ? out : [""];
}
function makePDF(title, body, themeName) {
  const t = theme(themeName);
  const rgb = h => [0, 2, 4].map(i => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3)).join(" ");
  const lines = [];
  for (const raw of String(body || "").split(/\n/)) {
    if (/^#\s+/.test(raw)) lines.push({text: raw.replace(/^#\s+/, ""), head: true});
    else if (/^\s*[-*]\s+/.test(raw)) wrap(raw.replace(/^\s*[-*]\s+/, ""), 82).forEach((l, i) =>
      lines.push({text: (i ? "    " : "-  ") + l}));
    else if (!raw.trim()) lines.push({text: ""});
    else wrap(raw, 88).forEach(l => lines.push({text: l}));
  }
  const perPage = 40, pages = [];
  for (let i = 0; i < Math.max(1, Math.ceil(lines.length / perPage)); i++)
    pages.push(lines.slice(i * perPage, (i + 1) * perPage));
  const objects = []; // 1 catalog, 2 pages, 3 font, then per page: page, content
  const pageIds = pages.map((_, i) => 4 + i * 2);
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map(id => id + " 0 R").join(" ")}] /Count ${pages.length} >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  pages.forEach((pageLines, pi) => {
    let s = `${rgb(t.bg)} rg 0 0 612 792 re f\n${rgb(t.accent)} rg 0 752 612 40 re f\n`;
    s += `BT ${rgb(t.ink)} rg /F1 20 Tf 48 762 Td (${pdfText(pi ? title + " (cont.)" : title).slice(0, 58)}) Tj ET\n`;
    let y = 712;
    for (const l of pageLines) {
      if (l.text) s += `BT ${rgb(t.ink)} rg /F1 ${l.head ? 15 : 11.5} Tf 48 ${y} Td (${pdfText(l.text)}) Tj ET\n`;
      y -= l.head ? 24 : 17;
    }
    s += `BT ${rgb(t.accent)} rg /F1 9 Tf 48 36 Td (Made with Vex by Veltrix Solutions - page ${pi + 1}/${pages.length}) Tj ET\n`;
    objects[pageIds[pi]] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${pageIds[pi] + 1} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`;
    objects[pageIds[pi] + 1] = `<< /Length ${enc.encode(s).length} >>\nstream\n${s}endstream`;
  });
  let pdf = "%PDF-1.4\n"; const offsets = [0];
  for (let i = 1; i < objects.length; i++) { offsets[i] = enc.encode(pdf).length;
    pdf += `${i} 0 obj\n${objects[i]}\nendobj\n`; }
  const xref = enc.encode(pdf).length;
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objects.length; i++) pdf += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return enc.encode(pdf);
}

/* ---------- Word (.docx) ---------- */
function makeDOCX(title, body, themeName) {
  const t = theme(themeName);
  const para = (text, size, bold, color, after) =>
    `<w:p><w:pPr><w:spacing w:after="${after}"/></w:pPr><w:r><w:rPr>` +
    (bold ? "<w:b/>" : "") + `<w:sz w:val="${size}"/><w:color w:val="${color}"/>` +
    `<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/></w:rPr><w:t xml:space="preserve">${escXml(text)}</w:t></w:r></w:p>`;
  let paras = para(title, 44, true, t.ink, 240);
  for (const raw of String(body || "").split(/\n/)) {
    if (/^#\s+/.test(raw)) paras += para(raw.replace(/^#\s+/, ""), 30, true, t.accent, 140);
    else if (/^\s*[-*]\s+/.test(raw)) paras += para("•  " + raw.replace(/^\s*[-*]\s+/, ""), 24, false, t.ink, 80);
    else if (raw.trim()) paras += para(raw, 24, false, t.ink, 120);
  }
  paras += para("Made with Vex by Veltrix Solutions", 18, false, t.accent, 0);
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paras}
<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1080" w:bottom="1080" w:left="1080" w:right="1080"/></w:sectPr>
</w:body></w:document>`;
  return zip([
    {name: "[Content_Types].xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`},
    {name: "_rels/.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`},
    {name: "word/document.xml", data: document}
  ]);
}

/* ---------- PowerPoint (.pptx) ---------- */
function parseSlides(title, body) {
  const chunks = String(body || "").split(/\n\s*---\s*\n|\n(?=#\s+)/).map(s => s.trim()).filter(Boolean);
  const slides = [{title: title || "Untitled", body: "Made with Vex by Veltrix Solutions"}];
  for (const c of chunks) {
    const lines = c.split(/\n/).map(l => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    const head = lines[0].replace(/^#\s+/, "");
    const rest = lines.slice(1).map(l => l.replace(/^[-*]\s+/, ""));
    slides.push(rest.length ? {title: head, body: rest.join("\n")}
                             : {title: head, body: ""});
  }
  if (slides.length === 1) slides.push({title: "Thank you", body: "Questions?"});
  return slides;
}
function slideXml(slide, t, first) {
  const txBox = (x, y, cx, cy, text, size, bold, color) =>
    `<p:sp><p:nvSpPr><p:cNvPr id="${Math.floor(Math.random() * 1e6) + 2}" name="TextBox"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
    `<p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>` +
    `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr wrap="square"><a:normAutofit/></a:bodyPr><a:lstStyle/>` +
    String(text).split(/\n/).map(l =>
      `<a:p><a:pPr algn="l"><a:lnSpc><a:spcPct val="115000"/></a:lnSpc></a:pPr><a:r><a:rPr lang="en" sz="${size}"${bold ? ' b="1"' : ""}>` +
      `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="Calibri"/></a:rPr>` +
      `<a:t>${escXml(l)}</a:t></a:r></a:p>`).join("") + `</p:txBody></p:sp>`;
  const bullets = slide.body ? slide.body.split(/\n/).map(l => "•  " + l).join("\n") : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
<p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="${t.bg}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
${txBox(685800, first ? 2286000 : 685800, 10820400, 1371600, slide.title, first ? 4400 : 3600, true, t.ink)}
${bullets ? txBox(685800, first ? 3657600 : 2286000, 10820400, 3657600, bullets, 2200, false, t.ink) : ""}
${txBox(685800, 6309360, 10820400, 365760, "VEX · VELTRIX SOLUTIONS", 1100, true, t.accent)}
</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
}
function makePPTX(title, body, themeName) {
  const t = theme(themeName), slides = parseSlides(title, body);
  const rels = (items) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items}</Relationships>`;
  const rel = (id, type, target) =>
    `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`;
  const files = [
    {name: "[Content_Types].xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
${slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join("")}</Types>`},
    {name: "_rels/.rels", data: rels(rel("rId1", "officeDocument", "ppt/presentation.xml"))},
    {name: "ppt/presentation.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
<p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join("")}</p:sldIdLst>
<p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`},
    {name: "ppt/_rels/presentation.xml.rels", data: rels(
      rel("rId1", "slideMaster", "slideMasters/slideMaster1.xml") +
      slides.map((_, i) => rel("rId" + (i + 2), "slide", `slides/slide${i + 1}.xml`)).join("") +
      rel("rId" + (slides.length + 2), "theme", "theme/theme1.xml"))},
    {name: "ppt/slideMasters/slideMaster1.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>
<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
<p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`},
    {name: "ppt/slideMasters/_rels/slideMaster1.xml.rels", data: rels(
      rel("rId1", "slideLayout", "../slideLayouts/slideLayout1.xml") +
      rel("rId2", "theme", "../theme/theme1.xml"))},
    {name: "ppt/slideLayouts/slideLayout1.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank">
<p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>
<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`},
    {name: "ppt/slideLayouts/_rels/slideLayout1.xml.rels", data: rels(
      rel("rId1", "slideMaster", "../slideMasters/slideMaster1.xml"))},
    {name: "ppt/theme/theme1.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Vex">
<a:themeElements><a:clrScheme name="Vex">
<a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1>
<a:dk2><a:srgbClr val="1E1B14"/></a:dk2><a:lt2><a:srgbClr val="F3EAD8"/></a:lt2>
<a:accent1><a:srgbClr val="${t.accent}"/></a:accent1><a:accent2><a:srgbClr val="10A37F"/></a:accent2>
<a:accent3><a:srgbClr val="E4572E"/></a:accent3><a:accent4><a:srgbClr val="7AB8FF"/></a:accent4>
<a:accent5><a:srgbClr val="9BE15D"/></a:accent5><a:accent6><a:srgbClr val="C4A7FF"/></a:accent6>
<a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme>
<a:fontScheme name="Vex"><a:majorFont><a:latin typeface="Calibri"/></a:majorFont>
<a:minorFont><a:latin typeface="Calibri"/></a:minorFont></a:fontScheme>
<a:fmtScheme name="Vex"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
<a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>
<a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>
<a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>
<a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>
<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle>
<a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>
<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
<a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>
</a:fmtScheme></a:themeElements></a:theme>`}
  ];
  slides.forEach((s, i) => {
    files.push({name: `ppt/slides/slide${i + 1}.xml`, data: slideXml(s, t, i === 0)});
    files.push({name: `ppt/slides/_rels/slide${i + 1}.xml.rels`, data: rels(
      rel("rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"))});
  });
  return zip(files);
}

const api = {makePDF, makeDOCX, makePPTX, parseSlides, slug, THEMES, zip, crc32};
if (typeof module !== "undefined" && module.exports) module.exports = api;
root.VexSkills = api;
})(typeof window !== "undefined" ? window : globalThis);

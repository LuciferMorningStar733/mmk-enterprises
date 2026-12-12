'use strict';
// Lightweight zero-dependency A4 PDF 1.4 generator for MMK Quotations & Delivery Slips.
window.MMKQuotePDF = (function () {
  const esc = (s) =>
    String(s ?? '')
      .replace(/[^\x20-\x7E]/g, (ch) => (ch === '\u20B9' ? 'Rs. ' : ch === '\u2014' || ch === '\u2013' ? '-' : ' '))
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');

  const fmtRs = (paise) => {
    const r = Math.round(Number(paise || 0)) / 100;
    return 'Rs. ' + r.toLocaleString('en-IN', { minimumFractionDigits: r % 1 ? 2 : 0, maximumFractionDigits: 2 });
  };

  function wrap(text, maxChars) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    for (const w of words) {
      if ((cur + ' ' + w).trim().length > maxChars) {
        if (cur) lines.push(cur);
        cur = w.slice(0, maxChars);
      } else {
        cur = cur ? cur + ' ' + w : w;
      }
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [''];
  }

  function buildPdfBlob(cfg) {
    const W = 595.28, H = 841.89, M = 36;
    const pages = [];
    let ops = [];
    let y = H - M;

    const pushPage = () => {
      pages.push(ops.join('\n'));
      ops = [];
      y = H - M;
    };
    const ensure = (need) => {
      if (y - need < M + 28) pushPage();
    };
    const txt = (x, yy, str, size = 10, bold = false, rgb = '0.11 0.11 0.12', align = 'left') => {
      const s = esc(str);
      const font = bold ? '/F2' : '/F1';
      let drawX = x;
      if (align === 'right') drawX = x - s.length * size * 0.5;
      ops.push(`BT ${rgb} rg ${font} ${size} Tf 1 0 0 1 ${drawX.toFixed(1)} ${yy.toFixed(1)} Tm (${s}) Tj ET`);
    };
    const rect = (x, yy, w, h, fillRgb, strokeRgb) => {
      let cmd = `${x.toFixed(1)} ${yy.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re `;
      if (fillRgb && strokeRgb) cmd = `${fillRgb} rg ${strokeRgb} RG 0.8 w ${cmd}B`;
      else if (fillRgb) cmd = `${fillRgb} rg ${cmd}f`;
      else cmd = `${strokeRgb} RG 0.8 w ${cmd}S`;
      ops.push(cmd);
    };
    const line = (x1, y1, x2, y2, rgb = '0.85 0.85 0.88', w = 0.7) => {
      ops.push(`${rgb} RG ${w} w ${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S`);
    };

    // Header banner
    rect(M, y - 58, W - M * 2, 58, '0.04 0.04 0.05');
    // Mini MK tile + blue bolt
    rect(M + 12, y - 47, 36, 36, '0.12 0.14 0.18');
    txt(M + 20, y - 34, 'MK', 13, true, '1 1 1');
    line(M + 18, y - 42, M + 42, y - 16, '0.16 0.59 1', 2.2);

    txt(M + 58, y - 24, 'MMK ENTERPRISES', 15, true, '1 1 1');
    txt(M + 58, y - 38, cfg.tagline || 'ARCHITECTURAL ELECTRICALS & LIGHTING', 7.5, false, '0.65 0.67 0.72');
    if (cfg.shopContact) txt(M + 58, y - 50, cfg.shopContact.slice(0, 72), 7.5, false, '0.75 0.77 0.8');

    const tag = cfg.deliveryOnly ? 'DELIVERY SLIP - NOT A TAX INVOICE' : 'ESTIMATE - NOT A TAX INVOICE';
    txt(W - M - 12, y - 22, tag, 7.5, true, '0.35 0.68 1', 'right');
    txt(W - M - 12, y - 36, `${cfg.quoteNumber} (${cfg.version})`, 11, true, '1 1 1', 'right');
    txt(W - M - 12, y - 49, `Date: ${cfg.date}${cfg.validUntil && !cfg.deliveryOnly ? ' | Valid: ' + cfg.validUntil : ''}`, 7.5, false, '0.75 0.77 0.8', 'right');
    y -= 72;

    // Client / Party block
    rect(M, y - 48, W - M * 2, 48, '0.96 0.96 0.97', '0.88 0.88 0.9');
    txt(M + 10, y - 15, cfg.deliveryOnly ? 'DELIVER TO' : 'PREPARED FOR', 7.5, true, '0.43 0.43 0.45');
    txt(M + 10, y - 28, cfg.customerName || 'Valued Client', 10.5, true);
    txt(M + 10, y - 40, [cfg.customerPhone, cfg.partyArea].filter(Boolean).join(' | ') || '-', 8.5, false, '0.35 0.35 0.38');

    txt(W / 2 + 10, y - 15, cfg.deliveryOnly ? 'DISPATCH DETAILS' : 'PROJECT / SITE', 7.5, true, '0.43 0.43 0.45');
    txt(W / 2 + 10, y - 28, cfg.projectName || 'Electrical & Lighting Supply', 10, true);
    txt(W / 2 + 10, y - 40, cfg.transportNote ? `Transport: ${cfg.transportNote}` : `Status: ${cfg.status || 'DRAFT'}`, 8.5, false, '0.35 0.35 0.38');
    y -= 62;

    // Table header
    const drawTableHead = () => {
      rect(M, y - 20, W - M * 2, 20, '0.07 0.08 0.1');
      txt(M + 8, y - 13, '#', 8, true, '1 1 1');
      txt(M + 28, y - 13, 'ITEM & SPECIFICATION', 8, true, '1 1 1');
      txt(cfg.deliveryOnly ? W - M - 12 : 345, y - 13, 'QTY', 8, true, '1 1 1', 'right');
      if (!cfg.deliveryOnly) {
        if (cfg.showMrp) txt(415, y - 13, 'MRP', 8, true, '1 1 1', 'right');
        txt(485, y - 13, 'RATE', 8, true, '1 1 1', 'right');
        txt(W - M - 8, y - 13, 'AMOUNT', 8, true, '1 1 1', 'right');
      }
      y -= 24;
    };
    drawTableHead();

    // Grouped items
    const groups = [];
    for (const it of cfg.items) {
      const sec = (it.section || 'General').trim() || 'General';
      let g = groups.find((x) => x.sec === sec);
      if (!g) {
        g = { sec, rows: [] };
        groups.push(g);
      }
      g.rows.push(it);
    }

    let idx = 0;
    for (const g of groups) {
      ensure(38);
      if (y === H - M) drawTableHead();
      rect(M, y - 16, W - M * 2, 16, '0.94 0.95 0.97');
      txt(M + 8, y - 11, g.sec.toUpperCase(), 8, true, '0.15 0.22 0.35');
      y -= 20;

      for (const it of g.rows) {
        idx++;
        const nameLines = wrap(it.name + (it.sku ? ` (${it.sku})` : ''), cfg.deliveryOnly ? 68 : 42);
        const rowH = Math.max(18, nameLines.length * 11 + 6);
        ensure(rowH + 6);
        if (y === H - M) drawTableHead();

        txt(M + 8, y - 11, String(idx), 8.5, false, '0.4 0.4 0.45');
        nameLines.forEach((ln, li) => txt(M + 28, y - 11 - li * 11, ln, 8.8, li === 0));
        const qtyStr = `${Number(it.qty) || 1} ${it.unit || 'Nos'}`;
        txt(cfg.deliveryOnly ? W - M - 12 : 345, y - 11, qtyStr, 8.8, true, '0.11 0.11 0.12', 'right');
        if (!cfg.deliveryOnly) {
          if (cfg.showMrp) txt(415, y - 11, it.mrpPaise > 0 ? fmtRs(it.mrpPaise) : '-', 8.2, false, '0.45 0.45 0.48', 'right');
          txt(485, y - 11, fmtRs(it.ratePaise), 8.8, false, '0.11 0.11 0.12', 'right');
          const linePaise = Math.round(Math.max(0, Number(it.qty) || 0) * Math.max(0, Number(it.ratePaise) || 0));
          txt(W - M - 8, y - 11, fmtRs(linePaise), 8.8, true, '0.04 0.04 0.05', 'right');
        }
        y -= rowH;
        line(M, y + 2, W - M, y + 2, '0.91 0.92 0.94', 0.5);
      }
    }

    // Totals & Notes
    ensure(120);
    y -= 10;
    const footTop = y;
    let ny = footTop;
    if (cfg.notes) {
      txt(M, ny, 'PROJECT NOTES', 7.5, true, '0.43 0.43 0.45');
      ny -= 12;
      for (const ln of wrap(cfg.notes, 48).slice(0, 4)) {
        txt(M, ny, ln, 8.5, false, '0.25 0.25 0.28');
        ny -= 11;
      }
      ny -= 6;
    }
    if (!cfg.deliveryOnly && cfg.terms) {
      txt(M, ny, 'TERMS & CONDITIONS', 7.5, true, '0.43 0.43 0.45');
      ny -= 12;
      for (const ln of wrap(cfg.terms, 48).slice(0, 4)) {
        txt(M, ny, ln, 8.2, false, '0.35 0.35 0.38');
        ny -= 11;
      }
    }

    if (!cfg.deliveryOnly) {
      const t = cfg.totals;
      const boxX = 345, boxW = W - M - boxX;
      const totRows = [
        ['Items Subtotal', fmtRs(t.subtotalPaise)],
      ];
      if (t.gstMode === 'add') totRows.push(['GST', `${fmtRs(t.taxPaise)} (${t.gstBps / 100}%)`]);
      else if (t.gstMode === 'inclusive') totRows.push(['GST', 'Included']);
      if (t.deliveryPaise > 0) totRows.push(['Delivery / Freight', fmtRs(t.deliveryPaise)]);
      if (t.extraDiscountPaise > 0) totRows.push(['Trade Discount / Round-off', '-' + fmtRs(t.extraDiscountPaise)]);
      const boxH = totRows.length * 14 + 34 + (cfg.showMrp && t.savingsPaise > 0 ? 15 : 0);
      rect(boxX, footTop - boxH + 10, boxW, boxH, '0.97 0.98 0.99', '0.84 0.85 0.88');
      let ty = footTop - 4;
      for (const [k, v] of totRows) {
        txt(boxX + 10, ty, k, 8.5, false, '0.3 0.3 0.34');
        txt(W - M - 10, ty, v, 8.5, false, '0.11 0.11 0.12', 'right');
        ty -= 14;
      }
      line(boxX + 10, ty + 4, W - M - 10, ty + 4, '0.1 0.1 0.12', 1);
      ty -= 9;
      txt(boxX + 10, ty, 'ESTIMATED TOTAL', 9.5, true, '0.04 0.04 0.05');
      txt(W - M - 10, ty, fmtRs(t.totalPaise), 10.5, true, '0 0.44 0.89', 'right');
      if (cfg.showMrp && t.savingsPaise > 0) {
        ty -= 14;
        txt(boxX + 10, ty, 'Total Client Savings', 8, true, '0 0.44 0.89');
        txt(W - M - 10, ty, fmtRs(t.savingsPaise), 8, true, '0 0.44 0.89', 'right');
      }
    }

    // Signature footer
    line(M, M + 22, W - M, M + 22, '0.85 0.85 0.88', 0.6);
    txt(M, M + 9, 'Prepared by MMK Enterprises', 8, false, '0.45 0.45 0.48');
    txt(W - M, M + 9, cfg.deliveryOnly ? 'Receiver Stamp & Signature' : 'Authorized Signatory', 8, false, '0.45 0.45 0.48', 'right');

    pushPage();

    // Assemble PDF 1.4 objects
    const objs = [];
    const addObj = (body) => {
      objs.push(body);
      return objs.length;
    };
    const f1 = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
    const f2 = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
    const pageIds = [];
    const pagesId = addObj(''); // placeholder
    for (const stream of pages) {
      const cId = addObj(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      const pId = addObj(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${cId} 0 R >>`);
      pageIds.push(pId);
    }
    objs[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
    const catId = addObj(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    for (let i = 0; i < objs.length; i++) {
      offsets.push(pdf.length);
      pdf += `${i + 1} 0 obj\n${objs[i]}\nendobj\n`;
    }
    const xrefPos = pdf.length;
    pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i < offsets.length; i++) {
      pdf += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    }
    pdf += `trailer\n<< /Size ${objs.length + 1} /Root ${catId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

    return new Blob([pdf], { type: 'application/pdf' });
  }

  return {
    blob(cfg) {
      return buildPdfBlob(cfg);
    },
    download(cfg) {
      const blob = buildPdfBlob(cfg);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeNum = String(cfg.quoteNumber || 'MMK-Quote').replace(/[^a-zA-Z0-9_-]+/g, '-');
      a.href = url;
      a.download = `${safeNum}${cfg.deliveryOnly ? '-DeliverySlip' : ''}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    },
  };
})();

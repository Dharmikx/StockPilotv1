async function getPdfLibs() {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  return { jsPDF, autoTable };
}

const fmtNum = (n) =>
  new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n || 0));

const fmtINR = (n) => `Rs. ${fmtNum(n)}`;
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN') : '—');

export function numberToIndianWords(amount) {
  const num = Math.round((Number(amount || 0) + Number.EPSILON) * 100) / 100;
  const rupees = Math.floor(num);
  const paise = Math.round((num - rupees) * 100);
  if (rupees === 0 && paise === 0) return 'Rupees Zero Only';

  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (n) => {
    if (n === 0) return '';
    if (n < 20) return ones[n];
    return tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : '');
  };

  const threeDigits = (n) => {
    if (n === 0) return '';
    if (n < 100) return twoDigits(n);
    return ones[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' + twoDigits(n % 100) : '');
  };

  const toWords = (n) => {
    if (n === 0) return 'Zero';
    let out = '';
    const crore = Math.floor(n / 10000000);
    n %= 10000000;
    const lakh = Math.floor(n / 100000);
    n %= 100000;
    const thousand = Math.floor(n / 1000);
    n %= 1000;
    const rest = n;
    if (crore) out += twoDigits(crore) + ' Crore ';
    if (lakh) out += twoDigits(lakh) + ' Lakh ';
    if (thousand) out += twoDigits(thousand) + ' Thousand ';
    if (rest) out += threeDigits(rest);
    return out.trim();
  };

  let str = `Rupees ${toWords(rupees)}`;
  if (paise > 0) str += ` and Paise ${twoDigits(paise)}`;
  return `${str} Only`;
}

function outputPDF(doc, filename, mode = 'download') {
  if (mode === 'print') {
    doc.autoPrint();
    const blobUrl = doc.output('bloburl');
    window.open(blobUrl, '_blank', 'noopener,noreferrer');
  } else {
    doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
  }
}

function drawCompanyBanner(doc, { company, docTitle, docSubtitle }) {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(11, 18, 32);
  doc.rect(0, 0, pageWidth, 28, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(company?.name || 'StockPilot Manufacturing ERP', 14, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const metaParts = [
    company?.address,
    company?.gstNumber ? `GSTIN: ${company.gstNumber}` : '',
    company?.phone ? `Ph: ${company.phone}` : '',
    company?.email || '',
  ].filter(Boolean);
  doc.text(metaParts.join('  |  ').slice(0, 115), 14, 19);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(212, 255, 36);
  doc.text(docTitle, pageWidth - 14, 13, { align: 'right' });

  if (docSubtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(203, 213, 225);
    doc.text(docSubtitle, pageWidth - 14, 20, { align: 'right' });
  }
  doc.setTextColor(15, 23, 42);
}

function addComputerGeneratedFooter(doc, message = 'This is a computer-generated document and does not require a physical signature.') {
  const pageCount = doc.internal.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(14, pageHeight - 16, pageWidth - 14, pageHeight - 16);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(message, 14, pageHeight - 10);
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - 14, pageHeight - 10, { align: 'right' });
  }
}

export function exportToCSV(filename, headers, rows) {
  const esc = (v) => {
    const s = String(v ?? '');
    return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const lines = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function exportToExcel(filename, sheetName, headers, rows) {
  const XLSX = await import('xlsx');
  const aoa = [headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = headers.map((h, i) => {
    const maxLen = Math.max(String(h).length, ...rows.map((r) => String(r[i] ?? '').length));
    return { wch: Math.min(42, Math.max(12, maxLen + 3)) };
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, (sheetName || 'Data').slice(0, 31));
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export async function exportTablePDF({
  filename,
  title,
  subtitle = '',
  company,
  headers,
  rows,
  orientation = 'portrait',
  mode = 'download',
  footerNote,
}) {
  const { jsPDF, autoTable } = await getPdfLibs();
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  drawCompanyBanner(doc, {
    company,
    docTitle: title.toUpperCase(),
    docSubtitle: subtitle || `Generated ${new Date().toLocaleString('en-IN')}`,
  });

  autoTable(doc, {
    startY: 34,
    head: [headers],
    body: rows.map((r) => r.map((v) => (v == null ? '—' : String(v)))),
    styles: { fontSize: 8.5, cellPadding: 2.6, textColor: [15, 23, 42] },
    headStyles: { fillColor: [37, 99, 235], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 14, right: 14, bottom: 22 },
  });

  addComputerGeneratedFooter(doc, footerNote);
  outputPDF(doc, filename, mode);
}

export async function generateTaxInvoicePDF({ voucher, company, partyLedger, mode = 'download' }) {
  const { jsPDF, autoTable } = await getPdfLibs();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const titleMap = {
    Sales: 'TAX INVOICE',
    Purchase: 'PURCHASE VOUCHER',
    'Credit Note': 'CREDIT NOTE',
    'Debit Note': 'DEBIT NOTE',
  };
  const docTitle = titleMap[voucher.voucherType] || `${voucher.voucherType.toUpperCase()} VOUCHER`;
  const copyTag = voucher.voucherType === 'Sales' ? 'ORIGINAL FOR RECIPIENT  |  ' : '';

  drawCompanyBanner(doc, {
    company,
    docTitle,
    docSubtitle: `${copyTag}No: ${voucher.voucherNumber}  |  Date: ${fmtDate(voucher.date)}`,
  });

  // Party & Invoice Info Boxes
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, 33, 94, 34, 2, 2, 'FD');
  doc.roundedRect(112, 33, pageWidth - 126, 34, 2, 2, 'FD');

  const partyName = partyLedger?.name || voucher.partyLedgerId?.name || 'Cash / Counter Party';
  const partyGstin = partyLedger?.gstin || voucher.partyLedgerId?.gstin || 'Unregistered / N/A';
  const partyState = partyLedger?.state || voucher.placeOfSupply || '—';
  const partyContact = [partyLedger?.phone, partyLedger?.email].filter(Boolean).join(' · ');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(37, 99, 235);
  doc.text('BILL TO / PARTY DETAILS', 18, 39);
  doc.text('INVOICE METADATA', 116, 39);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.text(partyName.slice(0, 42), 18, 45);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`GSTIN / UIN: ${partyGstin}`, 18, 50.5);
  doc.text(`State / Place of Supply: ${partyState}`, 18, 55.5);
  doc.text(partyContact ? partyContact.slice(0, 44) : `Status: ${(voucher.status || 'posted').toUpperCase()}`, 18, 60.5);

  doc.text(`Invoice No: ${voucher.voucherNumber}`, 116, 45);
  doc.text(`Reference No: ${voucher.referenceNumber || voucher.voucherNumber}`, 116, 50.5);
  doc.text(`Supply Type: ${voucher.gstType === 'inter' ? 'Inter-State (IGST)' : voucher.gstType === 'intra' ? 'Intra-State (CGST+SGST)' : 'Standard / Exempt'}`, 116, 55.5);
  doc.text(`Date: ${fmtDate(voucher.date)}  |  Currency: ${voucher.currencyCode || 'INR'}`, 116, 60.5);

  const hasItems = Array.isArray(voucher.inventoryLines) && voucher.inventoryLines.length > 0;
  let finalY = 70;

  if (hasItems) {
    const head = [['#', 'Item Description', 'HSN', 'Qty', 'Rate', 'Disc%', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total']];
    const body = voucher.inventoryLines.map((l, idx) => [
      idx + 1,
      l.description || 'Item',
      l.hsnCode || '—',
      `${l.quantity} ${l.unit || ''}`.trim(),
      fmtNum(l.rate),
      `${l.discountPercent || 0}%`,
      fmtNum(l.taxableAmount),
      fmtNum(l.cgst),
      fmtNum(l.sgst),
      fmtNum(l.igst),
      fmtNum(l.total),
    ]);
    autoTable(doc, {
      startY: 70,
      head,
      body,
      styles: { fontSize: 8, cellPadding: 2.2 },
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold' },
      columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' }, 8: { halign: 'right' }, 9: { halign: 'right' }, 10: { halign: 'right', fontStyle: 'bold' } },
      margin: { left: 14, right: 14 },
    });
    finalY = doc.lastAutoTable.finalY + 6;

    const taxable = voucher.inventoryLines.reduce((s, l) => s + Number(l.taxableAmount || 0), 0);
    const cgst = voucher.inventoryLines.reduce((s, l) => s + Number(l.cgst || 0), 0);
    const sgst = voucher.inventoryLines.reduce((s, l) => s + Number(l.sgst || 0), 0);
    const igst = voucher.inventoryLines.reduce((s, l) => s + Number(l.igst || 0), 0);
    const grossTotal = voucher.inventoryLines.reduce((s, l) => s + Number(l.total || 0), 0);
    const tds = Number(voucher.tdsAmount || 0);
    const netTotal = Math.max(0, grossTotal - tds);

    const summaryRows = [
      ['Taxable Value', fmtINR(taxable)],
      ...(cgst > 0 ? [['CGST', fmtINR(cgst)]] : []),
      ...(sgst > 0 ? [['SGST', fmtINR(sgst)]] : []),
      ...(igst > 0 ? [['IGST', fmtINR(igst)]] : []),
      ...(tds > 0 ? [[`Less: TDS (${voucher.tdsSection || 'TDS'})`, `- ${fmtINR(tds)}`]] : []),
      ['Grand Total', fmtINR(netTotal)],
    ];

    autoTable(doc, {
      startY: finalY,
      body: summaryRows,
      theme: 'grid',
      styles: { fontSize: 9, cellPadding: 2.5 },
      columnStyles: { 0: { fontStyle: 'bold', cellWidth: 45 }, 1: { halign: 'right', fontStyle: 'bold', cellWidth: 38 } },
      margin: { left: pageWidth - 97, right: 14 },
    });

    const wordsY = finalY + 4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('Amount Chargeable (in words):', 14, wordsY);
    doc.setFont('helvetica', 'normal');
    doc.text(numberToIndianWords(netTotal), 14, wordsY + 5, { maxWidth: pageWidth - 115 });
    finalY = Math.max(doc.lastAutoTable.finalY + 8, wordsY + 18);
  } else {
    const head = [['Dr / Cr', 'Ledger Account', 'Bill Ref', 'Cheque / UTR', 'Debit (Rs.)', 'Credit (Rs.)']];
    const body = (voucher.entries || []).map((e) => [
      e.type,
      e.ledgerId?.name || 'Account',
      e.billRef || '—',
      e.instrumentNo || '—',
      e.type === 'Dr' ? fmtNum(e.amount) : '—',
      e.type === 'Cr' ? fmtNum(e.amount) : '—',
    ]);
    autoTable(doc, {
      startY: 70,
      head,
      body,
      styles: { fontSize: 8.5, cellPadding: 2.5 },
      headStyles: { fillColor: [15, 23, 42], textColor: 255 },
      columnStyles: { 4: { halign: 'right' }, 5: { halign: 'right' } },
      margin: { left: 14, right: 14 },
    });
    const totalAmt = (voucher.entries || []).filter((e) => e.type === 'Dr').reduce((s, e) => s + Number(e.amount || 0), 0);
    finalY = doc.lastAutoTable.finalY + 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(`Total Voucher Amount: ${fmtINR(totalAmt)}`, 14, finalY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`Amount in Words: ${numberToIndianWords(totalAmt)}`, 14, finalY + 5);
    finalY += 12;
  }

  if (voucher.narration) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('Narration / Remarks:', 14, finalY);
    doc.setFont('helvetica', 'normal');
    doc.text(voucher.narration, 14, finalY + 4.5, { maxWidth: pageWidth - 28 });
    finalY += 12;
  }

  const declY = Math.min(finalY + 4, doc.internal.pageSize.getHeight() - 32);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text('Declaration:', 14, declY);
  doc.setFont('helvetica', 'normal');
  doc.text(
    'We declare that this invoice shows the actual price of the goods/services described and that all particulars are true and correct.',
    14,
    declY + 4.5,
    { maxWidth: pageWidth - 28 },
  );

  addComputerGeneratedFooter(
    doc,
    'This is a computer-generated invoice and does not require any physical signature.',
  );
  outputPDF(doc, `${voucher.voucherType.replaceAll(' ', '_')}_${voucher.voucherNumber}`, mode);
}

export async function generatePayslipPDF({ run, item, company, employee, mode = 'download' }) {
  const { jsPDF, autoTable } = await getPdfLibs();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const periodLabel = `${String(run.month).padStart(2, '0')}/${run.year}`;

  drawCompanyBanner(doc, {
    company,
    docTitle: 'SALARY PAYSLIP',
    docSubtitle: `Pay Period: ${periodLabel}  |  Status: ${(run.status || 'draft').toUpperCase()}`,
  });

  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, 33, pageWidth - 28, 30, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`${item.employeeName} (${item.employeeCode})`, 18, 40);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Department: ${item.department || employee?.department || '—'}`, 18, 46);
  doc.text(`Designation: ${employee?.designation || '—'}`, 18, 51);
  doc.text(`Bank A/c: ${employee?.bankName || '—'} ${employee?.bankAccountNumber || ''}`, 18, 56);

  doc.text(`Paid Days: ${item.paidDays} / ${item.workingDays}`, 118, 40);
  doc.text(`LOP Days: ${item.lopDays}`, 118, 46);
  doc.text(`Overtime Hours: ${item.overtimeHours || 0} hrs`, 118, 51);
  doc.text(`PAN / UAN: ${employee?.pan || '—'} / ${employee?.uan || '—'}`, 118, 56);

  const e = item.earnings || {};
  const d = item.deductions || {};
  const rows = [
    ['Basic Salary', fmtNum(e.basic), 'Provident Fund (PF)', fmtNum(d.pfEmployee)],
    ['House Rent Allowance (HRA)', fmtNum(e.hra), 'ESI Contribution', fmtNum(d.esiEmployee)],
    ['Conveyance Allowance', fmtNum(e.conveyance), 'Professional Tax (PT)', fmtNum(d.professionalTax)],
    ['Special Allowance', fmtNum(e.specialAllowance), 'Income Tax (TDS)', fmtNum(d.tds)],
    [`Overtime Pay (${item.overtimeHours || 0} hrs)`, fmtNum(e.overtimePay), 'Advance / Loan Recovery', fmtNum(d.advanceRecovery)],
    ['Bonus / Incentives', fmtNum(e.bonus), 'Other Deductions', fmtNum(d.otherDeduction)],
    ['TOTAL GROSS EARNINGS', fmtINR(item.grossPay), 'TOTAL DEDUCTIONS', fmtINR(item.totalDeductions)],
  ];

  autoTable(doc, {
    startY: 68,
    head: [['Earnings', 'Amount (Rs.)', 'Deductions', 'Amount (Rs.)']],
    body: rows,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 3 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
    columnStyles: { 1: { halign: 'right' }, 3: { halign: 'right' } },
    didParseCell(data) {
      if (data.row.index === rows.length - 1) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = [239, 246, 255];
      }
    },
    margin: { left: 14, right: 14 },
  });

  const y = doc.lastAutoTable.finalY + 8;
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(167, 243, 208);
  doc.roundedRect(14, y, pageWidth - 28, 18, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(6, 95, 70);
  doc.text(`NET SALARY PAYABLE: ${fmtINR(item.netPay)}`, 18, y + 7.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`In Words: ${numberToIndianWords(item.netPay)}`, 18, y + 13.5);

  addComputerGeneratedFooter(
    doc,
    'This is a computer-generated payslip and does not require any physical signature.',
  );
  outputPDF(doc, `Payslip_${item.employeeCode}_${run.year}_${String(run.month).padStart(2, '0')}`, mode);
}

export function generateOrderPDF({ order, kind = 'Sales Order', customerName, productName, company, mode = 'download' }) {
  const qty = Number(order.quantity ?? order.orderedQuantity ?? 0);
  const rate = Number(order.unitPrice || 0);
  const sent = Number(order.sentQuantity || 0);
  const rem = Number(order.remainingQuantity ?? Math.max(0, qty - sent));
  const total = Number(order.totalAmount || qty * rate);

  exportTablePDF({
    filename: `${kind.replaceAll(' ', '_')}_${order.orderNumber}`,
    title: kind,
    subtitle: `Order: ${order.orderNumber}  |  Date: ${fmtDate(order.createdAt)}`,
    company,
    headers: ['Order No', 'Customer', 'Product', 'Ordered Qty', 'Rate (Rs.)', 'Total Amount', 'Sent', 'Pending Qty', 'Pending Value'],
    rows: [[
      order.orderNumber,
      customerName || '—',
      productName || '—',
      qty,
      fmtNum(rate),
      fmtINR(total),
      sent,
      rem,
      fmtINR(rem * rate),
    ]],
    orientation: 'landscape',
    mode,
    footerNote: 'This is a computer-generated order document and does not require any physical signature.',
  });
}

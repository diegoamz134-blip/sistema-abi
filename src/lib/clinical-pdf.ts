import type { jsPDF } from 'jspdf';

export function writeClinicalSections(doc: jsPDF, sections: { title: string; text?: string }[], continuationHeader: string) {
  let cursor = 72;
  for (const section of sections) {
    if (!section.text?.trim()) continue;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    const lines = doc.splitTextToSize(section.text, 165) as string[];
    let continued = false;
    while (lines.length) {
      if (cursor > 237) {
        doc.addPage();
        doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(79, 114, 137);
        doc.text((doc.splitTextToSize(continuationHeader, 170) as string[]).slice(0, 2), 20, 15);
        cursor = 32;
      }
      const capacity = Math.max(1, Math.floor((265 - cursor - 18) / 5));
      const chunk = lines.splice(0, capacity);
      const height = 18 + chunk.length * 5;
      doc.setFillColor(247, 247, 245); doc.setDrawColor(201, 206, 214);
      doc.roundedRect(15, cursor, 180, height, 3, 3, 'FD');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(31, 78, 107);
      doc.text(section.title + (continued ? ' (continuación)' : ''), 20, cursor + 8);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(31, 78, 107);
      doc.text(chunk, 20, cursor + 14);
      cursor += height + 8;
      continued = true;
    }
  }
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page); doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(79, 114, 137);
    doc.text('Documento generado electrónicamente. Válido con firma y sello del médico veterinario.', 20, 280);
    doc.text(`${page}/${pages}`, 190, 288, { align: 'right' });
  }
}

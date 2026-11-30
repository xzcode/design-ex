/** Independently authored tiny PDF using a standard nonembedded font and inert action. */
export function textPdfFixture(): Uint8Array {
 const contents='q 1 1 1 rg 0 0 200 80 re f Q\nBT /F1 18 Tf 12 42 Td (M10 Offline PDF) Tj ET\n';
 const objects=[
  '<< /Type /Catalog /Pages 2 0 R /OpenAction 6 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 80] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  `<< /Length ${contents.length} >>\nstream\n${contents}endstream`,
  '<< /S /JavaScript /JS (globalThis.__pdfActionExecuted = true;) >>',
 ];
 let value='%PDF-1.7\n',offsets:number[]=[];
 for(let i=0;i<objects.length;i++){offsets.push(value.length);value+=`${i+1} 0 obj\n${objects[i]}\nendobj\n`;}
 const xref=value.length;value+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n${offsets.map(n=>`${String(n).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
 return new TextEncoder().encode(value);
}

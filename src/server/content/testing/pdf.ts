/**
 * Builds tiny, valid PDF files for tests, with no dependency: text pages in
 * Helvetica, and image-only pages (a raw greyscale bitmap) that have no text
 * layer, to exercise OCR. Test fixtures only; all text is synthetic.
 */

type PdfObject = string | Buffer;

function assemble(objects: PdfObject[]): Buffer {
  const parts: Buffer[] = [Buffer.from("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n", "latin1")];
  const offsets: number[] = [];
  let length = parts[0]!.length;
  objects.forEach((body, i) => {
    offsets.push(length);
    const head = Buffer.from(`${i + 1} 0 obj\n`, "latin1");
    const content = typeof body === "string" ? Buffer.from(body, "latin1") : body;
    const tail = Buffer.from("\nendobj\n", "latin1");
    parts.push(head, content, tail);
    length += head.length + content.length + tail.length;
  });
  const xref =
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
    offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("") +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${length}\n%%EOF\n`;
  parts.push(Buffer.from(xref, "latin1"));
  return Buffer.concat(parts);
}

const escapePdf = (s: string) =>
  s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");

function stream(dict: string, data: Buffer): Buffer {
  return Buffer.concat([
    Buffer.from(`<< ${dict} /Length ${data.length} >>\nstream\n`, "latin1"),
    data,
    Buffer.from("\nendstream", "latin1"),
  ]);
}

export type PdfPage =
  | { readonly kind: "text"; readonly lines: readonly string[] }
  | {
      readonly kind: "image";
      readonly width: number;
      readonly height: number;
      readonly gray: Buffer;
    };

/** Page size is A4 (595 × 842 pt). Text pages use 11 pt Helvetica, 15 pt leading. */
export function buildPdf(pages: readonly PdfPage[]): Buffer {
  // 1 catalog, 2 pages, 3 font, then per page: page, content (+ image).
  const objects: PdfObject[] = ["", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  const kids: number[] = [];
  for (const p of pages) {
    const pageNo = objects.length + 1;
    kids.push(pageNo);
    objects.push(""); // placeholder for the page
    if (p.kind === "text") {
      const ops = ["BT", "/F1 11 Tf", "15 TL", "50 800 Td"];
      for (const l of p.lines) ops.push(`(${escapePdf(l)}) '`);
      ops.push("ET");
      const contentNo = objects.length + 1;
      objects.push(stream("", Buffer.from(ops.join("\n"), "latin1")));
      objects[pageNo - 1] =
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentNo} 0 R >>`;
    } else {
      const imgNo = objects.length + 1;
      objects.push(
        stream(
          `/Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceGray /BitsPerComponent 8`,
          p.gray,
        ),
      );
      const contentNo = objects.length + 1;
      objects.push(stream("", Buffer.from("q 595 0 0 842 0 0 cm /Im1 Do Q", "latin1")));
      objects[pageNo - 1] =
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im1 ${imgNo} 0 R >> >> /Contents ${contentNo} 0 R >>`;
    }
  }
  objects[0] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
  return assemble(objects);
}

/** Parses a binary PGM (P5) produced by `pdftoppm -gray`, for building image pages. */
export function parsePgm(buf: Buffer): { width: number; height: number; gray: Buffer } {
  const header = buf.subarray(0, 64).toString("latin1");
  const m = /^P5\s+(\d+)\s+(\d+)\s+(\d+)\s/.exec(header);
  if (!m) throw new Error("not a binary PGM");
  const width = Number(m[1]);
  const height = Number(m[2]);
  return { width, height, gray: buf.subarray(m[0].length, m[0].length + width * height) };
}

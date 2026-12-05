import { describe, expect, it } from "vitest";
import { safeFilename, sniffIntakeMime } from "./sniff";

const enc = (s: string) => new TextEncoder().encode(s);

describe("sniffIntakeMime", () => {
  it("recognises PDFs by their bytes, whatever the name says", () => {
    expect(sniffIntakeMime(enc("%PDF-1.7\n..."), "notes.txt")).toBe("application/pdf");
  });
  it("accepts UTF-8 text and markdown", () => {
    expect(sniffIntakeMime(enc("Unit 1: रसायन"), "a.txt")).toBe("text/plain");
    expect(sniffIntakeMime(enc("# Heading"), "README.MD")).toBe("text/markdown");
  });
  it("refuses binaries and invalid UTF-8, even when named .pdf", () => {
    expect(sniffIntakeMime(new Uint8Array([0x4d, 0x5a, 0x00, 0x01]), "x.pdf")).toBeNull();
    expect(sniffIntakeMime(new Uint8Array([0xff, 0xfe, 0xfd]), "x.txt")).toBeNull();
    expect(sniffIntakeMime(enc("<html>"), "page.html")).toBe("text/plain");
  });
});

describe("safeFilename", () => {
  it("drops paths and control characters", () => {
    expect(safeFilename("../../etc/passwd")).toBe("passwd");
    expect(safeFilename("C:\\docs\\bulletin.pdf")).toBe("bulletin.pdf");
    expect(safeFilename("a\u0000b\nc.pdf")).toBe("abc.pdf");
    expect(safeFilename("   ")).toBe("unnamed");
    expect(safeFilename("invoice\u202Efdp.exe")).toBe("invoicefdp.exe");
    expect(Array.from(safeFilename("😀".repeat(300))).length).toBe(255);
  });
});

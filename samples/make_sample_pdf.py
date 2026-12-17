import sys
from pathlib import Path

LINES = [
    (72, 760, 20, "Government of India  -  SAMPLE / FAKE DATA"),
    (72, 720, 14, "Name: Asha Verma"),
    (72, 700, 14, "DOB: 01/01/1990"),
    (72, 660, 14, "Aadhaar No: 2345 6789 0123"),
    (72, 640, 14, "PAN: ABCDE1234F"),
    (72, 620, 14, "Mobile: +91 98765 43210"),
    (72, 600, 14, "Email: asha.verma@example.com"),
    (72, 580, 14, "Bank IFSC: SBIN0001234   A/c: 123456789012345"),
    (72, 520, 12, "This document is a demo for ZeroTray. None of these numbers are real."),
]


def pdf(lines: list[tuple[int, int, int, str]]) -> bytes:
    content = "".join(f"BT /F1 {s} Tf {x} {y} Td ({t}) Tj ET\n" for x, y, s, t in lines).encode()
    objs = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
        b"<< /Length %d >>\nstream\n" % len(content) + content + b"endstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for i, body in enumerate(objs, 1):
        offsets.append(len(out))
        out += b"%d 0 obj\n" % i + body + b"\nendobj\n"
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1)
    out += b"".join(b"%010d 00000 n \n" % o for o in offsets)
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, xref)
    return bytes(out)


if __name__ == "__main__":
    Path(sys.argv[1]).write_bytes(pdf(LINES))

import zlib from "node:zlib";

export interface Bitmap {
  width: number;
  height: number;
  /** RGBA, row 0 at the top. */
  rgba: Uint8Array;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Truecolor PNG, no alpha channel: the bitmaps here are always opaque. */
export function encodePng(bitmap: Bitmap): Buffer {
  return encode(bitmap, false);
}

/** Truecolor PNG with an alpha channel. */
export function encodePngAlpha(bitmap: Bitmap): Buffer {
  return encode(bitmap, true);
}

function encode({ width, height, rgba }: Bitmap, alpha: boolean): Buffer {
  const channels = alpha ? 4 : 3;
  const raw = Buffer.alloc(height * (1 + width * channels));
  let p = 0;
  for (let y = 0; y < height; y++) {
    raw[p++] = 0; // filter type: none
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      raw[p++] = rgba[i]!;
      raw[p++] = rgba[i + 1]!;
      raw[p++] = rgba[i + 2]!;
      if (alpha) raw[p++] = rgba[i + 3]!;
    }
  }

  const chunks = [Buffer.from("\x89PNG\r\n\x1a\n", "latin1")];
  const chunk = (tag: string, body: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    const payload = Buffer.concat([Buffer.from(tag, "latin1"), body]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(payload));
    chunks.push(len, payload, crc);
  };

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = alpha ? 6 : 2; // truecolor, with or without alpha
  chunk("IHDR", ihdr);
  chunk("IDAT", zlib.deflateSync(raw, { level: 9 }));
  chunk("IEND", Buffer.alloc(0));
  return Buffer.concat(chunks);
}

/** Decodes 8-bit truecolor PNGs with unfiltered rows, as written by encode. */
export function decodePng(buf: Buffer): Bitmap {
  let width = 0;
  let height = 0;
  let channels = 0;
  const idat: Buffer[] = [];
  for (let p = 8; p < buf.length; ) {
    const len = buf.readUInt32BE(p);
    const tag = buf.toString("latin1", p + 4, p + 8);
    const body = buf.subarray(p + 8, p + 8 + len);
    if (tag === "IHDR") {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      if (body[8] !== 8 || (body[9] !== 2 && body[9] !== 6) || body[12] !== 0) throw new Error("decodePng: unsupported format");
      channels = body[9] === 6 ? 4 : 3;
    } else if (tag === "IDAT") idat.push(body);
    p += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const rgba = new Uint8Array(width * height * 4);
  const stride = 1 + width * channels;
  for (let y = 0; y < height; y++) {
    if (raw[y * stride] !== 0) throw new Error("decodePng: filtered rows unsupported");
    for (let x = 0; x < width; x++) {
      const s = y * stride + 1 + x * channels;
      const d = (y * width + x) * 4;
      rgba[d] = raw[s]!;
      rgba[d + 1] = raw[s + 1]!;
      rgba[d + 2] = raw[s + 2]!;
      rgba[d + 3] = channels === 4 ? raw[s + 3]! : 255;
    }
  }
  return { width, height, rgba };
}

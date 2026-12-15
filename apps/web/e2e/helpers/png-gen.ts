import { deflateSync } from "node:zlib";

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

/**
 * Generates a valid RGB PNG image buffer.
 * When `uncompressed` is true (zlib level 0), produces a >3 MB PNG at e.g. 1400x900
 * that Chromium decodes cleanly via createImageBitmap and prepare-image compresses to <=3 MB.
 */
export function generateTestPng(
  width: number,
  height: number,
  options: { uncompressed?: boolean } = {},
): Buffer {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // truecolor RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = 1 + width * 3;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowOff = y * stride;
    raw[rowOff] = 0; // filter: None
    for (let x = 0; x < width; x += 1) {
      const px = rowOff + 1 + x * 3;
      // Smooth colorful Chula-pink gradient so WebP/JPEG output compresses cleanly
      raw[px] = 194; // R
      raw[px + 1] = Math.floor((x / width) * 140) + 37; // G
      raw[px + 2] = Math.floor((y / height) * 150) + 92; // B
    }
  }

  const idat = deflateSync(raw, { level: options.uncompressed ? 0 : 6 });

  return Buffer.concat([
    sig,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Reads width and height from a PNG IHDR chunk. */
export function readPngDimensions(buf: Buffer): { width: number; height: number } {
  const isPng =
    buf.length >= 24 &&
    buf[0] === 137 &&
    buf[1] === 80 &&
    buf[2] === 78 &&
    buf[3] === 71 &&
    buf[4] === 13 &&
    buf[5] === 10 &&
    buf[6] === 26 &&
    buf[7] === 10;
  if (!isPng) {
    throw new Error("Buffer is not a valid PNG");
  }
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

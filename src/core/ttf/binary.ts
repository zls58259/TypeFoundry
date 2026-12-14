/** Minimal big-endian binary writer/reader used by the TTF compiler. */

export class ByteWriter {
  private bytes: number[] = [];

  get length(): number {
    return this.bytes.length;
  }

  u8(v: number): this {
    this.bytes.push(v & 0xff);
    return this;
  }

  u16(v: number): this {
    this.bytes.push((v >>> 8) & 0xff, v & 0xff);
    return this;
  }

  i16(v: number): this {
    return this.u16(v < 0 ? v + 0x10000 : v);
  }

  u32(v: number): this {
    this.bytes.push((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff);
    return this;
  }

  i32(v: number): this {
    return this.u32(v < 0 ? v + 0x100000000 : v);
  }

  tag(tag: string): this {
    if (tag.length !== 4) throw new Error(`invalid tag ${tag}`);
    for (let i = 0; i < 4; i++) this.bytes.push(tag.charCodeAt(i) & 0xff);
    return this;
  }

  bytesRaw(data: Uint8Array): this {
    for (const b of data) this.bytes.push(b);
    return this;
  }

  pad4(): this {
    while (this.bytes.length % 4 !== 0) this.bytes.push(0);
    return this;
  }

  padEven(): this {
    if (this.bytes.length % 2 !== 0) this.bytes.push(0);
    return this;
  }

  toUint8Array(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}

export class ByteReader {
  readonly data: Uint8Array;
  readonly view: DataView;
  offset: number;

  constructor(data: Uint8Array, offset = 0) {
    this.data = data;
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    this.offset = offset;
  }

  get length(): number {
    return this.data.length;
  }

  seek(offset: number): this {
    this.offset = offset;
    return this;
  }

  skip(n: number): this {
    this.offset += n;
    return this;
  }

  u8(): number {
    return this.view.getUint8(this.offset++);
  }

  u16(): number {
    const v = this.view.getUint16(this.offset, false);
    this.offset += 2;
    return v;
  }

  i16(): number {
    const v = this.view.getInt16(this.offset, false);
    this.offset += 2;
    return v;
  }

  u32(): number {
    const v = this.view.getUint32(this.offset, false);
    this.offset += 4;
    return v;
  }

  i32(): number {
    const v = this.view.getInt32(this.offset, false);
    this.offset += 4;
    return v;
  }

  i64(): number {
    const hi = this.i32();
    const lo = this.u32();
    return hi * 0x100000000 + lo;
  }

  tag(): string {
    let s = "";
    for (let i = 0; i < 4; i++) s += String.fromCharCode(this.u8());
    return s;
  }

  slice(n: number): Uint8Array {
    const out = this.data.subarray(this.offset, this.offset + n);
    this.offset += n;
    return out;
  }
}

export function checksum(data: Uint8Array): number {
  let sum = 0;
  const padded = (data.length + 3) & ~3;
  for (let i = 0; i < padded; i += 4) {
    const b0 = data[i] ?? 0;
    const b1 = data[i + 1] ?? 0;
    const b2 = data[i + 2] ?? 0;
    const b3 = data[i + 3] ?? 0;
    sum = (sum + (((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0)) >>> 0;
  }
  return sum >>> 0;
}

export function u16(buf: Uint8Array, offset: number): number {
  return (buf[offset] << 8) | buf[offset + 1];
}

export function i16(buf: Uint8Array, offset: number): number {
  const v = u16(buf, offset);
  return v >= 0x8000 ? v - 0x10000 : v;
}

export function u32(buf: Uint8Array, offset: number): number {
  return ((buf[offset] << 24) | (buf[offset + 1] << 16) | (buf[offset + 2] << 8) | buf[offset + 3]) >>> 0;
}

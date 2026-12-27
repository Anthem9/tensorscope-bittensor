/**
 * TensorScope — Zero-Dependency Substrate SCALE Codec, SS58 Address Encoder
 * (pure-JS Blake2b-512 + Base58), and Bittensor Subtensor specVersion 602
 * DynamicInfo binary decoder.
 */

const BASE58_ALPHABET =
  "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

// ---------------------------------------------------------------------------
// Pure-JS RFC 7693 Blake2b (64-bit via BigInt) for Substrate SS58 checksums
// ---------------------------------------------------------------------------

const BLAKE2B_IV = [
  0x6a09e667f3bcc908n,
  0xbb67ae8584caa73bn,
  0x3c6ef372fe94f82bn,
  0xa54ff53a5f1d36f1n,
  0x510e527fade682d1n,
  0x9b05688c2b3e6c1fn,
  0x1f83d9abfb41bd6bn,
  0x5be0cd19137e2179n,
];

const BLAKE2B_SIGMA = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3],
  [11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4],
  [7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8],
  [9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13],
  [2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9],
  [12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11],
  [13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10],
  [6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5],
  [10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0],
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3],
];

const MASK64 = 0xffffffffffffffffn;

function rotr64(x, n) {
  return ((x >> BigInt(n)) | (x << BigInt(64 - n))) & MASK64;
}

export function blake2b(input, outLen = 64) {
  if (outLen < 1 || outLen > 64) {
    throw new RangeError("blake2b outLen must be in [1, 64]");
  }
  const data = input instanceof Uint8Array ? input : new Uint8Array(input);
  const h = BLAKE2B_IV.slice();
  h[0] ^= 0x01010000n ^ BigInt(outLen);

  const block = new Uint8Array(128);
  const m = new Array(16);
  let tLow = 0n;

  function compress(last) {
    const v = new Array(16);
    for (let i = 0; i < 8; i++) {
      v[i] = h[i];
      v[i + 8] = BLAKE2B_IV[i];
    }
    v[12] ^= tLow & MASK64;
    v[13] ^= (tLow >> 64n) & MASK64;
    if (last) v[14] ^= MASK64;

    for (let i = 0; i < 16; i++) {
      const o = i * 8;
      let val = 0n;
      for (let b = 7; b >= 0; b--) {
        val = (val << 8n) | BigInt(block[o + b]);
      }
      m[i] = val;
    }

    const mix = (a, b, c, d, x, y) => {
      v[a] = (v[a] + v[b] + x) & MASK64;
      v[d] = rotr64(v[d] ^ v[a], 32);
      v[c] = (v[c] + v[d]) & MASK64;
      v[b] = rotr64(v[b] ^ v[c], 24);
      v[a] = (v[a] + v[b] + y) & MASK64;
      v[d] = rotr64(v[d] ^ v[a], 16);
      v[c] = (v[c] + v[d]) & MASK64;
      v[b] = rotr64(v[b] ^ v[c], 63);
    };

    for (let r = 0; r < 12; r++) {
      const s = BLAKE2B_SIGMA[r];
      mix(0, 4, 8, 12, m[s[0]], m[s[1]]);
      mix(1, 5, 9, 13, m[s[2]], m[s[3]]);
      mix(2, 6, 10, 14, m[s[4]], m[s[5]]);
      mix(3, 7, 11, 15, m[s[6]], m[s[7]]);
      mix(0, 5, 10, 15, m[s[8]], m[s[9]]);
      mix(1, 6, 11, 12, m[s[10]], m[s[11]]);
      mix(2, 7, 8, 13, m[s[12]], m[s[13]]);
      mix(3, 4, 9, 14, m[s[14]], m[s[15]]);
    }

    for (let i = 0; i < 8; i++) {
      h[i] ^= v[i] ^ v[i + 8];
    }
  }

  let offset = 0;
  while (data.length - offset > 128) {
    block.set(data.subarray(offset, offset + 128), 0);
    tLow += 128n;
    compress(false);
    offset += 128;
  }

  block.fill(0);
  const rem = data.length - offset;
  block.set(data.subarray(offset), 0);
  tLow += BigInt(rem);
  compress(true);

  const out = new Uint8Array(outLen);
  for (let i = 0; i < outLen; i++) {
    out[i] = Number((h[i >> 3] >> BigInt((i & 7) * 8)) & 0xffn);
  }
  return out;
}

export function base58Encode(bytes) {
  let num = 0n;
  for (const b of bytes) {
    num = (num << 8n) | BigInt(b);
  }
  let encoded = "";
  while (num > 0n) {
    const rem = Number(num % 58n);
    num /= 58n;
    encoded = BASE58_ALPHABET[rem] + encoded;
  }
  for (const b of bytes) {
    if (b === 0) encoded = "1" + encoded;
    else break;
  }
  return encoded || "1";
}

/**
 * Encodes a 32-byte Substrate AccountId into an SS58 address.
 * Bittensor uses Substrate generic prefix 42 ("5...").
 */
export function encodeSS58(pubkey32, prefix = 42) {
  const key = pubkey32 instanceof Uint8Array ? pubkey32 : hexToBytes(pubkey32);
  if (key.length !== 32) {
    throw new Error(`SS58 expects 32-byte public key, got ${key.length}`);
  }
  const ss58Prefix = new TextEncoder().encode("SS58PRE");
  const payload = new Uint8Array(1 + 32);
  payload[0] = prefix & 0x3f;
  payload.set(key, 1);

  const hashInput = new Uint8Array(ss58Prefix.length + payload.length);
  hashInput.set(ss58Prefix, 0);
  hashInput.set(payload, ss58Prefix.length);
  const checksum = blake2b(hashInput, 64);

  const full = new Uint8Array(payload.length + 2);
  full.set(payload, 0);
  full[payload.length] = checksum[0];
  full[payload.length + 1] = checksum[1];
  return base58Encode(full);
}

// ---------------------------------------------------------------------------
// Hex & SCALE Primitives
// ---------------------------------------------------------------------------

export function hexToBytes(hex) {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  if (clean.length % 2 !== 0) {
    throw new Error("Invalid hex length");
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToHex(bytes) {
  let s = "0x";
  for (let i = 0; i < bytes.length; i++) {
    s += bytes[i].toString(16).padStart(2, "0");
  }
  return s;
}

export class ScaleReader {
  constructor(input) {
    this.buf = typeof input === "string" ? hexToBytes(input) : new Uint8Array(input);
    this.offset = 0;
    this._utf8 = new TextDecoder("utf-8", { fatal: false });
  }

  get remaining() {
    return this.buf.length - this.offset;
  }

  readU8() {
    if (this.offset >= this.buf.length) {
      throw new RangeError(`SCALE EOF reading u8 at ${this.offset}`);
    }
    return this.buf[this.offset++];
  }

  readBytes(len) {
    if (this.offset + len > this.buf.length) {
      throw new RangeError(`SCALE EOF reading ${len} bytes at ${this.offset}`);
    }
    const slice = this.buf.subarray(this.offset, this.offset + len);
    this.offset += len;
    return slice;
  }

  /**
   * Reads a SCALE Compact<uN> unsigned integer as BigInt.
   */
  readCompactBigInt() {
    const first = this.readU8();
    const mode = first & 0x03;
    if (mode === 0) {
      return BigInt(first >> 2);
    }
    if (mode === 1) {
      const b1 = this.readU8();
      return BigInt(((first | (b1 << 8)) >>> 2));
    }
    if (mode === 2) {
      const b1 = this.readU8();
      const b2 = this.readU8();
      const b3 = this.readU8();
      const v =
        (BigInt(first) |
          (BigInt(b1) << 8n) |
          (BigInt(b2) << 16n) |
          (BigInt(b3) << 24n)) >>
        2n;
      return v;
    }
    const byteLen = (first >> 2) + 4;
    const raw = this.readBytes(byteLen);
    let val = 0n;
    for (let i = byteLen - 1; i >= 0; i--) {
      val = (val << 8n) | BigInt(raw[i]);
    }
    return val;
  }

  readCompactNumber() {
    return Number(this.readCompactBigInt());
  }

  /**
   * Reads Subtensor's Vec<Compact<u8>> UTF-8 string encoding (used for subnet_name & token_symbol).
   */
  readCompactU8String() {
    const len = this.readCompactNumber();
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = this.readCompactNumber() & 0xff;
    }
    return this._utf8.decode(bytes);
  }

  /**
   * Reads standard SCALE Vec<u8> UTF-8 string (used inside SubnetIdentityV3).
   */
  readString() {
    const len = this.readCompactNumber();
    const bytes = this.readBytes(len);
    return this._utf8.decode(bytes);
  }

  /**
   * Reads Substrate fixed::types::I96F32 (16-byte LE signed integer / 2^32).
   */
  readI96F32() {
    const raw = this.readBytes(16);
    let u = 0n;
    for (let i = 15; i >= 0; i--) {
      u = (u << 8n) | BigInt(raw[i]);
    }
    const signed = u >= 1n << 127n ? u - (1n << 128n) : u;
    return Number(signed) / 4294967296;
  }
}

const RAO_PER_TAO = 1e9;

/**
 * Decodes live `SubnetInfoRuntimeApi_get_all_dynamic_info` SCALE bytes
 * from Bittensor Subtensor (node-subtensor specVersion 602, Dynamic TAO).
 */
export function decodeAllDynamicInfo(hexOrBytes) {
  const reader = new ScaleReader(hexOrBytes);
  const vecLen = reader.readCompactNumber();
  const subnets = [];

  for (let i = 0; i < vecLen; i++) {
    const opt = reader.readU8();
    if (opt === 0) continue;
    if (opt !== 1) {
      throw new Error(`Unexpected Option tag ${opt} at subnet index ${i} (offset ${reader.offset})`);
    }

    const netuid = reader.readCompactNumber();
    const ownerHotkeyBytes = reader.readBytes(32);
    const ownerColdkeyBytes = reader.readBytes(32);
    const subnetName = reader.readCompactU8String();
    const tokenSymbol = reader.readCompactU8String();
    const tempo = reader.readCompactNumber();
    const lastStep = Number(reader.readCompactBigInt());
    const blocksSinceLastStep = Number(reader.readCompactBigInt());
    const emissionRao = reader.readCompactBigInt();
    const alphaInRao = reader.readCompactBigInt();
    const alphaOutRao = reader.readCompactBigInt();
    const taoInRao = reader.readCompactBigInt();
    const alphaOutEmissionRao = reader.readCompactBigInt();
    const alphaInEmissionRao = reader.readCompactBigInt();
    const taoInEmissionRao = reader.readCompactBigInt();
    const pendingAlphaEmissionRao = reader.readCompactBigInt();
    const pendingRootEmissionRao = reader.readCompactBigInt();
    const subnetVolumeRao = reader.readCompactBigInt();
    const networkRegisteredAt = Number(reader.readCompactBigInt());

    const idOpt = reader.readU8();
    let identity = null;
    if (idOpt === 1) {
      identity = {
        name: reader.readString(),
        githubRepo: reader.readString(),
        contact: reader.readString(),
        url: reader.readString(),
        discord: reader.readString(),
        description: reader.readString(),
        logoUrl: reader.readString(),
        additional: reader.readString(),
      };
    } else if (idOpt !== 0) {
      throw new Error(`Unexpected Identity Option tag ${idOpt} for netuid=${netuid}`);
    }

    const movingPrice = reader.readI96F32();

    const taoIn = Number(taoInRao) / RAO_PER_TAO;
    const alphaIn = Number(alphaInRao) / RAO_PER_TAO;
    const alphaOut = Number(alphaOutRao) / RAO_PER_TAO;
    const spotPriceTao = alphaIn > 0 ? taoIn / alphaIn : 0;
    const taoInEmission = Number(taoInEmissionRao) / RAO_PER_TAO;
    const alphaOutEmission = Number(alphaOutEmissionRao) / RAO_PER_TAO;
    const alphaInEmission = Number(alphaInEmissionRao) / RAO_PER_TAO;

    subnets.push({
      netuid,
      name: (identity && identity.name) || subnetName || `Subnet ${netuid}`,
      subnetName,
      tokenSymbol,
      ownerHotkey: encodeSS58(ownerHotkeyBytes, 42),
      ownerColdkey: encodeSS58(ownerColdkeyBytes, 42),
      tempo,
      lastStep,
      blocksSinceLastStep,
      networkRegisteredAt,
      taoIn: round6(taoIn),
      alphaIn: round6(alphaIn),
      alphaOut: round6(alphaOut),
      spotPriceTao: round6(spotPriceTao),
      movingPrice: round6(movingPrice),
      priceDivergencePct:
        movingPrice > 0 ? round4(((spotPriceTao - movingPrice) / movingPrice) * 100) : 0,
      taoInEmissionPerBlock: round6(taoInEmission),
      alphaOutEmissionPerBlock: round6(alphaOutEmission),
      alphaInEmissionPerBlock: round6(alphaInEmission),
      emissionRao: emissionRao.toString(),
      pendingAlphaEmissionRao: pendingAlphaEmissionRao.toString(),
      pendingRootEmissionRao: pendingRootEmissionRao.toString(),
      subnetVolumeTao: round4(Number(subnetVolumeRao) / RAO_PER_TAO),
      githubRepo: identity ? identity.githubRepo : "",
      url: identity ? identity.url : "",
    });
  }

  return {
    totalSlots: vecLen,
    decodedCount: subnets.length,
    bytesConsumed: reader.offset,
    bytesRemaining: reader.remaining,
    subnets,
  };
}

function round6(x) {
  return Math.round(x * 1e6) / 1e6;
}

function round4(x) {
  return Math.round(x * 1e4) / 1e4;
}

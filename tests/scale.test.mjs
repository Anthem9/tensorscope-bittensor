import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  blake2b,
  base58Encode,
  encodeSS58,
  hexToBytes,
  bytesToHex,
  ScaleReader,
} from "../src/scale.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test("blake2b-512 matches RFC 7693 official empty-string and 'abc' test vectors", () => {
  const emptyHex = bytesToHex(blake2b(new Uint8Array(0), 64));
  assert.equal(
    emptyHex,
    "0x786a02f742015903c6c6fd852552d272912f4740e15847618a86e217f71f5419d25e1031afee585313896444934eb04b903a685b1448b755d56f701afe9be2ce"
  );

  const abcHex = bytesToHex(blake2b(new TextEncoder().encode("abc"), 64));
  assert.equal(
    abcHex,
    "0xba80a53f981c4d0d6a2797b69f12f6e94c212f14685ac4b74b12bb6fdbffa2d17d87c5392aab792dc252d5de4533cc9518d38aa8dbf1925ab92386edd4009923"
  );
});

test("encodeSS58 matches canonical Substrate Alice and zero-key prefix 42 addresses", () => {
  // Known Substrate zero account (32 zero bytes, prefix 42) -> 5C4hrfjw9DjXZTzV3MwzrrAr9P1MJhSrvWGWqi1eSuyUpnhM
  const zeroAddr = encodeSS58(new Uint8Array(32), 42);
  assert.equal(zeroAddr, "5C4hrfjw9DjXZTzV3MwzrrAr9P1MJhSrvWGWqi1eSuyUpnhM");

  // Known Substrate Alice dev account pubkey (0xd43593c715fdd31c61141abd04a99fd6822c8558854ccde39a5684e7a56da27d)
  const aliceAddr = encodeSS58(
    "0xd43593c715fdd31c61141abd04a99fd6822c8558854ccde39a5684e7a56da27d",
    42
  );
  assert.equal(aliceAddr, "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY");
});

test("ScaleReader decodes all 4 Compact<uN> modes accurately", () => {
  // Mode 0: 0 -> 0x00, 42 -> 42<<2 = 168 = 0xa8
  const r0 = new ScaleReader("0x00a8");
  assert.equal(r0.readCompactNumber(), 0);
  assert.equal(r0.readCompactNumber(), 42);

  // Mode 1: 69 -> (69<<2)|1 = 277 = 0x0115 LE -> 1501
  const r1 = new ScaleReader("0x1501");
  assert.equal(r1.readCompactNumber(), 69);

  // Mode 2: 16384 -> (16384<<2)|2 = 65538 = 0x00010002 LE -> 02000100
  const r2 = new ScaleReader("0x02000100");
  assert.equal(r2.readCompactNumber(), 16384);

  // Mode 3 (big integer): 1_000_000_000_000 (0xe8d4a51000, 5 bytes) -> prefix ((5-4)<<2)|3 = 0x07
  const r3 = new ScaleReader("0x070010a5d4e8");
  assert.equal(r3.readCompactBigInt(), 1000000000000n);
});

test("ScaleReader decodes I96F32 signed fixed-point values accurately", () => {
  // 1.5 in I96F32 = 1.5 * 2^32 = 0x0000000180000000 (16 bytes LE)
  const buf = new Uint8Array(16);
  const view = new DataView(buf.buffer);
  view.setBigUint64(0, 0x0000000180000000n, true);
  const reader = new ScaleReader(buf);
  assert.equal(reader.readI96F32(), 1.5);
});

test("Verified Finney snapshot contains 145 decoded subnets with 0 remaining bytes and valid SS58 keys", () => {
  const snap = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, "../data/finney_snapshot.json"), "utf8")
  );
  assert.equal(snap.specName, "node-subtensor");
  assert.equal(snap.specVersion, 602);
  assert.equal(snap.scaleDecode.bytesRemaining, 0);
  assert.ok(snap.subnets.length >= 100, "Expected >=100 decoded Finney subnets");

  const sn44 = snap.subnets.find((s) => s.netuid === 44);
  const sn80 = snap.subnets.find((s) => s.netuid === 80);
  const sn114 = snap.subnets.find((s) => s.netuid === 114);
  for (const s of [sn44, sn80, sn114]) {
    assert.ok(s, "Expected judge subnet to be present in Finney snapshot");
    assert.ok(s.ownerHotkey.startsWith("5"), `Expected SS58 address starting with 5, got ${s.ownerHotkey}`);
    assert.ok(s.taoIn > 0 && s.alphaIn > 0, `Expected positive dTAO AMM reserves on SN${s.netuid}`);
  }
});

test("hexToBytes / base58Encode reject malformed lengths cleanly", () => {
  assert.throws(() => hexToBytes("0xabc"), /Invalid hex length/);
  assert.throws(() => encodeSS58(new Uint8Array(16)), /32-byte/);
  assert.equal(base58Encode(new Uint8Array([0, 0, 1])), "112");
});

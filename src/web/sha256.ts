// Streaming SHA-256. Web Crypto only hashes a whole buffer at once, which a
// multi-gigabyte model file cannot be.
const K = new Uint32Array(64), INITIAL = new Uint32Array(8);
for (let n = 2, found = 0; found < 64; n++) {
  let prime = true;
  for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
  if (!prime) continue;
  const bits = (x: number) => ((x - Math.floor(x)) * 2 ** 32) >>> 0;
  if (found < 8) INITIAL[found] = bits(Math.sqrt(n));
  K[found++] = bits(Math.cbrt(n));
}

export function sha256() {
  const state = INITIAL.slice(), w = new Uint32Array(64), tail = new Uint8Array(64);
  let used = 0, total = 0;
  const block = (data: Uint8Array, at: number) => {
    for (let i = 0; i < 16; i++, at += 4) w[i] = data[at]! << 24 | data[at + 1]! << 16 | data[at + 2]! << 8 | data[at + 3]!;
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15]!, b = w[i - 2]!;
      w[i] = w[i - 16]! + w[i - 7]! + ((a >>> 7 | a << 25) ^ (a >>> 18 | a << 14) ^ a >>> 3) + ((b >>> 17 | b << 15) ^ (b >>> 19 | b << 13) ^ b >>> 10);
    }
    let a = state[0]!, b = state[1]!, c = state[2]!, d = state[3]!, e = state[4]!, f = state[5]!, g = state[6]!, h = state[7]!;
    for (let i = 0; i < 64; i++) {
      const t1 = h + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + (e & f ^ ~e & g) + K[i]! + w[i]! | 0;
      const t2 = ((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & b ^ a & c ^ b & c) | 0;
      h = g; g = f; f = e; e = d + t1 | 0; d = c; c = b; b = a; a = t1 + t2 | 0;
    }
    state[0]! += a; state[1]! += b; state[2]! += c; state[3]! += d; state[4]! += e; state[5]! += f; state[6]! += g; state[7]! += h;
  };
  return {
    update(data: Uint8Array): void {
      total += data.length;
      let at = 0;
      if (used > 0) {
        at = Math.min(64 - used, data.length);
        tail.set(data.subarray(0, at), used); used += at;
        if (used < 64) return;
        block(tail, 0); used = 0;
      }
      for (; at + 64 <= data.length; at += 64) block(data, at);
      tail.set(data.subarray(at)); used = data.length - at;
    },
    hex(): string {
      const end = new Uint8Array(used < 56 ? 64 : 128);
      end.set(tail.subarray(0, used)); end[used] = 0x80;
      const view = new DataView(end.buffer);
      view.setUint32(end.length - 8, Math.floor(total / 2 ** 29)); view.setUint32(end.length - 4, total * 8 % 2 ** 32);
      for (let at = 0; at < end.length; at += 64) block(end, at);
      return [...state].map(n => n.toString(16).padStart(8, "0")).join("");
    },
  };
}

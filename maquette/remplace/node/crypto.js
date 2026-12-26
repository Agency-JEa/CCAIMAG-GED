// Le nécessaire de node:crypto, en JavaScript : aléa et empreinte SHA-256.
export const randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));

const premiers = [];
for (let n = 2; premiers.length < 64; n++) if (premiers.every((p) => n % p)) premiers.push(n);
const fraction = (x) => Math.floor((x - Math.floor(x)) * 2 ** 32) >>> 0;
const K = premiers.map((p) => fraction(Math.cbrt(p)));

export function createHash() {
  const h = premiers.slice(0, 8).map((p) => fraction(Math.sqrt(p)));
  const w = new Uint32Array(64);
  const block = new Uint8Array(64);
  let filled = 0;
  let total = 0;
  const rot = (x, n) => (x >>> n) | (x << (32 - n));
  function mix() {
    for (let i = 0; i < 16; i++) w[i] = (block[i * 4] << 24) | (block[i * 4 + 1] << 16) | (block[i * 4 + 2] << 8) | block[i * 4 + 3];
    for (let i = 16; i < 64; i++) {
      const [a, b] = [w[i - 15], w[i - 2]];
      w[i] = w[i - 16] + (rot(a, 7) ^ rot(a, 18) ^ (a >>> 3)) + w[i - 7] + (rot(b, 17) ^ rot(b, 19) ^ (b >>> 10));
    }
    let [a, b, c, d, e, f, g, j] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (j + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      [j, g, f, e, d, c, b, a] = [g, f, e, (d + t1) | 0, c, b, a, (t1 + t2) | 0];
    }
    [a, b, c, d, e, f, g, j].forEach((v, i) => (h[i] = (h[i] + v) | 0));
    filled = 0;
  }
  const api = {
    update(bytes) {
      total += bytes.length;
      for (let i = 0; i < bytes.length; ) {
        const take = Math.min(64 - filled, bytes.length - i);
        block.set(bytes.subarray(i, i + take), filled);
        filled += take;
        i += take;
        if (filled === 64) mix();
      }
      return api;
    },
    digest() {
      const bits = total * 8;
      block[filled++] = 0x80;
      if (filled > 56) {
        block.fill(0, filled);
        mix();
      }
      block.fill(0, filled);
      new DataView(block.buffer).setUint32(56, Math.floor(bits / 2 ** 32));
      new DataView(block.buffer).setUint32(60, bits >>> 0);
      mix();
      return h.map((v) => (v >>> 0).toString(16).padStart(8, "0")).join("");
    },
  };
  return api;
}

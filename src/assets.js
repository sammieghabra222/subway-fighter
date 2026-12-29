// Loads from /assets when hosted, or from data baked into the page in the single-file build.
export async function bytes(name) {
  const e = globalThis.__ASSETS?.[name];
  if (e) {
    const el = document.getElementById(e),
      b = atob(el.textContent.trim()),
      a = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
    el.remove();
    return a.buffer;
  }
  const r = await fetch(`./assets/${name}`);
  if (!r.ok) throw new Error(`Missing ${name}`);
  return r.arrayBuffer();
}
export const json = async (n) => JSON.parse(new TextDecoder().decode(await bytes(n)));

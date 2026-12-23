import * as T from './vendor/engine.js';
import { asset } from './delivery.js';

const loader = new T.GLTFLoader().setMeshoptDecoder(T.MeshoptDecoder);
const model = async (data) => (await loader.parseAsync(data, '')).scene;

async function texture(bytes, color) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'image/webp' }));
  try {
    const t = await new T.TextureLoader().loadAsync(url);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    if (color) t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = color ? 8 : 4;
    return t;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function decodeCore(raw) {
  const tex = {};
  const maps = ['sand', 'plaster', 'brick'].map(async (key) => {
    tex[key] = await texture(raw[key + '_diff'], true);
  });
  const [ak, soldier] = await Promise.all([model(raw.ak), model(raw.soldier), ...maps]);
  const { data, width, height, type } = new T.RGBELoader().parse(raw.light);
  const sky = new T.DataTexture(data, width, height);
  sky.type = type;
  sky.mapping = T.EquirectangularReflectionMapping;
  sky.colorSpace = T.LinearSRGBColorSpace;
  sky.flipY = true;
  sky.minFilter = sky.magFilter = T.LinearFilter;
  sky.needsUpdate = true;
  return { ak, soldier, tex, sky };
}

// Props have self-contained textures. Each detail can arrive independently,
// and a missing decoration never invalidates an active round.
export async function addDetails(range) {
  const dataSaver = navigator.connection?.saveData;
  const jobs = ['crate', 'barrel', 'militaryCrate', 'jerrycan'].map(async (key) => {
    if (dataSaver && (key === 'militaryCrate' || key === 'jerrycan')) return;
    range.addProp(key, await model(await asset(key)));
  });
  if (!dataSaver) {
    for (const key of ['brick', 'sand', 'plaster']) {
      jobs.push(
        (async () => {
          const [normalMap, arm] = await Promise.all(
            ['nor', 'arm'].map(async (kind) => texture(await asset(key + '_' + kind), false)),
          );
          const m = range.surfaces[key];
          normalMap.repeat.copy(m.map.repeat);
          arm.repeat.copy(m.map.repeat);
          Object.assign(m, { normalMap, aoMap: arm, roughnessMap: arm, needsUpdate: true });
        })(),
      );
    }
  }
  const results = await Promise.allSettled(jobs);
  for (const r of results) if (r.status === 'rejected') console.warn('Optional range detail:', r.reason);
  performance.mark('range:details');
}

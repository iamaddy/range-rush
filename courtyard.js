import * as T from './vendor/engine.js';
import { rng, makeCanvas, WALL_Z, clamp01 } from './shared.js';

const V = T.Vector3;
const half = 3.85;
const roof = 3.08;
const lights = [
  {
    sun: 0xffe3b0,
    power: 3.9,
    pos: [-6.8, 9.5, -9.9],
    hemi: 0xd5eaff,
    fill: 0.52,
    exposure: 1.03,
    sky: 0x125a9a,
    horizon: 0xffedc7,
    fog: 0xf2ca9c,
    floor: 0xa07d5d,
    distance: 39,
    bounce: 0.53,
  },
  {
    sun: 0xffae59,
    power: 4.5,
    // Clear the backstop and cast long shadows across the moving lanes.
    pos: [5.8, 9, -18.5],
    skyElevation: 0.51,
    hemi: 0xcbd2ff,
    fill: 0.54,
    exposure: 1.01,
    sky: 0x435c9c,
    horizon: 0xff9f4a,
    fog: 0xe59258,
    floor: 0xac6644,
    distance: 42,
    bounce: 0.39,
  },
  {
    sun: 0xff9253,
    power: 1.8,
    pos: [-6.2, 4.9, -9.9],
    hemi: 0x799eff,
    fill: 0.76,
    exposure: 0.94,
    sky: 0x1c2954,
    horizon: 0xbe7b82,
    fog: 0x6e6b8e,
    floor: 0x8f6057,
    distance: 37,
    bounce: 0.26,
  },
];

function map(w, h, draw) {
  const c = makeCanvas(w, h);
  draw(c.getContext('2d'), w, h);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Bake static pieces of the same finish into one mesh. This includes all of
// the roof rafters, lamp posts, railings, shutters and the observation tower.
function batch(scene, { cast = true, roughness = 0.82, metalness = 0.12 } = {}) {
  const parts = [];
  function add(geo, tint, x, y, z, rx = 0, ry = 0, rz = 0) {
    const col = new T.Color(tint);
    const colors = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) col.toArray(colors, i);
    geo.setAttribute('color', new T.BufferAttribute(colors, 3));
    if (rx) geo.rotateX(rx);
    if (ry) geo.rotateY(ry);
    if (rz) geo.rotateZ(rz);
    geo.translate(x, y, z);
    parts.push(geo);
  }
  function box(x, y, z, w, h, d, color, rx, ry, rz) {
    add(new T.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz);
  }
  function beam(a, b, r, color) {
    const start = new V(...a),
      end = new V(...b);
    const geometry = new T.CylinderGeometry(r, r, start.distanceTo(end), 7);
    geometry.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), end.clone().sub(start).normalize()),
    );
    const mid = start.lerp(end, 0.5);
    add(geometry, color, mid.x, mid.y, mid.z);
  }
  function finish() {
    const geometry = T.mergeGeometries(parts);
    const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness, metalness, envMapIntensity: 0.48 });
    const mesh = new T.Mesh(geometry, mat);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    for (const g of parts) g.dispose();
    return mesh;
  }
  return { add, box, beam, finish };
}

function atmosphere(scene) {
  // A far sky dome with a solar aureole. Mountains and the tower are real geometry.
  const material = new T.ShaderMaterial({
    depthWrite: false,
    side: T.BackSide,
    uniforms: {
      zenith: { value: new T.Color() },
      horizon: { value: new T.Color() },
      sun: { value: new V() },
      power: { value: 1 },
    },
    vertexShader: `
      varying vec3 viewDir;
      void main() {
        viewDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        gl_Position.z = gl_Position.w;
      }`,
    fragmentShader: `
      uniform vec3 zenith, horizon, sun;
      uniform float power;
      varying vec3 viewDir;
      float hash(vec2 p) {
        vec3 p3 = fract(p.xyx * .1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }
      float noise(vec2 p) {
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
          mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);
      }
      void main() {
        vec3 v = normalize(viewDir);
        float h = max(0.,v.y);
        float dotSun = max(dot(v,sun),0.);
        vec3 sky = mix(horizon, zenith, smoothstep(.02,.54,pow(h,.75)));
        vec2 p = v.xz / max(.04,h) * vec2(1.15,3.4);
        float clouds = noise(p)*.56 + noise(2.1*p)*.3 + noise(p*4.4)*.14;
        sky += smoothstep(.55,.91,clouds)*smoothstep(.08,.27,h)*horizon*.48;
        sky += power*(pow(dotSun,12.)*.25+pow(dotSun,140.)*.57+pow(dotSun,1400.)*1.3)*vec3(1.,.38,.077);
        sky += smoothstep(.99978,.99989,dotSun)*vec3(65.,48.,25.);
        gl_FragColor = vec4(sky,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new T.Mesh(new T.SphereGeometry(85, 32, 18), material);
  // Fill only the pixels left behind by opaque geometry.
  dome.renderOrder = 90;
  scene.add(dome);
  return material.uniforms;
}

// A tile of neutral mottled paint. One texture serves trim, plaster, wood
// and steel. Make it here so the geometry is detailed even in data saver.
let wearMap;
function wear() {
  if (wearMap) return wearMap;
  const random = rng(819);
  wearMap = map(512, 512, (g, w, h) => {
    g.fillStyle = 'white';
    g.fillRect(0, 0, w, h);
    for (const size of [5, 12, 36, 73, 180, 512]) {
      const tile = makeCanvas(size, size);
      const ctx = tile.getContext('2d');
      const img = ctx.createImageData(size, size);
      for (let i = 0; i < img.data.length; i += 4) {
        img.data[i] = img.data[i + 1] = img.data[i + 2] = random() * 125 + 130;
        img.data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      g.globalAlpha = size === 512 ? 0.37 : 0.24;
      g.drawImage(tile, 0, 0, w, h);
    }
    g.globalAlpha = 1;
    for (let i = 0; i < 1150; i++) {
      const x = w * random(),
        y = h * random();
      g.fillStyle = random() > 0.5 ? '#22180925' : '#ffffff3e';
      g.fillRect(x, y, random() * 3, random() * 3);
    }
    for (let i = 0; i < 65; i++) {
      const x = w * random(),
        y = h * random();
      const mark = g.createLinearGradient(x, y, x, y + 52);
      mark.addColorStop(0, '#3624181e');
      mark.addColorStop(1, '#38221800');
      g.fillStyle = mark;
      g.fillRect(x, y, 2 + random() * 7, 10 + random() * 65);
    }
  });
  wearMap.wrapS = wearMap.wrapT = T.RepeatWrapping;
  return wearMap;
}

function ageTrim(mesh) {
  const { position: p, normal: n, uv, color } = mesh.geometry.attributes;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    // Project along the dominant normal so narrow rails never stretch.
    uv.setXY(i, (Math.abs(n.getX(i)) > 0.64 ? z : x) * 0.62, (Math.abs(n.getY(i)) > 0.64 ? z : y) * 0.62);
    const base = (1.1 + 0.35 * clamp01(y * 2)) * (0.96 + 0.04 * Math.cos(x * 9 + z * 14));
    color.setXYZ(i, color.getX(i) * base, color.getY(i) * base, color.getZ(i) * base);
  }
  mesh.material.map = wear();
  mesh.material.bumpMap = wearMap;
  mesh.material.bumpScale = 0.016;
  mesh.material.needsUpdate = true;
}

function perimeter(scene) {
  // Broken tufts of desert grass, rubble and stones around the service lane.
  const seed = rng(45),
    v = [],
    colors = [];
  const tri = (a, b, c, base, tip) => {
    v.push(...a, ...b, ...c);
    colors.push(...base, ...base, ...tip);
  };
  for (let i = 0; i < 110; i++) {
    const x = (i % 2 ? 1 : -1) * (2.64 + seed() * 0.96),
      z = -11.8 + seed() * 13.5;
    const n = 3 + Math.floor(seed() * 8);
    const rock = new T.Color([0x715640, 0x907153, 0xb49a7e][i % 3]);
    const base = rock.clone().multiplyScalar(0.54).toArray();
    const r = 0.016 + seed() * 0.045;
    for (let j = 0; j < 5; j++) {
      const p = (t) => [x + Math.cos(t * 1.257) * r, 0.003, z + Math.sin(t * 1.257) * r];
      tri(p(j), p(j + 1), [x + r * 0.2, r * 0.61, z], base, rock.toArray());
    }
    if (i % 3) continue;
    for (let j = 0; j < n; j++) {
      const a = j * 2.4,
        dx = Math.cos(a),
        dz = Math.sin(a),
        u = x + 0.068 * dx,
        t = z + 0.068 * dz;
      const size = 0.08 + seed() * 0.18;
      const tip = new T.Color([0xcdb07e, 0x938a44, 0xceab5c][j % 3]).toArray();
      tri(
        [u, 0, t],
        [u + dz * 0.039, 0, t - dx * 0.039],
        [u + dx * size * 0.74, size, t + dz * size * 0.63],
        [0.047, 0.034, 0.014],
        tip,
      );
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const edge = new T.Mesh(
    geo,
    new T.MeshStandardMaterial({ side: T.DoubleSide, vertexColors: true, roughness: 1, envMapIntensity: 0.3 }),
  );
  edge.receiveShadow = true;
  scene.add(edge);
}

function serviceSigns(scene) {
  // Faded paint and grilles in the corners prevent the range ending in
  // perfectly smooth walls when the player turns through 180 degrees.
  const paint = map(1024, 384, (g, w, h) => {
    g.fillStyle = '#203c41';
    g.fillRect(0, 0, w, h);
    g.lineWidth = 8;
    g.strokeStyle = '#cfb780';
    g.strokeRect(23, 23, w - 46, h - 46);
    g.fillStyle = '#f2daa4';
    g.font = '700 185px Teko, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('RANGE  01', w / 2, 159, 880);
    g.fillStyle = '#ed9036';
    for (let i = 0; i < 21; i++) {
      const x = 66 + 43 * i;
      g.beginPath();
      g.moveTo(x, 267);
      g.lineTo(x + 28, 267);
      g.lineTo(x + 10, 303);
      g.lineTo(x - 18, 303);
      g.fill();
    }
    const random = rng(47);
    for (let i = 0; i < 1800; i++) {
      g.fillStyle = random() > 0.46 ? '#fff1' : '#14130942';
      g.fillRect(w * random(), h * random(), random() * 6 + 1, random() * 5 + 1);
    }
  });
  const m = new T.MeshStandardMaterial({ map: paint, roughness: 0.6, metalness: 0.14 });
  for (const side of [-1, 1]) {
    const o = new T.Mesh(new T.PlaneGeometry(1.35, 0.51), m);
    o.rotation.y = (-side * Math.PI) / 2;
    o.position.set(side * (half - 0.185), 1.79, -2);
    o.receiveShadow = true;
    scene.add(o);
  }
  const rear = new T.Mesh(new T.PlaneGeometry(2.28, 0.86), m);
  rear.position.set(0.2, 1.85, 3.76);
  rear.rotation.y = Math.PI;
  rear.receiveShadow = true;
  scene.add(rear);
}

function mountains(scene, tex) {
  const random = rng(524),
    positions = [],
    colors = [],
    uv = [];
  const cols = 336;
  for (let k = 0; k < 3; k++) {
    const radius = 20 + k * 7;
    const ring = [];
    for (let i = 0; i < cols; i++) {
      const a = (i / cols) * Math.PI * 2;
      const cliff = Math.sin(6 * a + k) + Math.sin(14 * a + k * 0.66) * 0.47 + Math.cos(25 * a + k) * 0.17;
      const ledge = clamp01(0.4 + Math.cos(13 * a + k) * 2.4);
      const chipped = 0.15 * Math.sin(63 * a) + 0.083 * Math.cos(97 * a) + 0.21 * Math.sin(39 * a + k);
      const peak = 2.92 + k * 2.23 + cliff * 1.22 + random() * 0.34 + ledge * 1.24 + chipped;
      const r = radius + random() * 0.77 + Math.cos(9 * a + k) * 0.54;
      const layers = [
        [-3.8, -0.75],
        [-2.1, 0.53],
        [-1.55, 0.65],
        [-0.8, 0.68],
        [-0.7, 0.83],
        [-0.28, 0.87],
        [0, 1],
        [2, 0.99],
      ];
      ring.push(
        layers.map(([d, y], j) => {
          const bump = random() * 0.25;
          const height = y * peak + (j > 1 ? 0.28 * Math.sin(17 * a + j * 0.2) : 0.12) + bump;
          return [Math.sin(a) * (r + d + bump), height, Math.cos(a) * (r + d + bump)];
        }),
      );
    }
    for (let i = 0; i < cols; i++) {
      const l = ring[i],
        r = ring[(i + 1) % cols];
      for (let j = 0; j < l.length - 1; j++) {
        const tint = new T.Color(
          [0xb48a75, 0xa15d3e, 0xd8a980, 0xa46a4c, 0xe8bc8d, 0xad7350, 0xd9b28c][j],
        ).multiplyScalar(0.82 + random() * 0.33);
        for (const [v, f] of [
          [l[j], 0],
          [l[j + 1], 0],
          [r[j], 1],
          [r[j], 1],
          [l[j + 1], 0],
          [r[j + 1], 1],
        ]) {
          positions.push(...v);
          uv.push((i + f) * 0.066, v[1] * 0.27);
          colors.push(tint.r, tint.g, tint.b);
        }
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  const mat = new T.MeshStandardMaterial({
    map: tex,
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 1,
    envMapIntensity: 0.22,
  });
  // World-space strata keep the bands continuous across face and UV seams.
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 ridge;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n ridge=position;');
    shader.fragmentShader =
      'varying vec3 ridge;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      #include <map_fragment>
      float h=ridge.y+sin(ridge.x*.33+ridge.z*.14)*.17+sin(ridge.x*1.9)*.032;
      float stripe=.84+.14*sin(h*14.)+.07*cos(h*43.);
      float seam=smoothstep(.69,.88,cos(h*7.4));
      diffuseColor.rgb *= stripe*(1.-.19*seam);
    `,
      );
  };
  scene.add(new T.Mesh(geo, mat));
}

function watchtower(b, x, z, offset) {
  const steel = 0x383733,
    beam = 0x574532;
  const h = 5.55 + offset;
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      b.box(x + i * 1.16, h / 2, z + j * 1.16, 0.15, h, 0.15, beam);
      b.box(x + i * 1.09, h + 0.96, z + j * 1.09, 0.11, 1.95, 0.11, beam);
      b.beam([x - i * 1.16, h - 2.7, z + j * 1.16], [x + i * 1.16, h, z + j * 1.16], 0.055, steel);
      b.beam([x + i * 1.16, h - 2.7, z - j * 1.16], [x + i * 1.16, h, z + j * 1.16], 0.055, steel);
      b.box(x + i * 1.65, h + 0.42, z + j * 1.6, 0.06, 0.88, 0.06, steel);
    }
  b.box(x, h, z, 3.6, 0.19, 3.6, beam);
  b.box(x, h + 0.53, z, 2.3, 0.96, 2.3, 0x8b7258);
  b.box(x, h + 2, z, 2.94, 0.15, 2.94, steel);
  b.box(x, h + 2.14, z, 2.4, 0.15, 2.4, 0x754b38);
  for (const sign of [-1, 1]) {
    b.box(x, h + 0.87, z + sign * 1.6, 3.32, 0.065, 0.065, steel);
    b.box(x + sign * 1.65, h + 0.87, z, 0.065, 0.065, 3.2, steel);
    b.box(x, h + 1.1, z + sign * 1.115, 2.42, 0.1, 0.17, steel);
  }
  b.box(x + 0.95, h + 3.25, z, 0.05, 2.4, 0.05, steel);
  b.box(x + 0.95, h + 4.42, z, 0.12, 0.17, 0.12, 0xf4653d);
  b.box(x + 0.95, h + 3.7, z, 0.77, 0.035, 0.035, steel);
}

function yardDetails(scene) {
  const b = batch(scene),
    iron = 0x383a38,
    rail = 0x68513c,
    sandstone = 0xb68f67;
  const accent = 0xbf491e,
    teal = 0x315759;
  watchtower(b, -6.4, -18, -0.12);
  // A service building closes the arc behind the player when turning around.
  b.box(0, 2.22, 4.15, 8.4, 4.5, 0.35, 0x967d60);
  b.box(0, 3.53, 3.46, 8.4, 0.22, 1.35, iron);
  b.box(0.2, 1.38, 3.94, 3.5, 2.85, 0.15, teal);
  for (let i = 0; i < 20; i++) b.box(0.2, 0.18 + i * 0.13, 3.83, 3.5, 0.027, 0.06, iron);
  for (const side of [-1, 1]) {
    const x = half * side;
    b.box(x, roof + 0.06, -4, 0.46, 0.18, 16.6, sandstone);
    b.box(x, 0.15, -4, 0.22, 0.3, 16.6, 0x7e6953);
    for (const z of [-11.9, -8, -4, 0, 3.9]) {
      b.box(x, 1.52, z, 0.42, 3.18, 0.35, sandstone);
      b.box(x, 3.19, z, 0.6, 0.25, 0.55, 0x967455);
      b.box(x - side * 0.192, 0.46, z, 0.12, 0.87, 0.43, teal);
    }
    // Recessed service grilles and overhanging slatted sunshades.
    for (const z of [-9.86, -5.95, 1.9]) {
      b.box(x - side * 0.042, 2.12, z, 0.09, 1.16, 1.64, 0x1c2527);
      for (let j = 0; j < 9; j++)
        b.box(x - side * 0.11, 1.65 + 0.114 * j, z, 0.09, 0.068, 1.57, teal, 0, 0, 0.38 * side);
      b.box(x - side * 0.13, 1.52, z, 0.29, 0.115, 1.87, rail);
      b.box(x - side * 0.21, 2.78, z, 0.56, 0.115, 2.06, rail);
      for (const d of [-0.92, 0.92]) {
        b.box(x - side * 0.14, 2.12, z + d, 0.22, 1.24, 0.105, rail);
        b.beam([x - side * 0.13, 2.4, z + d], [x - side * 0.48, 2.75, z + d], 0.033, iron);
      }
    }
    for (const z of [-10.9, -4.1, 2]) {
      b.box(x, 3.55, z, 0.11, 1.45, 0.11, iron);
      b.box(x, 4.28, z, 0.18, 0.1, 0.18, accent);
    }
    b.box(x, 3.72, -4.45, 0.055, 0.055, 13, iron);
    b.box(x, 4.05, -4.45, 0.055, 0.055, 13, iron);
    // Cable conduits, shuttered doors, perimeter structure.
    b.box(x - side * 0.09, 1.01, -4, 0.08, 0.07, 16, iron);
    b.box(x - side * 0.07, 1.58, -2, 0.14, 2.67, 2.3, teal);
    for (let j = 0; j < 18; j++) b.box(x - side * 0.15, 0.37 + 0.137 * j, -2, 0.04, 0.014, 2.28, iron);
    b.box(x - side * 0.15, 2.96, -2, 0.42, 0.16, 2.75, rail);
    for (const z of [-8, -3.95, 0.02]) {
      b.box(x - side * 0.31, 3.18, z, 0.91, 0.12, 0.15, rail);
      b.beam([x - side * 0.18, 2.58, z], [x - side * 0.63, 3.16, z], 0.05, rail);
    }
    const tx = side * 3.05;
    b.box(tx, 2.16, WALL_Z + 0.14, 0.1, 4.32, 0.12, iron);
    b.box(tx, 4.22, WALL_Z + 0.1, 0.95, 0.33, 0.17, iron, -0.22);
  }
  b.box(0, roof + 0.07, WALL_Z, half * 2, 0.17, 0.47, sandstone);
  b.box(0, 0.11, WALL_Z + 0.04, half * 2, 0.22, 0.14, rail);
  b.box(0, 2.89, WALL_Z + 0.14, half * 2, 0.11, 0.13, iron);
  // The backstop casts its own shadow on the masonry.
  b.box(0, 1.55, WALL_Z + 0.08, 1.46, 1.93, 0.15, iron);
  b.box(0, 2.54, WALL_Z + 0.16, 1.65, 0.09, 0.22, rail);
  for (const x of [-0.66, 0.66]) b.box(x, 1.34, WALL_Z + 0.08, 0.09, 2.62, 0.08, iron);
  // A striped fabric shelter above the firing position.
  for (let i = 0; i < 9; i++) {
    b.box(-3.6 + i * 0.9, 4.56, 1.85, 0.91, 0.065, 4.24, i % 2 ? 0xd09a69 : 0xad5429, -0.09, 0.0, -0.015);
  }
  b.box(0, 4.28, -0.21, 8.12, 0.19, 0.17, iron);
  for (const side of [-1, 1]) b.box(side * 3.7, 2.1, -0.18, 0.18, 4.32, 0.18, iron);
  // Bolts, protective bars and cable rolls on the rear wall.
  for (const side of [-1, 1]) {
    b.box(2.37 * side, 1.29, 3.78, 0.12, 2.58, 0.18, iron);
    b.box(2.37 * side, 0.89, 3.65, 0.14, 0.22, 0.13, accent);
    b.box(2.96 * side, 2.04, 3.8, 0.82, 1.26, 0.18, teal);
    b.box(2.96 * side, 2.04, 3.68, 0.64, 0.92, 0.06, iron);
    for (let i = 0; i < 6; i++) b.box(2.96 * side, 1.68 + 0.142 * i, 3.6, 0.75, 0.036, 0.12, rail);
    for (let i = 0; i < 8; i++) b.box(side * 3.59, 0.12, i * 2 - 11, 0.21, 0.25, 0.12, rail);
    for (const z of [-7.9, -3.93]) {
      b.box(side * 3.6, 1.36, z, 0.14, 0.48, 0.29, iron);
      b.box(side * 3.51, 1.44, z, 0.06, 0.083, 0.21, accent);
    }
    // Paired cables trailing from the tower.
    const p = Array.from(
      { length: 10 },
      (_, i) => new V(side * (4 + i * 0.61), 4.32 - 0.77 * Math.sin(i * 0.35) + i * 0.257, -7 - i * 1.14),
    );
    for (let i = 0; i < 2; i++) {
      b.add(new T.TubeGeometry(new T.CatmullRomCurve3(p), 19, 0.012, 4), iron, 0, -0.22 * i, 0);
    }
    b.box(side * 9.55, 3.15, -17.26, 0.18, 7.1, 0.18, rail);
    b.box(side * 9.55, 6.58, -17.26, 1.63, 0.15, 0.15, rail);
  }
  const trim = b.finish();
  ageTrim(trim);
  trim.userData.sound = 'metal';
  return trim;
}

function bunting(scene) {
  const colors = [],
    pos = [],
    phase = [];
  const wire = batch(scene, { cast: false });
  for (const [z, y, slope] of [
    [-10.93, 4.51, 0.55],
    [-6.12, 4.63, -0.42],
  ]) {
    const rope = (t) => [(t - 0.5) * 8, y + slope * (t - 0.5) - 0.75 * Math.sin(t * Math.PI), z + t * 0.28];
    const path = new T.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => new V(...rope(i / 8))));
    wire.add(new T.TubeGeometry(path, 28, 0.013, 5), 0x4a4035, 0, 0, 0);
    for (let i = 0; i < 17; i++) {
      const t = (i + 0.48) / 17;
      const a = rope(t - 0.018),
        b = rope(t + 0.018),
        c = rope(t);
      c[1] -= 0.39 + Math.sin(i * 7) * 0.04;
      c[2] += 0.055;
      const col = new T.Color([0xc44418, 0xf8a931, 0xe4cd98, 0x334f54][i % 4]);
      pos.push(...a, ...b, ...c);
      phase.push(0, 0, 1);
      for (let k = 0; k < 3; k++) colors.push(col.r, col.g, col.b);
    }
  }
  wire.finish();
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const flags = new T.Mesh(
    geo,
    new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 1 }),
  );
  flags.receiveShadow = true;
  scene.add(flags);
  return { geo, pos, phase };
}

// Soft occlusion at wall bases and inside corners, baked into the grid vertices.
// The normal / roughness maps that arrive later use the exact same UV transform.
function surface(texture, u, v, tint, normal) {
  texture.repeat.set(u, v);
  return new T.MeshStandardMaterial({
    map: texture,
    color: tint,
    roughness: 0.94,
    vertexColors: true,
    envMapIntensity: 0.42,
    normalScale: new T.Vector2(normal, normal),
    aoMapIntensity: 0.82,
  });
}

function panel(range, material, w, h, x, y, z, ry, floor = false) {
  const geo = new T.PlaneGeometry(w, h, 32, 24);
  const p = geo.attributes.position;
  const colors = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const dx = Math.abs(p.getX(i)),
      dy = p.getY(i);
    const inset = floor ? Math.min(half - dx, 8 - Math.abs(dy)) : Math.min(w * 0.5 - dx, h * 0.5 + dy);
    const ao = 0.42 + 0.58 * (1 - Math.exp(-Math.max(0, inset) * 5));
    const glaze = floor ? 1 : 0.84 + 0.16 * clamp01(0.5 + dy / h);
    colors.set([ao * glaze, ao * glaze, ao * glaze], 3 * i);
  }
  geo.setAttribute('color', new T.BufferAttribute(colors, 3));
  const o = new T.Mesh(geo, material);
  o.position.set(x, y, z);
  o.rotation.set(floor ? -Math.PI / 2 : 0, ry, 0);
  o.userData.sound = floor ? 'sand' : 'stone';
  o.receiveShadow = true;
  // Allow sunlight through the open top, but never through the walls.
  o.castShadow = !floor;
  range.scene.add(o);
  range.solids.push(o);
}

function markings(scene) {
  const seed = rng(321);
  function wear(g, w, h) {
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = '#000';
    for (let i = 0; i < 3800; i++) {
      g.globalAlpha = seed() * 0.85;
      g.fillRect(seed() * w, seed() * h, seed() * 8 + 1, seed() * 3 + 0.75);
    }
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
  }
  const lineMap = map(768, 2048, (g, w, h) => {
    g.fillStyle = '#f9bf33';
    g.fillRect(18, 0, 13, h);
    g.fillRect(w - 31, 0, 13, h);
    for (let m = 0; m < 12; m++) {
      const y = h * (1 - m / 12);
      const len = m % 5 === 0 ? w - 60 : 39;
      g.fillRect(30, y, len, 7);
      if (m % 5) g.fillRect(w - 69, y, len, 7);
    }
    for (let i = 0; i < 16; i++) {
      g.fillRect(w / 2 - 1.5, (h * i) / 16, 3, 48);
    }
    wear(g, w, h);
  });
  const ink = new T.MeshStandardMaterial({
    map: lineMap,
    roughness: 1,
    transparent: true,
    depthWrite: false,
    opacity: 0.8,
    envMapIntensity: 0.24,
  });
  const lane = new T.Mesh(new T.PlaneGeometry(4.2, 12), ink);
  lane.position.set(0, 0.003, -6);
  lane.rotation.x = -Math.PI / 2;
  lane.receiveShadow = true;
  scene.add(lane);
  const stencil = map(1024, 384, (g, w, h) => {
    g.fillStyle = '#964626';
    g.fillRect(24, 53, 9, 267);
    g.fillRect(991, 53, 9, 267);
    g.font = 'bold 286px "Teko",sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('01', 512, 206, 512);
    for (const side of [-1, 1]) {
      g.save();
      g.translate(w / 2 + side * 304, 192);
      g.scale(side * 1.1, 1.1);
      for (let i = 0; i < 3; i++) {
        const a = 50 * i;
        g.beginPath();
        for (const [x, y] of [
          [0, -60],
          [34, -60],
          [10, 0],
          [34, 60],
          [0, 60],
          [-24, 0],
        ])
          g.lineTo(x + a, y);
        g.fill();
      }
      g.restore();
    }
    wear(g, w, h);
  });
  const number = new T.MeshStandardMaterial({
    map: stencil,
    transparent: true,
    depthWrite: false,
    opacity: 0.85,
    roughness: 1,
    envMapIntensity: 0.25,
  });
  for (const side of [-1, 1]) {
    const o = new T.Mesh(new T.PlaneGeometry(2.32, 1.06), number);
    o.position.set(side * 2.17, 1.96, WALL_Z + 0.024);
    o.receiveShadow = true;
    scene.add(o);
  }
}

function contacts(scene) {
  const soft = map(64, 64, (g) => {
    const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(21,15,16,.85)');
    gradient.addColorStop(0.38, 'rgba(28,19,15,.56)');
    gradient.addColorStop(1, 'rgba(35,25,19,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 64, 64);
  });
  const mat = new T.MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false, opacity: 0.73 });
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(1, 1), mat, 32);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  scene.add(mesh);
  const ghost = new T.Object3D();
  function place(i, x, z, w, l, angle = 0) {
    ghost.position.set(x, 0.007, z);
    ghost.rotation.set(-Math.PI / 2, 0, angle);
    ghost.scale.set(w, l, 1);
    ghost.updateMatrix();
    mesh.setMatrixAt(i, ghost.matrix);
    mesh.instanceMatrix.needsUpdate = true;
    mesh.count = Math.max(mesh.count, i + 1);
  }
  for (let i = 0; i < 3; i++) place(i, 0, 0, 0, 0);
  return {
    place,
    add(x, z, w, l, angle) {
      place(mesh.count, x, z, w, l, angle);
    },
  };
}

function floodlights(scene) {
  const emissive = new T.MeshStandardMaterial({
    color: 0x97a2a1,
    emissive: 0xffd899,
    metalness: 0.3,
    roughness: 0.4,
  });
  const halo = map(128, 128, (g) => {
    const h = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    h.addColorStop(0, '#fff7ca');
    h.addColorStop(0.22, 'rgba(255,191,97,.46)');
    h.addColorStop(1, 'rgba(255,180,88,0)');
    g.fillStyle = h;
    g.fillRect(0, 0, 128, 128);
  });
  const glow = new T.SpriteMaterial({
    map: halo,
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  for (const side of [-1, 1]) {
    const lamp = new T.Mesh(new T.BoxGeometry(0.86, 0.25, 0.075), emissive);
    lamp.position.set(3.05 * side, 4.22, WALL_Z + 0.185);
    lamp.rotation.x = -0.22;
    const sprite = new T.Sprite(glow);
    sprite.position.copy(lamp.position);
    sprite.position.z += 0.095;
    sprite.scale.set(2.7, 1.32, 1);
    scene.add(lamp, sprite);
  }
  // One broad light rather than a point source per bulb.
  const fill = new T.PointLight(0xffd2a0, 0, 12, 2);
  fill.position.set(0, 4.9, -8.9);
  scene.add(fill);
  return { emissive, glow, fill };
}

export function buildCourt(range, tex, target, floorLabel) {
  const s = range.scene;
  range.sun = new T.DirectionalLight();
  const sun = range.sun;
  sun.target.position.set(0, 0, -5.5);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -8.7, right: 8.7, bottom: -8.7, top: 8.7, near: 0.3, far: 36 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.012;
  sun.shadow.bias = -0.00018;
  range.hemi = new T.HemisphereLight();
  s.add(sun, sun.target, range.hemi);
  range.sky = atmosphere(s);
  mountains(s, tex.sand);
  range.surfaces = {
    brick: surface(tex.brick, 2.35, 1, 0xd9c3a2, 1.1),
    plaster: surface(tex.plaster, 5, 1, 0xdcb68e, 1.35),
    sand: surface(tex.sand, 2.6, 4.9, 0xe0bc93, 0.8),
  };
  const { brick, plaster, sand } = range.surfaces;
  plaster.bumpMap = wear();
  plaster.bumpScale = 0.042;
  plaster.onBeforeCompile = (shader) => {
    // The source plaster has little variation. Mix a second, finer layer
    // of distress into the albedo even when the normal map is enabled.
    shader.uniforms.mottle = { value: wearMap };
    shader.fragmentShader =
      'uniform sampler2D mottle;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        '#include <map_fragment>\n diffuseColor.rgb *= .34 + texture2D(mottle, vMapUv * vec2(2.,1.9)).rgb;',
      );
  };
  panel(range, sand, 8.2, 16.1, 0, 0, -4, 0, true);
  panel(range, brick, half * 2, roof, 0, roof / 2, WALL_Z, 0);
  for (const side of [-1, 1]) panel(range, plaster, 16, roof, half * side, roof / 2, -4, (-side * Math.PI) / 2);
  range.solids.push(yardDetails(s));
  perimeter(s);
  serviceSigns(s);
  range.lamps = floodlights(s);
  range.flags = bunting(s);
  range.contacts = contacts(s);
  markings(s);
  const board = new T.Mesh(
    new T.PlaneGeometry(1.33, 1.78),
    new T.MeshStandardMaterial({ map: target, roughness: 0.95, color: 0xefe4cf, envMapIntensity: 0.45 }),
  );
  board.position.set(0, 1.55, WALL_Z + 0.163);
  board.receiveShadow = true;
  board.userData.sound = 'paper';
  range.solids.push(board);
  s.add(board);
  for (const z of [-5, -10]) {
    const mark = new T.Mesh(
      new T.PlaneGeometry(0.86, 0.45),
      new T.MeshStandardMaterial({
        map: floorLabel(-z + 'm'),
        transparent: true,
        depthWrite: false,
        roughness: 1,
      }),
    );
    mark.position.set(-1.37, 0.005, z + 0.34);
    mark.rotation.x = -Math.PI / 2;
    mark.receiveShadow = true;
    s.add(mark);
  }
  const r = rng(823);
  const dust = new T.BufferGeometry();
  const xyz = new Float32Array(3 * 110);
  for (let i = 0; i < xyz.length; i += 3) {
    xyz[i] = r() * 6.6 - 3.3;
    xyz[i + 1] = r() * 4.2;
    xyz[i + 2] = -r() * 10 - 1.45;
  }
  dust.setAttribute('position', new T.BufferAttribute(xyz, 3));
  range.pollen = new T.Points(
    dust,
    new T.PointsMaterial({
      color: 0xffe2a9,
      size: 0.013,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  s.add(range.pollen);
}

export function applyLighting(range, i) {
  const { sky, hemi, sun, lamps } = range,
    theme = lights[i] || lights[0];
  sun.position.set(...theme.pos);
  sun.color.setHex(theme.sun);
  sun.intensity = theme.power;
  hemi.color.setHex(theme.hemi);
  hemi.groundColor.setHex(theme.floor);
  hemi.intensity = theme.fill * 2.25;
  range.renderer.toneMappingExposure = theme.exposure;
  sky.zenith.value.setHex(theme.sky);
  sky.horizon.value.setHex(theme.horizon);
  // Frame the warm disc inside the vertical FOV while keeping its azimuth
  // in line with the key light. The other chapters use the exact light ray.
  sky.sun.value.copy(sun.position).sub(sun.target.position);
  sky.sun.value.y *= theme.skyElevation ?? 1;
  sky.sun.value.normalize();
  sky.power.value = theme.power;
  range.scene.fog.color.setHex(theme.fog);
  range.scene.fog.far = theme.distance;
  for (const m of Object.values(range.surfaces)) m.envMapIntensity = theme.bounce;
  lamps.emissive.emissiveIntensity = [0.14, 1.45, 4][i];
  lamps.glow.opacity = [0, 0.15, 0.88][i];
  lamps.fill.intensity = [0, 5, 29][i];
}

const props = {
  crate: [
    [-3.02, -3.47, 0.27, 1.58],
    [-3.02, -3.47, -0.14, 1.5, 0.51],
    [2.99, -11.15, 0.13, 1.52],
  ],
  barrel: [
    [2.98, -4.33, 0.27, 1.21],
    [3.19, -5.18, 0.94, 1.1],
    [-2.86, -10.87, 0.14, 1.1],
  ],
  militaryCrate: [
    [-3.04, -8.18, 1.71, 1.55],
    [3.06, -8.72, -1.69, 1.53],
  ],
  jerrycan: [
    [-2.69, -4.25, 0.7, 1.21],
    [2.7, -10.38, -0.55, 1.18],
  ],
};

export function placeProps(range, key, model) {
  model.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(model);
  const size = bounds.getSize(new V());
  for (const [x, z, angle, scale, y = 0] of props[key]) {
    const o = model.clone(true);
    o.position.set(x, y - bounds.min.y * scale, z);
    o.rotation.y = angle;
    o.scale.setScalar(scale);
    o.traverse((child) => {
      if (!child.isMesh) return;
      child.castShadow = child.receiveShadow = true;
      child.material.envMapIntensity = 0.55;
      child.userData.sound = key === 'crate' || key === 'militaryCrate' ? 'wood' : 'metal';
      range.solids.push(child);
    });
    range.scene.add(o);
    o.updateMatrixWorld(true);
    if (!y) range.contacts.add(x, z, size.x * scale * 1.65, size.z * scale * 1.75, angle);
  }
}

export function updateCourt(range, dt) {
  const { flags, pollen, contacts, app } = range;
  const t = app.t;
  if (dt > 0 && range.quality !== 'low') {
    const a = flags.geo.attributes.position;
    for (let i = 2; i < flags.phase.length; i += 3) {
      const gust = Math.sin(2.7 * t + i * 0.68) + 0.55 * Math.sin(6.1 * t + i * 0.42);
      a.setZ(i, flags.pos[i * 3 + 2] + 0.097 * gust);
      a.setY(i, flags.pos[i * 3 + 1] + 0.032 * gust * gust);
    }
    a.needsUpdate = true;
    pollen.position.set(0.31 * Math.sin(t * 0.51), 0.26 * Math.sin(t * 0.28), 0.21 * Math.cos(0.57 * t));
  }
  pollen.visible = range.quality !== 'low';
  range.dummies.forEach((d, i) => {
    const p = d.root.position;
    const width = d.active ? 0.78 * clamp01(d.spawnT * 3) : 0;
    const length = d.active ? 0.55 + 1.75 * Math.sin(d.phi) : 0;
    contacts.place(i, p.x, p.z - (length - 0.55) * 0.47, width, length);
  });
}

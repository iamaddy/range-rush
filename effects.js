import * as T from './vendor/engine.js';

// A single instanced draw for every spent case, including the ones at rest.
// Bodies, shoulder, lip, groove and primer share a brass material.
export function makeCases(capacity) {
  const parts = [];
  function ring(top, bottom, height, y, color, open = false) {
    const g = new T.CylinderGeometry(top / 1000, bottom / 1000, height / 1000, 14, 1, open);
    const data = new Float32Array(g.attributes.position.count * 3);
    const tint = new T.Color(color);
    for (let i = 0; i < data.length; i += 3) tint.toArray(data, i);
    g.setAttribute('color', new T.BufferAttribute(data, 3));
    g.translate(0, y / 1000, 0);
    parts.push(g);
  }
  ring(6, 6.1, 24, -3.5, 0xefbb50);
  ring(4.2, 6, 3, 10, 0xffdb8a);
  ring(4.2, 4.2, 6, 14.5, 0xe0a74c, true);
  ring(3.6, 3.6, 0.1, 17.1, 0x362518);
  ring(4.35, 4.35, 0.7, 17.5, 0xffdf8c, true);
  ring(4.9, 4.9, 1.8, -16.2, 0x856127);
  ring(6.15, 6.15, 1.8, -17.9, 0xffcd65);
  ring(2.7, 2.7, 0.3, -18.9, 0x9a773c);
  const g = T.mergeGeometries(parts);
  for (const part of parts) part.dispose();
  const material = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.81, roughness: 0.31 });
  const brass = new T.InstancedMesh(g, material, capacity);
  brass.frustumCulled = false;
  brass.count = 0;
  brass.instanceMatrix.setUsage(T.DynamicDrawUsage);
  return brass;
}

// Soft expanding muzzle gas. Each particle moves in world space so looking
// away leaves the plume downrange. A small fixed ring buffer is enough for
// automatic fire. The shader only runs for a fraction of a second per shot.
export class MuzzleSmoke {
  constructor(scene) {
    this.next = 0;
    this.time = 0;
    const g = new T.BufferGeometry();
    const count = 18;
    for (const [key, size] of [
      ['position', 3],
      ['velocity', 3],
      ['born', 2],
    ]) {
      const a = new T.BufferAttribute(new Float32Array(count * size), size);
      g.setAttribute(key, a.setUsage(T.DynamicDrawUsage));
    }
    this.attributes = g.attributes;
    this.clock = { value: 0 };
    this.size = { value: 1 };
    const material = new T.ShaderMaterial({
      depthWrite: false,
      transparent: true,
      uniforms: { clock: this.clock, screen: this.size },
      vertexShader: `
        uniform float clock, screen;
        attribute vec2 born;
        attribute vec3 velocity;
        varying float age, phase;
        void main(){
          age=(clock-born.x)/.52;
          phase=born.y;
          if(age<0. || age>1.) {
            gl_Position=vec4(2.,2.,2.,1.);
            gl_PointSize=1.;
            return;
          }
          vec3 p=position+velocity*(1.-exp(-age*2.5));
          p.y+=age*age*.12;
          vec4 v=modelViewMatrix*vec4(p,1.);
          gl_PointSize=clamp((.065+.22*age)*screen*projectionMatrix[1][1]/max(.04,-v.z),2.,210.);
          gl_Position=projectionMatrix*v;
        }`,
      fragmentShader: `
        varying float age, phase;
        void main() {
          vec2 p=gl_PointCoord*2.-1.;
          float a=phase+age*2.;
          p+=.15*sin(p.yx*4.+a)+.045*cos(p.yx*10.+a);
          float mask=1.-smoothstep(.02,.87,dot(p,p));
          float opacity=.2*smoothstep(0.,.12,age)*(1.-age)*(1.-age);
          gl_FragColor=vec4(mix(vec3(.72,.62,.5),vec3(.5,.52,.55),age),mask*opacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new T.Points(g, material);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.clear();
  }
  emit(point, dir) {
    const { position, velocity, born } = this.attributes;
    for (let k = 0; k < 3; k++) {
      const i = this.next;
      this.next = (i + 1) % born.count;
      const speed = 0.12 + 0.105 * k;
      position.setXYZ(i, point.x, point.y, point.z);
      velocity.setXYZ(
        i,
        dir.x * speed + (Math.random() - 0.47) * 0.17,
        dir.y * speed + 0.038 + Math.random() * 0.084,
        dir.z * speed + (Math.random() - 0.5) * 0.1,
      );
      born.setXY(i, this.time, Math.random() * 6.28);
    }
    position.needsUpdate = velocity.needsUpdate = born.needsUpdate = true;
    this.mesh.visible = true;
    this.until = this.time + 0.52;
  }
  update(dt, height) {
    this.time += dt;
    this.mesh.visible = this.time < this.until;
    this.clock.value = this.time;
    this.size.value = height * 0.5;
  }
  clear() {
    this.mesh.visible = false;
    this.until = 0;
    this.attributes.born.array.fill(-1);
    this.attributes.born.needsUpdate = true;
  }
}

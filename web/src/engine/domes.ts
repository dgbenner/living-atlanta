// City landmark domes (e.g. the Minnesota State Capitol and the Cathedral of Saint Paul in MSP).
// Each is a half-sphere dome on a drum, built once and seated on the terrain. They use the engine's own
// lighting shader (lit/fog from env.ts) so the real sun, sky and lamps light them like everything else.
// Defined per city in city.json `domes`; nothing is baked, so adding one needs no re-bake.
import * as THREE from 'three';
import { COMMON_FRAG, COMMON_VERT, U } from './env.ts';
import { CITY } from '../../../shared/city.ts';
import { toX, toZ } from '../../../shared/geo.ts';

const domeMat = new THREE.ShaderMaterial({
  uniforms: { ...U },
  vertexShader: COMMON_VERT + /* glsl */ `attribute vec3 col; attribute float emit; varying vec3 vW; varying vec3 vN; varying vec3 vC; varying float vE;
    void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); vC=col; vE=emit; gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: COMMON_FRAG + /* glsl */ `varying vec3 vW; varying vec3 vN; varying vec3 vC; varying float vE;
    void main(){ vec3 N=normalize(vN); vec3 c=lit(vC,N,vW,mix(.72,1.,N.y*.5+.5)); c+=vC*uLamps*.12; if(vE>.5) c+=vC*(uLamps*5.+1.3); gl_FragColor=vec4(fog(c,vW,cameraPosition),1.); }`,
});

function tint(geo: THREE.BufferGeometry, color: THREE.Color, emit: number): THREE.BufferGeometry {
  const n = geo.attributes.position.count, col = new Float32Array(n * 3), em = new Float32Array(n);
  for (let i = 0; i < n; i++) { col[i * 3] = color.r; col[i * 3 + 1] = color.g; col[i * 3 + 2] = color.b; em[i] = emit; }
  geo.setAttribute('col', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('emit', new THREE.BufferAttribute(em, 1));
  return geo;
}

type Spec = { baseR: number; baseH: number; drumR: number; drumH: number; domeR: number; dome: string; stone: string; columns: boolean; gold: boolean; domeEmit?: number };
const KINDS: Record<string, Spec> = {
  // white marble dome, columned drum, gold lantern — ~60 m
  capitol: { baseR: 26, baseH: 12, drumR: 15, drumH: 28, domeR: 16, dome: '#e9e4d6', stone: '#dcd7c8', columns: true, gold: true },
  // gold-leaf dome on a granite drum (Georgia State Capitol) — ~55 m
  goldcapitol: { baseR: 24, baseH: 11, drumR: 14, drumH: 26, domeR: 15, dome: '#d4af37', stone: '#d9d3c5', columns: true, gold: true, domeEmit: 0.4 },
  // broad weathered-copper dome on a heavier drum — ~56 m
  cathedral: { baseR: 30, baseH: 18, drumR: 20, drumH: 14, domeR: 22, dome: '#74a98e', stone: '#c9bfa8', columns: false, gold: false },
};

function buildDome(kind: string): THREE.Group {
  const s = KINDS[kind] ?? KINDS.capitol, g = new THREE.Group();
  const stone = new THREE.Color(s.stone), domeC = new THREE.Color(s.dome), gold = new THREE.Color('#d9b25a');
  const ribC = s.domeEmit ? new THREE.Color(s.dome).multiplyScalar(0.82) : stone; // on a metallic dome the meridian ribs read as a darker tone of the dome, not granite
  const add = (geo: THREE.BufferGeometry, color: THREE.Color, y: number, emit = 0) => { const m = new THREE.Mesh(tint(geo, color, emit), domeMat); m.position.y = y; g.add(m); return m; };
  add(new THREE.CylinderGeometry(s.baseR, s.baseR * 1.04, s.baseH, 40), stone, s.baseH / 2);
  add(new THREE.CylinderGeometry(s.drumR, s.drumR * 1.03, s.drumH, 48), stone, s.baseH + s.drumH / 2);
  if (s.columns) {
    const n = 24, cr = s.drumR * 1.02;
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, c = add(new THREE.CylinderGeometry(s.drumR * 0.045, s.drumR * 0.05, s.drumH * 0.92, 8), stone, s.baseH + s.drumH / 2); c.position.x = Math.cos(a) * cr; c.position.z = Math.sin(a) * cr; }
    const ent = add(new THREE.TorusGeometry(cr, s.drumR * 0.05, 7, 40), stone, s.baseH + s.drumH * 0.98); ent.rotation.x = Math.PI / 2;
  }
  const yD = s.baseH + s.drumH;
  add(new THREE.SphereGeometry(s.domeR, 44, 26, 0, Math.PI * 2, 0, Math.PI / 2), domeC, yD, s.domeEmit ?? 0);
  const ribN = 16;
  for (let i = 0; i < ribN; i++) { const r = add(new THREE.TorusGeometry(s.domeR * 1.004, s.domeR * 0.013, 6, 22, Math.PI / 2), ribC, yD, (s.domeEmit ?? 0) * 0.6); r.rotation.y = (i / ribN) * Math.PI * 2; }
  const ring = add(new THREE.TorusGeometry(s.domeR, s.domeR * 0.03, 8, 44), ribC, yD, (s.domeEmit ?? 0) * 0.6); ring.rotation.x = Math.PI / 2;
  const lanC = s.gold ? gold : domeC, lanH = s.domeR * 0.34, lanE = s.gold ? 1 : 0.4;
  add(new THREE.CylinderGeometry(s.domeR * 0.17, s.domeR * 0.2, lanH, 14), lanC, yD + s.domeR + lanH / 2 - 1, lanE);
  add(new THREE.SphereGeometry(s.domeR * 0.2, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), lanC, yD + s.domeR + lanH - 1, lanE);
  add(new THREE.SphereGeometry(s.domeR * 0.05, 10, 8), gold, yD + s.domeR + lanH + s.domeR * 0.12 - 1, 1);
  return g;
}

/** Place every dome this city declares, seated on the terrain. Call once terrain height is available. */
export function addCityDomes(scene: THREE.Scene, heightAt: (x: number, z: number) => number): void {
  for (const d of CITY.domes ?? []) {
    const x = d.x ?? toX(d.lon ?? 0), z = d.z ?? toZ(d.lat ?? 0), g = buildDome(d.kind);
    g.position.set(x, Math.max(0, heightAt(x, z)), z);
    if (typeof d.rot === 'number') g.rotation.y = (d.rot * Math.PI) / 180;
    scene.add(g);
  }
}

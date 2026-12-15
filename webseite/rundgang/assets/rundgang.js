// Rundgang Gabriel's – stationsbasierter 3D-Rundgang (three.js, ohne externe Abhängigkeiten zur Laufzeit)
import * as THREE from './three.module.min.js';

THREE.ColorManagement.enabled = false;

const GRAD = Math.PI / 180;
const $ = id => document.getElementById(id);
const klemme = (x, a, b) => Math.min(b, Math.max(a, x));
const mische = (a, b, t) => a + (b - a) * t;
const weich = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const stufe = (a, b, x) => { const t = klemme((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const RUHIG = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------------------ Stationen */
// Außen: Kamerastandpunkte in der modellierten Szene. Innen: je ein Foto, als Raum projiziert.
// hfov = angenommener Bildwinkel des Fotos, hy = Höhe des Horizonts im Bild (0 oben … 1 unten),
// fx = Lage des Fluchtpunkts (0 links … 1 rechts), marke = Stelle im Bild für den Weiter-Punkt.
const STATIONEN = [
  { id: 'aussen', titel: 'Vor dem Gabriel’s', zeile: 'Café · Pizzeria · Ristorante in Postbauer-Heng.', aussen: true, markeWort: 'Zum Eingang' },
  { id: 'eingang', titel: 'Am Eingang', zeile: 'Gennaro heißt alle Gäste willkommen.', aussen: true, markeWort: 'Eintreten' },
  { id: 'herein', titel: 'Hereinspaziert', zeile: 'Der Blick vom Eingang an der Theke entlang.', foto: 'raum-hoch.jpg', hfov: 56, hy: .40, fx: .52, raum: [1.5, 1.25, 1.3, 2.5, 9], marke: [.30, .50] },
  { id: 'theke', titel: 'Die Theke', zeile: 'Kaffeemaschine, Gläser und eine lange Reihe Flaschen.', foto: 'theke.jpg', hfov: 75, hy: .47, fx: 1.0, raum: [1.5, 1.2, 2, 3, 8], marke: [.74, .66] },
  { id: 'bar', titel: 'An der Bar', zeile: 'Hocker an der beleuchteten Theke.', foto: 'bar-hoch.jpg', hfov: 56, hy: .33, fx: 1.3, raum: [1.5, 1.2, 2, 2.5, 7], marke: [.86, .50] },
  { id: 'fass', titel: 'Am Weinfass', zeile: 'Weinflaschen auf dem Fass, dahinter das Bild der Piazza.', foto: 'fass-piazza.jpg', hfov: 50, hy: .42, fx: .5, raum: [1.4, 1.3, 3, 3, 2.6], marke: [.14, .72] },
  { id: 'gastraum', titel: 'Der Gastraum', zeile: 'Tische an der Sitzbank, dahinter das Weinregal.', foto: 'gastraum.jpg', hfov: 75, hy: .47, fx: .25, raum: [1.5, 1.2, 2.5, 4, 8], marke: [.70, .44] },
  { id: 'weinregal', titel: 'Das Weinregal', zeile: 'Flaschen zwischen hellem Holz als Raumteiler.', foto: 'weinregal.jpg', hfov: 50, hy: .50, fx: .5, raum: [1.4, 1.3, 3, 3, 3], marke: [.52, .55] },
  { id: 'speiseraum', titel: 'Der Speiseraum', zeile: 'Der Raum hinter dem Weinregal mit Tischen bis ans Fenster.', foto: 'speiseraum.jpg', hfov: 78, hy: .40, fx: .45, raum: [1.6, 1.2, 4, 4, 7], marke: [.86, .52] },
  { id: 'zurueck', titel: 'Blick zum Eingang', zeile: 'Stehtische am Fenster, rechts die Tür.', foto: 'gastraum-eingang.jpg', hfov: 78, hy: .42, fx: .55, raum: [1.5, 1.2, 3, 3.5, 9], marke: [.62, .72] },
  { id: 'ganz', titel: 'Das ganze Lokal', zeile: 'Speiseraum, Weinregal und Theke auf einen Blick.', foto: 'lokal-panorama-2.jpg', hfov: 100, hy: .42, fx: .62, raum: [1.5, 1.4, 6, 2.5, 14] },
];
const N = STATIONEN.length;
const ERSTE_INNEN = 2;

/* ------------------------------------------------------------------ Grundaufbau */
const leinwand = $('buehne');
const renderer = new THREE.WebGLRenderer({ canvas: leinwand, antialias: true, alpha: false, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;   // Farben unverändert durchreichen (Fotos sind fertig bearbeitet)
renderer.setClearColor(0x0d0f18, 1);
renderer.sortObjects = true;
const szene = new THREE.Scene();
const kamera = new THREE.PerspectiveCamera(50, 1, .05, 300);
kamera.rotation.order = 'YXZ';

let B = 1, H = 1, seite = 1;
const blick = { x: 0, y: 1.6, z: 14, gier: 0, nick: 0, tanV: Math.tan(22 * GRAD) };   // aktueller Kamerazustand
let zoom = 1;

function ohneTiefe(m) { m.depthTest = false; m.depthWrite = false; m.transparent = true; return m; }   // alles in einer Liste, gezeichnet streng nach renderOrder
function leinwandTextur(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t; }
function zufall(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

/* ------------------------------------------------------------------ Foto als Raum */
const fotoVS = `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const fotoFS = `
precision highp float;
uniform sampler2D karte; uniform float f, hy, sv, deckung; uniform vec4 rand; uniform vec4 ecke;
varying vec3 vP;
void main(){
  if (vP.z > -0.02) discard;
  float u = 0.5 + f * vP.x / -vP.z;
  float v = hy - f * sv * vP.y / -vP.z;
  if (u < 0.0 || u > 1.0 || v < 0.0 || v > 1.0) discard;
  float a = deckung;
  if (rand.x > 0.0) a *= smoothstep(0.0, rand.x, u);
  if (rand.y > 0.0) a *= smoothstep(0.0, rand.y, 1.0 - u);
  if (rand.z > 0.0) a *= smoothstep(0.0, rand.z, v);
  if (rand.w > 0.0) a *= smoothstep(0.0, rand.w, 1.0 - v);
  if (ecke.y > 0.0) a *= 1.0 - smoothstep(ecke.x, ecke.y, u) * smoothstep(ecke.z, ecke.w, v);
  gl_FragColor = vec4(texture2D(karte, vec2(u, 1.0 - v)).rgb, a);
}`;
const leerTextur = new THREE.DataTexture(new Uint8Array([23, 17, 13, 255]), 1, 1); leerTextur.needsUpdate = true;

function baueFotoRaum(st, ordnung, offen) {
  const f = .5 / Math.tan(st.hfov / 2 * GRAD);
  const [ah, dh, wl, wr, T] = st.raum;
  const dreh = -Math.atan(((st.fx ?? .5) - .5) / f);      // Raumachse zeigt zum Fluchtpunkt
  const c = Math.cos(dreh), s = Math.sin(dreh);
  const h = 6;                                             // Überstand hinter dem Auge
  const ecken = offen
    ? [[[-wl, -ah, h], [wr, -ah, h], [wr, -ah, -T], [-wl, -ah, -T]], [[-wl, -ah, -T], [wr, -ah, -T], [wr, dh, -T], [-wl, dh, -T]]]
    : [
      [[-wl, -ah, h], [wr, -ah, h], [wr, -ah, -T], [-wl, -ah, -T]],
      [[-wl, dh, h], [wr, dh, h], [wr, dh, -T], [-wl, dh, -T]],
      [[-wl, -ah, h], [-wl, -ah, -T], [-wl, dh, -T], [-wl, dh, h]],
      [[wr, -ah, h], [wr, -ah, -T], [wr, dh, -T], [wr, dh, h]],
      [[-wl, -ah, -T], [wr, -ah, -T], [wr, dh, -T], [-wl, dh, -T]],
    ];
  const pos = [];
  for (const q of ecken) for (const i of [0, 1, 2, 0, 2, 3]) { const [x, y, z] = q[i]; pos.push(x * c + z * s, y, -x * s + z * c); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const mat = ohneTiefe(new THREE.ShaderMaterial({
    vertexShader: fotoVS, fragmentShader: fotoFS, transparent: true, side: THREE.DoubleSide,
    uniforms: { karte: { value: leerTextur }, f: { value: f }, hy: { value: st.hy }, sv: { value: st.sv ?? 16 / 9 }, deckung: { value: 1 }, rand: { value: new THREE.Vector4(0, 0, 0, 0) }, ecke: { value: new THREE.Vector4(0, 0, 0, 0) } },
  }));
  const netz = new THREE.Mesh(geo, mat);
  netz.frustumCulled = false;
  netz.renderOrder = ordnung;
  st.f = f; st.netz = netz; st.mat = mat;
  return netz;
}

const lader = new THREE.TextureLoader();
function ladeFoto(st, mip) {
  if (st.textur) return Promise.resolve(st.textur);
  if (st.laedt) return st.laedt;
  st.laedt = new Promise((ok, fehler) => lader.load('fotos/' + st.foto, t => {
    t.colorSpace = THREE.NoColorSpace;
    t.generateMipmaps = !!mip; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    t.anisotropy = mip ? 4 : 1;
    st.sv = t.image.width / t.image.height;
    st.textur = t; st.laedt = null;
    if (st.mat) { st.mat.uniforms.karte.value = t; st.mat.uniforms.sv.value = st.sv; }
    ok(t);
  }, undefined, e => { st.laedt = null; fehler(e); }));
  return st.laedt;
}
function gibFrei(st) {
  if (st.textur && !st.aussen) { st.textur.dispose(); st.textur = null; st.mat.uniforms.karte.value = leerTextur; }
}

/* ------------------------------------------------------------------ Außenszene */
const AUSSEN = { foto: 'fassade.jpg', hfov: 59.7, hy: .526, fx: .5, raum: [1.55, 60, 60, 60, 6.5], sv: 1672 / 941 };
const TUER = new THREE.Vector3(-.71, 1.5, 1.0);     // Augpunkt aller Innenräume (kurz vor der Tür)
const aussenGruppe = new THREE.Group();
szene.add(aussenGruppe);

function baueAussen() {
  // Hauswand als gemalter Hintergrund (40 m × 12 m)
  const c = document.createElement('canvas'); c.width = 2048; c.height = 614;
  const g = c.getContext('2d'), px = 2048 / 40, X = x => (x + 20) * px, Y = y => (12 - y) * px;
  let v = g.createLinearGradient(0, 0, 2048, 0);
  [[0, '#1d1a1a'], [.27, '#463e3a'], [.40, '#9b8c83'], [.59, '#9a8b82'], [.61, '#6d615a'], [.78, '#3a3331'], [1, '#1b1819']].forEach(([p, f]) => v.addColorStop(p, f));
  g.fillStyle = v; g.fillRect(0, 0, 2048, 614);
  // Leuchtband über dem Lokal
  v = g.createLinearGradient(0, 0, 2048, 0);
  [[0, '#2a0703'], [.3, '#6a0d04'], [.42, '#a61201'], [.58, '#9a1002'], [.7, '#5a0a03'], [1, '#240603']].forEach(([p, f]) => v.addColorStop(p, f));
  g.fillStyle = v; g.fillRect(0, Y(4.0), 2048, Y(3.5) - Y(4.0));
  // Obergeschoss dunkler
  v = g.createLinearGradient(0, Y(12), 0, Y(3.99));
  v.addColorStop(0, 'rgba(9,10,17,.93)'); v.addColorStop(1, 'rgba(12,12,18,.62)');
  g.fillStyle = v; g.fillRect(0, 0, 2048, Y(3.99));
  g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, Y(4.12), 2048, Y(3.99) - Y(4.12));
  for (let x = -16.6; x < 18; x += 2.8) {
    const fx0 = X(x), fy0 = Y(7.0), fw = 1.3 * px, fh = 1.65 * px;
    g.fillStyle = '#2b2927'; g.fillRect(fx0 - 4, fy0 - 4, fw + 8, fh + 8);
    v = g.createLinearGradient(fx0, fy0, fx0 + fw, fy0 + fh);
    v.addColorStop(0, '#1a2233'); v.addColorStop(.5, '#0d111b'); v.addColorStop(1, '#141a27');
    g.fillStyle = v; g.fillRect(fx0, fy0, fw, fh);
    g.fillStyle = '#2b2927'; g.fillRect(fx0 + fw / 2 - 1.5, fy0, 3, fh);
  }
  const wand = new THREE.Mesh(new THREE.PlaneGeometry(40, 12), ohneTiefe(new THREE.MeshBasicMaterial({ map: leinwandTextur(c) })));
  wand.position.set(0, 6, -.02); wand.renderOrder = 1; aussenGruppe.add(wand);

  // Pflaster: Kachelmuster, Licht fällt aus den Fenstern
  const k = document.createElement('canvas'); k.width = k.height = 256;
  const kg = k.getContext('2d'), z = zufall(7);
  kg.fillStyle = '#6f5d50'; kg.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 8; r++) for (let s = -1; s < 4; s++) {
    const t = 150 + Math.floor(z() * 36);
    kg.fillStyle = `rgb(${t + 14},${t - 8},${t - 28})`;
    kg.fillRect(s * 64 + (r % 2 ? 32 : 0) + 1.5, r * 32 + 1.5, 61, 29);
  }
  const kt = leinwandTextur(k); kt.wrapS = kt.wrapT = THREE.RepeatWrapping; kt.anisotropy = 8;
  const boden = new THREE.Mesh(new THREE.PlaneGeometry(60, 44), ohneTiefe(new THREE.ShaderMaterial({
    uniforms: { karte: { value: kt } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `precision highp float; uniform sampler2D karte; varying vec3 vW;
      void main(){ vec3 t = texture2D(karte, vW.xz / 1.2).rgb;
        float d = max(vW.z, 0.0); float gx = (vW.x + 0.2) / 6.5;
        float l = exp(-d / 5.0) * exp(-gx * gx);
        vec3 f = t * (0.07 + 0.92 * l) * mix(vec3(0.62, 0.7, 1.0), vec3(1.06, 0.98, 0.9), l);
        gl_FragColor = vec4(f, 1.0); }`,
  })));
  boden.rotation.x = -Math.PI / 2; boden.position.set(0, 0, 22); boden.renderOrder = 2; aussenGruppe.add(boden);

  // Fassadenfoto: Wand + vorderer Bodenstreifen, aus Sicht des Fotografen projiziert
  const foto = baueFotoRaum(AUSSEN, 3, true);
  foto.position.set(0, 1.55, 6.5);
  AUSSEN.mat.uniforms.rand.value.set(.05, .0, 0, .055);
  AUSSEN.mat.uniforms.ecke.value.set(.74, .81, .9, .915);   // Signatur des Fotos läge sonst auf dem Pflaster
  aussenGruppe.add(foto);

  // dunkler Pfeiler am rechten Bildende
  const pf = new THREE.Mesh(new THREE.PlaneGeometry(.46, 3.46), ohneTiefe(new THREE.MeshBasicMaterial({ color: 0x1e1f23 })));
  pf.position.set(3.86, 1.73, .05); pf.renderOrder = 4; aussenGruppe.add(pf);
  const pk = new THREE.Mesh(new THREE.PlaneGeometry(.03, 3.46), ohneTiefe(new THREE.MeshBasicMaterial({ color: 0x3b3a3c })));
  pk.position.set(3.645, 1.73, .05); pk.renderOrder = 5; aussenGruppe.add(pk);
}

/* ------------------------------------------------------------------ Gennaro (Video) */
const video = $('gennaroVideo');
const STANDBILD = 4.2;   // Sekunde mit offenem Blick als Standbild
// Das Video zeigt ihn von Kopf bis Hüfte: Bildtafel in etwa Lebensgröße auf einem schlanken Ständer
const gennaro = { gruppe: new THREE.Group(), breite: .68, hoehe: .68 * 16 / 9, fuss: .85 };

function baueGennaro() {
  const gr = gennaro.gruppe, b = gennaro.breite, h = gennaro.hoehe, mitte = gennaro.fuss + h / 2;
  // weicher Schatten am Boden
  const sc = document.createElement('canvas'); sc.width = sc.height = 128;
  let g = sc.getContext('2d'), v = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  v.addColorStop(0, 'rgba(0,0,0,.62)'); v.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = v; g.fillRect(0, 0, 128, 128);
  const schatten = new THREE.Mesh(new THREE.PlaneGeometry(1.5, .6), ohneTiefe(new THREE.MeshBasicMaterial({ map: leinwandTextur(sc), transparent: true })));
  schatten.rotation.x = -Math.PI / 2; schatten.position.set(0, .005, .05); schatten.renderOrder = 6;
  // warmer Lichtschein
  const lc = document.createElement('canvas'); lc.width = 128; lc.height = 192;
  g = lc.getContext('2d'); v = g.createRadialGradient(64, 96, 20, 64, 96, 96);
  v.addColorStop(0, 'rgba(255,196,120,.55)'); v.addColorStop(.55, 'rgba(255,170,90,.16)'); v.addColorStop(1, 'rgba(255,160,80,0)');
  g.save(); g.scale(1, 1); g.fillStyle = v; g.fillRect(0, 0, 128, 192); g.restore();
  const schein = new THREE.Mesh(new THREE.PlaneGeometry(b * 2.1, h * 1.5), ohneTiefe(new THREE.MeshBasicMaterial({ map: leinwandTextur(lc), transparent: true, blending: THREE.AdditiveBlending })));
  schein.position.set(0, mitte, -.01); schein.renderOrder = 7;
  // Rahmen: dunkles Holz mit feiner heller Linie
  const rc = document.createElement('canvas'); rc.width = 256; rc.height = 448;
  g = rc.getContext('2d'); v = g.createLinearGradient(0, 0, 256, 448);
  v.addColorStop(0, '#4a3324'); v.addColorStop(.5, '#2b1e15'); v.addColorStop(1, '#3d2a1d');
  g.fillStyle = v; g.fillRect(0, 0, 256, 448);
  g.strokeStyle = '#d9b98a'; g.lineWidth = 2; g.strokeRect(9, 9, 238, 430);
  const ra = .055;
  const rahmen = new THREE.Mesh(new THREE.PlaneGeometry(b + 2 * ra, h + 2 * ra), ohneTiefe(new THREE.MeshBasicMaterial({ map: leinwandTextur(rc) })));
  rahmen.position.set(0, mitte, 0); rahmen.renderOrder = 8;
  const fussM = new THREE.Group();
  const stab = new THREE.Mesh(new THREE.PlaneGeometry(.06, gennaro.fuss), ohneTiefe(new THREE.MeshBasicMaterial({ color: 0x2a1e16 })));
  stab.position.set(0, gennaro.fuss / 2, 0); stab.renderOrder = 7;
  const kante = new THREE.Mesh(new THREE.PlaneGeometry(.012, gennaro.fuss), ohneTiefe(new THREE.MeshBasicMaterial({ color: 0x5a4130 })));
  kante.position.set(-.024, gennaro.fuss / 2, 0); kante.renderOrder = 7;
  const platte = new THREE.Mesh(new THREE.PlaneGeometry(.46, .045), ohneTiefe(new THREE.MeshBasicMaterial({ color: 0x241a13 })));
  platte.position.set(0, .022, 0); platte.renderOrder = 7;
  fussM.add(stab, kante, platte);
  // Videobild
  // Videobild läuft über eine Zeichenfläche in die Textur: das klappt auch dort, wo ein Video nicht direkt in WebGL geladen werden kann
  const vc = document.createElement('canvas'); vc.width = 720; vc.height = 1280;
  const vg = vc.getContext('2d', { alpha: false });
  const vt = leinwandTextur(vc); vt.minFilter = THREE.LinearFilter; vt.generateMipmaps = false;
  gennaro.neu = false;
  gennaro.kopiere = () => {
    if (video.readyState < 2) return;
    try { vg.drawImage(video, 0, 0, vc.width, vc.height); vt.needsUpdate = true; gennaro.mat.color.set(0xffffff); gennaro.neu = false; } catch (e) { }
  };
  gennaro.mat = ohneTiefe(new THREE.MeshBasicMaterial({ map: vt, color: 0x000000 }));
  const bild = new THREE.Mesh(new THREE.PlaneGeometry(b, h), gennaro.mat);
  bild.position.set(0, mitte, 0); bild.renderOrder = 9;
  gennaro.bild = bild;
  gr.add(schatten, schein, rahmen, fussM, bild);
  aussenGruppe.add(gr);
  const zeigeBild = () => { gennaro.neu = true; };
  ['loadeddata', 'canplay', 'seeked', 'playing', 'pause'].forEach(e => video.addEventListener(e, zeigeBild));
  video.addEventListener('ended', () => { try { video.currentTime = STANDBILD; } catch (e) { } });   // ruhiges Standbild zeigen
  const standbild = () => { if (video.paused && video.currentTime < 0.05) { try { video.currentTime = STANDBILD; } catch (e) { } } };
  if (video.readyState >= 1) standbild(); else video.addEventListener('loadedmetadata', standbild, { once: true });
  zeigeBild();
}

let tonFrei = false;
function gennaroEntsperren() {       // beim Start-Tipp: iPhone gibt Bild und Ton nur nach einer Berührung frei
  video.muted = false; video.volume = 0;
  const p = video.play();
  if (p && p.then) p.then(() => { tonFrei = true; if (aktuell !== 1) { video.pause(); video.currentTime = STANDBILD; } video.volume = 1; }).catch(() => {
    video.volume = 1;
    video.muted = true;
    const q = video.play(); if (q && q.then) q.then(() => { if (aktuell !== 1) { video.pause(); video.currentTime = STANDBILD; } }).catch(() => { });
  });
}
function gennaroSpielen(mitTippen) {
  try { video.currentTime = 0; } catch (e) { }
  video.muted = false; video.volume = 1;
  const p = video.play();
  const ok = () => { $('tonAn').hidden = true; };
  const stumm = () => {              // Ton wurde verweigert: stumm zeigen und kleinen Knopf anbieten
    video.muted = true; $('tonAn').hidden = false;
    const q = video.play(); if (q && q.catch) q.catch(() => { });
  };
  if (p && p.then) p.then(ok).catch(stumm); else ok();
}
function gennaroStopp() { video.pause(); try { video.currentTime = STANDBILD; } catch (e) { } $('tonAn').hidden = true; }

/* ------------------------------------------------------------------ Blickgrenzen */
function passtInnen(st, gier, nick, tanV, rand) {
  const cg = Math.cos(gier), sg = Math.sin(gier), cn = Math.cos(nick), sn = Math.sin(nick);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const x = sx * tanV * seite, y = sy * tanV;
    const y1 = y * cn + sn, z1 = y * sn - cn;
    const x2 = x * cg + z1 * sg, z2 = -x * sg + z1 * cg;
    if (z2 > -1e-3) return false;
    const u = .5 + st.f * x2 / -z2, v = st.hy - st.f * st.sv * y1 / -z2;
    if (u < rand || u > 1 - rand || v < rand || v > 1 - rand) return false;
  }
  return true;
}
function passt(i, gier, nick, tanV) {
  const st = STATIONEN[i];
  if (st.aussen) return Math.abs(gier - st.gier0) <= st.gierMax && Math.abs(nick - st.nick0) <= st.nickMax;
  return passtInnen(st, gier, nick, tanV, .012);
}
// Grundeinstellung je Station für das aktuelle Seitenverhältnis
function richteEin(i) {
  const st = STATIONEN[i], hoch = seite < 1;
  if (st.aussen) {
    const a = i === 0
      ? (hoch ? { p: [-.45, 1.6, 10.2], z: [-.45, 2.0, 0], w: 52 } : { p: [.25, 1.6, 9.6], z: [-.15, 1.95, 0], w: 41 })
      : (hoch ? { p: [-.22, 1.55, 5.9], z: [-.22, 1.5, 0], w: 54 } : { p: [-.05, 1.55, 4.3], z: [-.05, 1.42, 0], w: 40 });
    if (hoch) gennaro.gruppe.position.set(.08, 0, 2.7); else gennaro.gruppe.position.set(.58, 0, 1.75);
    const dx = a.z[0] - a.p[0], dy = a.z[1] - a.p[1], dz = a.z[2] - a.p[2];
    st.ort = new THREE.Vector3(...a.p);
    st.gier0 = Math.atan2(-dx, -dz); st.nick0 = Math.atan2(dy, Math.hypot(dx, dz));
    st.tanV0 = Math.tan(a.w / 2 * GRAD);
    st.gierMax = hoch ? .34 : .26; st.nickMax = .1;
    return;
  }
  // Innen: Blick auf die Bildmitte, Bildwinkel so, dass nie über den Fotorand hinausgesehen wird
  const dy = (st.hy - .5) / (st.sv * st.f);
  st.gier0 = 0; st.nick0 = Math.atan(dy);
  let t = Math.tan(29 * GRAD);
  while (t > .05 && !passtInnen(st, st.gier0, st.nick0, t, .05)) t *= .97;
  st.tanV0 = t;
}
function richteAlleEin() { for (let i = 0; i < N; i++) richteEin(i); }
function zielBlick(i) {
  const st = STATIONEN[i], o = st.aussen ? st.ort : TUER;
  return { x: o.x, y: o.y, z: o.z, gier: st.gier0, nick: st.nick0, tanV: st.tanV0 };
}
function beruhige() {   // nach Zoom oder Drehen des Geräts: Blick zurück in den erlaubten Bereich
  const st = STATIONEN[aktuell];
  blick.tanV = st.tanV0 / zoom;
  for (let n = 0; n < 80 && !passt(aktuell, blick.gier, blick.nick, blick.tanV); n++) {
    blick.gier = mische(blick.gier, st.gier0, .12); blick.nick = mische(blick.nick, st.nick0, .12);
    if (n > 60) { blick.gier = st.gier0; blick.nick = st.nick0; }
  }
}

/* ------------------------------------------------------------------ Ablauf */
let aktuell = 0, gestartet = false, fahrt = null, wunsch = null, laedt = false, beruehrt = false, ruheUhr = 0, letztSeitlich = 0;
const SCHRITT = 1.4;

function setzeSichtbar() {
  for (let i = ERSTE_INNEN; i < N; i++) {
    const st = STATIONEN[i];
    st.netz.visible = i === aktuell || !!(fahrt && (i === fahrt.von || i === fahrt.nach));
  }
  aussenGruppe.visible = STATIONEN[aktuell].aussen || !!(fahrt && (STATIONEN[fahrt.von].aussen || STATIONEN[fahrt.nach].aussen));
}

async function gehe(j, opt = {}) {
  j = klemme(j, 0, N - 1);
  if (!gestartet) return;
  if (fahrt || laedt) { wunsch = { j, opt }; return; }
  if (j === aktuell) return;
  const i = aktuell, von = STATIONEN[i], nach = STATIONEN[j];
  $('liste').hidden = true; $('zaehler').setAttribute('aria-expanded', 'false');
  if (!nach.aussen && !nach.textur) {
    laedt = true;
    try { await ladeFoto(nach); } catch (e) { laedt = false; wunsch = null; return; }
    laedt = false;
    if (wunsch) { const w = wunsch; wunsch = null; return gehe(w.j, w.opt); }
  }
  if (i === 1) gennaroStopp();
  if (opt.verlauf !== false) history.pushState({ s: j }, '');
  zoom = 1;
  const start = { ...blick }, ziel = zielBlick(j);
  const f = { von: i, nach: j, t: 0, dauer: RUHIG ? .5 : 1.85, start, ziel, blende: null };
  if (von.aussen && nach.aussen) {
    f.dauer = RUHIG ? .5 : 2.3;
  } else if (von.aussen && !nach.aussen) {
    nach.netz.position.copy(TUER); nach.mat.uniforms.deckung.value = 0;
    f.blende = { mat: nach.mat, a: 0, b: 1, t0: .42, t1: .95 };
    f.dauer = RUHIG ? .5 : 2.2;
  } else if (!von.aussen && nach.aussen) {
    von.netz.position.copy(TUER);
    start.x = TUER.x + letztSeitlich; start.y = TUER.y; start.z = TUER.z;
    f.blende = { mat: von.mat, a: 1, b: 0, t0: .05, t1: .6 };
    f.dauer = RUHIG ? .5 : 2.2;
  } else {
    const vor = j > i, dz = vor ? -SCHRITT : SCHRITT;
    von.netz.position.copy(TUER);
    nach.netz.position.set(TUER.x, TUER.y, TUER.z + dz);
    start.x = TUER.x + letztSeitlich; start.y = TUER.y; start.z = TUER.z;
    ziel.z = TUER.z + dz;
    if (vor) { nach.mat.uniforms.deckung.value = 0; f.blende = { mat: nach.mat, a: 0, b: 1, t0: .12, t1: .82 }; }
    else { nach.mat.uniforms.deckung.value = 1; f.blende = { mat: von.mat, a: 1, b: 0, t0: .12, t1: .82 }; }
  }
  fahrt = f; beruehrt = false;
  setzeSichtbar(); zeigeText(j);
}

function fahrtFertig() {
  const f = fahrt; fahrt = null;
  aktuell = f.nach;
  const st = STATIONEN[aktuell];
  if (!st.aussen) { st.netz.position.copy(TUER); st.mat.uniforms.deckung.value = 1; }
  Object.assign(blick, zielBlick(aktuell));
  ruheUhr = 0;
  setzeSichtbar();
  // Speicher schonen: nur Nachbarn behalten, nächste Station vorladen
  for (let k = ERSTE_INNEN; k < N; k++) if (Math.abs(k - Math.max(aktuell, 1)) > 1) gibFrei(STATIONEN[k]);
  for (const k of [aktuell + 1, aktuell - 1]) if (k >= ERSTE_INNEN && k < N) ladeFoto(STATIONEN[k]).catch(() => { });
  if (aktuell === 1) gennaroSpielen();
  if (wunsch) { const w = wunsch; wunsch = null; gehe(w.j, w.opt); }
}

function zeigeText(j) {
  const st = STATIONEN[j];
  $('titel').textContent = st.titel; $('zeile').textContent = st.zeile;
  $('zaehler').textContent = (j + 1) + ' / ' + N;
  $('zurueck').disabled = j === 0;
  $('weiter').textContent = j === N - 1 ? 'Zur Webseite ›' : 'Weiter ›';
  document.querySelectorAll('#liste button').forEach((b, k) => b.classList.toggle('aktiv', k === j));
}

/* ------------------------------------------------------------------ Marken (anklickbare Punkte in der Szene) */
const marke = document.createElement('button');
marke.type = 'button'; marke.className = 'marke-punkt aus';
marke.innerHTML = '<span class="ring"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/></svg></span><span class="wort"></span>';
$('marken').appendChild(marke);
marke.addEventListener('click', () => gehe(aktuell + 1));
const v3 = new THREE.Vector3();

function markenOrt(i, ziel) {
  const st = STATIONEN[i];
  if (st.aussen) return ziel.set(-.71, i === 0 ? 1.25 : 1.15, .05);
  if (!st.marke) return null;
  const [u, v] = st.marke;
  return ziel.set((u - .5) / st.f, (st.hy - v) / (st.f * st.sv), -1).multiplyScalar(4).add(TUER);
}
function zeichneMarken() {
  let an = gestartet && !fahrt && aktuell < N - 1;
  if (an) {
    const p = markenOrt(aktuell, v3);
    if (!p) an = false; else {
      p.project(kamera);
      const x = (p.x * .5 + .5) * B, y = (-p.y * .5 + .5) * H;
      if (p.z > 1 || x < 34 || x > B - 34 || y < 70 || y > H - 150) an = false;
      else marke.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-23px)`;
    }
  }
  marke.classList.toggle('aus', !an);
  if (an) marke.lastChild.textContent = STATIONEN[aktuell].markeWort || STATIONEN[aktuell + 1].titel;

  // Tippfläche über Gennaros Bild
  const fl = $('gennaroFlaeche');
  if (gestartet && !fahrt && aktuell === 1) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const sx of [-.5, .5]) for (const sy of [-.5, .5]) {
      v3.set(sx * gennaro.breite, sy * gennaro.hoehe, 0); gennaro.bild.localToWorld(v3); v3.project(kamera);
      const x = (v3.x * .5 + .5) * B, y = (-v3.y * .5 + .5) * H;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    fl.hidden = false;
    fl.style.transform = `translate(${x0.toFixed(1)}px,${y0.toFixed(1)}px)`;
    fl.style.width = (x1 - x0).toFixed(1) + 'px'; fl.style.height = (y1 - y0).toFixed(1) + 'px';
  } else fl.hidden = true;
}

/* ------------------------------------------------------------------ Bild berechnen */
const uhr = new THREE.Clock();
function bild() {
  const dt = Math.min(uhr.getDelta(), .1);
  if (fahrt) {
    const f = fahrt; f.t = Math.min(1, f.t + dt / f.dauer);
    const e = weich(f.t);
    for (const k of ['x', 'y', 'z', 'gier', 'nick', 'tanV']) blick[k] = mische(f.start[k], f.ziel[k], e);
    if (f.blende) f.blende.mat.uniforms.deckung.value = mische(f.blende.a, f.blende.b, stufe(f.blende.t0, f.blende.t1, f.t));
    if (f.t >= 1) fahrtFertig();
  } else if (gestartet && !beruehrt && !RUHIG && !zieht) {
    // sanftes Umsehen, solange niemand selbst dreht
    ruheUhr += dt;
    const st = STATIONEN[aktuell];
    const g = st.gier0 + Math.sin(ruheUhr * .32) * (st.aussen ? .035 : .07);
    if (passt(aktuell, g, blick.nick, blick.tanV)) blick.gier = g;
  }
  const st = STATIONEN[aktuell];
  // leichtes Mitwandern des Standpunkts beim Drehen: Tiefe wird sichtbar
  let seitlich = 0;
  if (!fahrt && !st.aussen) seitlich = klemme((blick.gier - st.gier0) * .55, -.3, .3);
  letztSeitlich = seitlich;
  kamera.position.set(blick.x + seitlich, blick.y, blick.z);
  kamera.rotation.set(blick.nick, blick.gier, 0);
  kamera.fov = 2 * Math.atan(blick.tanV) / GRAD;
  kamera.updateProjectionMatrix();
  kamera.updateMatrixWorld();

  if (aussenGruppe.visible) {
    const gr = gennaro.gruppe;
    gr.rotation.y = Math.atan2(kamera.position.x - gr.position.x, kamera.position.z - gr.position.z) * .85;
    gr.updateMatrixWorld(true);
    if (!video.paused || gennaro.neu) gennaro.kopiere();
  }
  renderer.render(szene, kamera);
  zeichneMarken();
  requestAnimationFrame(bild);
}

function groesse() {
  B = window.innerWidth; H = window.innerHeight; seite = B / H;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(B, H, false);
  kamera.aspect = seite;
  richteAlleEin();
  if (fahrt) { fahrt.ziel = { ...fahrt.ziel, ...{ gier: STATIONEN[fahrt.nach].gier0, nick: STATIONEN[fahrt.nach].nick0, tanV: STATIONEN[fahrt.nach].tanV0 } }; }
  else if (gestartet) { const z = zielBlick(aktuell); blick.x = z.x; blick.y = z.y; blick.z = z.z; beruhige(); }
  else { Object.assign(blick, zielBlick(0)); blick.z += 3.2; blick.y += .1; }
}

/* ------------------------------------------------------------------ Bedienung */
let zieht = false;
const finger = new Map();
let kneifAbstand = 0;
function drehe(dx, dy) {
  const proPixel = 2 * blick.tanV / H;
  const g = blick.gier + dx * proPixel, n = blick.nick + dy * proPixel;
  if (passt(aktuell, g, n, blick.tanV)) { blick.gier = g; blick.nick = n; }
  else if (passt(aktuell, g, blick.nick, blick.tanV)) blick.gier = g;
  else if (passt(aktuell, blick.gier, n, blick.tanV)) blick.nick = n;
}
function setzeZoom(z) { if (fahrt) return; zoom = klemme(z, 1, 1.9); beruehrt = true; beruhige(); }
leinwand.addEventListener('pointerdown', e => {
  if (fahrt || !gestartet) return;
  finger.set(e.pointerId, { x: e.clientX, y: e.clientY });
  try { leinwand.setPointerCapture(e.pointerId); } catch (err) { }
  zieht = true; leinwand.classList.add('zieht');
  if (finger.size === 2) { const [a, b] = [...finger.values()]; kneifAbstand = Math.hypot(a.x - b.x, a.y - b.y); }
  $('liste').hidden = true;
});
leinwand.addEventListener('pointermove', e => {
  const p = finger.get(e.pointerId); if (!p || fahrt) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  if (finger.size === 1) { if (Math.abs(dx) + Math.abs(dy) > 0) { beruehrt = true; drehe(dx, dy); } }
  else if (finger.size === 2) {
    const [a, b] = [...finger.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
    if (kneifAbstand > 0) setzeZoom(zoom * d / kneifAbstand);
    kneifAbstand = d;
  }
});
const losgelassen = e => { finger.delete(e.pointerId); kneifAbstand = 0; if (!finger.size) { zieht = false; leinwand.classList.remove('zieht'); } };
leinwand.addEventListener('pointerup', losgelassen);
leinwand.addEventListener('pointercancel', losgelassen);
leinwand.addEventListener('wheel', e => { e.preventDefault(); setzeZoom(zoom * Math.exp(-e.deltaY * .0012)); }, { passive: false });
['gesturestart', 'gesturechange', 'gestureend'].forEach(n => document.addEventListener(n, e => e.preventDefault(), { passive: false }));
let letzterTipp = 0;
document.addEventListener('touchend', e => { const t = Date.now(); if (t - letzterTipp < 320) e.preventDefault(); letzterTipp = t; }, { passive: false });
document.addEventListener('contextmenu', e => { if (e.target === leinwand) e.preventDefault(); });

function weiter() { if (aktuell === N - 1 && !fahrt) { location.href = '../'; return; } gehe((fahrt ? fahrt.nach : aktuell) + 1); }
function zurueck() { gehe((fahrt ? fahrt.nach : aktuell) - 1); }
$('weiter').addEventListener('click', weiter);
$('zurueck').addEventListener('click', zurueck);
$('zaehler').addEventListener('click', () => { const l = $('liste'); l.hidden = !l.hidden; $('zaehler').setAttribute('aria-expanded', String(!l.hidden)); });
$('gennaroFlaeche').addEventListener('click', () => gennaroSpielen());
$('tonAn').addEventListener('click', () => gennaroSpielen());
addEventListener('keydown', e => {
  if (!gestartet) { if (e.key === 'Enter' && !$('los').disabled) beginne(); return; }
  if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); weiter(); }
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); zurueck(); }
  else if (e.key === 'Escape') $('liste').hidden = true;
});
addEventListener('popstate', e => {
  const s = e.state && typeof e.state.s === 'number' ? e.state.s : 0;
  if (gestartet) gehe(s, { verlauf: false });
});
addEventListener('resize', groesse);
addEventListener('orientationchange', () => setTimeout(groesse, 250));
document.addEventListener('visibilitychange', () => { if (document.hidden && !video.paused) video.pause(); });

STATIONEN.forEach((st, k) => {
  const b = document.createElement('button'); b.type = 'button';
  b.innerHTML = `<i>${k + 1}</i><span></span>`; b.lastChild.textContent = st.titel;
  b.addEventListener('click', () => gehe(k));
  $('liste').appendChild(b);
});

function beginne() {
  if (gestartet) return;
  gestartet = true;
  gennaroEntsperren();
  history.replaceState({ s: 0 }, '');
  $('start').classList.add('weg'); setTimeout(() => { $('start').hidden = true; }, 800);
  $('fuss').hidden = false;
  zeigeText(0);
  // kleine Anfahrt auf die Fassade
  fahrt = { von: 0, nach: 0, t: 0, dauer: RUHIG ? .4 : 2.8, start: { ...blick }, ziel: zielBlick(0), blende: null };
  ladeFoto(STATIONEN[ERSTE_INNEN]).catch(() => { });
}
$('los').addEventListener('click', beginne);

/* ------------------------------------------------------------------ Los */
baueAussen();
baueGennaro();
for (let i = ERSTE_INNEN; i < N; i++) { const st = STATIONEN[i]; st.sv = /hoch|piazza|weinregal/.test(st.foto) ? 941 / 1672 : 1672 / 941; szene.add(baueFotoRaum(st, 20 + i, false)); st.netz.visible = false; }
groesse();
setzeSichtbar();
requestAnimationFrame(bild);
ladeFoto(AUSSEN, true).catch(() => { }).then(() => {
  const b = $('los'); b.disabled = false; b.textContent = 'Rundgang starten';
});
window.__rundgang = { gehe, zustand: () => ({ aktuell, faehrt: !!fahrt, gestartet, videoZeit: video.currentTime, videoPause: video.paused, videoStumm: video.muted, videoBereit: video.readyState }) };

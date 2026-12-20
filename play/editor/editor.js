// Adapted from the supplied 响木谷场景编辑器.html. Uses the game's shared Three.js runtime.
import {
  MathUtils,
  Box3,
  Box3Helper,
  GridHelper,
  Vector3,
  Raycaster,
  Vector2,
  Euler,
  Skeleton,
  Group,
  SpotLight,
  PointLight,
  Mesh,
  SphereGeometry,
  MeshBasicMaterial,
  TorusGeometry,
  LineSegments,
  EdgesGeometry,
  ConeGeometry,
  LineBasicMaterial,
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
} from '../vendor/three.module.min.js';

import { OrbitControls, TransformControls } from './controls.min.js';
import defaultScene from '../../design/default-scene.json' with {type:'json'};
import { editorWorld } from './world.js';
import { daylight, presets, sceneLighting } from './light.js';
import { palette, paint } from './paint.js';
import { thumbnails } from './thumbnails.js';
import { styles, markup } from './shell.js';
import { createBackups } from './backups.js';
import { bindPlaytest, canPlay } from './session.js';
export async function openEditor(assets, snapshot, offlineSource) {
  document.title = '豆豆谷 · 场景编辑器';
  document.querySelectorAll('head style,link[rel=stylesheet]').forEach((node) => node.remove());
  const style = document.createElement('style');
  style.textContent = styles;
  document.head.append(style);
  document.body.innerHTML = markup;
  var cameraPresets = [
    { name: '林间木屋', eye: [-55, 5, 43], at: [-75, 2.2, 29.4], fov: 48 },
    { name: '白桦林', eye: [-47, 2.2, 14], at: [-47, 3.2, 1], fov: 65 },
    { name: '倒树渡口', eye: [81, 8, 27], at: [91, 0, 8], fov: 56 },
    { name: '红枫坡', eye: [-62, 6, -27], at: [-62, 8.5, -40], fov: 63 },
    { name: '山腰小镇', eye: [211, 28, 10], at: [232, 17, -4], fov: 61 },
    { name: '山顶缆站', eye: [264, 30, -14], at: [251, 25, -30], fov: 54 },
  ];
  var clamp = MathUtils.clamp;
  function createViewport(o) {
    let { camera: e, scene: t, renderer: r, world: s, lighting: a } = o,
      i = r.domElement,
      n = i.parentNode,
      p = new OrbitControls(e, i);
    ((p.mouseButtons.RIGHT = null),
      (p.maxDistance = 450),
      (p.minDistance = 0.4),
      (p.zoomSpeed = 1.25),
      (p.screenSpacePanning = true));
    let l = new TransformControls(e, i);
    l.setSize(0.84);
    let A = l.getHelper(),
      c = new Box3(),
      h = new Box3Helper(c, 16759371);
    ((h.material.depthTest = false),
      (h.material.transparent = true),
      (h.material.opacity = 0.81),
      (h.material.toneMapped = false),
      (h.material.fog = false),
      (h.renderOrder = 995),
      (h.visible = false));
    let d = new GridHelper(100, 100, 14017270, 14871286);
    ((d.material.transparent = true),
      (d.material.opacity = 0.23),
      (d.material.depthWrite = false),
      (d.visible = false),
      t.add(A, h, d));
    let B = new Vector3(),
      z = new Vector3(0, 1, 0),
      f = 'translate',
      u = 'world',
      m = false,
      x = 0.5,
      g = false,
      M = false,
      P = false,
      R = null,
      q = null,
      S = true,
      y = false,
      X = 0,
      T = true,
      I = null,
      G = 10,
      E = 0,
      H = new Set(),
      F = new Raycaster(),
      w = new Vector2(),
      L = () => {
        S = true;
      },
      v = () => {
        let te = n.clientWidth,
          Ae = n.clientHeight;
        !te ||
          !Ae ||
          (r.setPixelRatio(Math.min(devicePixelRatio, 1.65, Math.sqrt(35e5 / (te * Ae)))),
          r.setSize(te, Ae, false),
          (e.aspect = te / Ae),
          e.updateProjectionMatrix(),
          L());
      };
    (new ResizeObserver(v).observe(n), v());
    function D({ eye: te, at: Ae, fov: ze }, ge = -1) {
      (e.position.fromArray(te),
        p.target.fromArray(Ae),
        (e.fov = ze),
        e.updateProjectionMatrix(),
        p.update(),
        (E = ge),
        L());
    }
    let Z = () => ({ eye: e.position.toArray(), at: p.target.toArray(), fov: e.fov });
    D(cameraPresets[0], 0);
    function O() {
      (E !== -1 && ((E = -1), o.onViewMoved?.()), o.cameraChanged?.(), L());
    }
    (p.addEventListener('change', L),
      p.addEventListener('start', () => {
        P || (T = true);
      }),
      i.addEventListener('wheel', O, { passive: true }));
    function Q() {
      let te = I?.object,
        Ae = !!te && te.visible && !M;
      (Ae && f !== 'select' ? (l.setMode(f), l.setSpace(u), l.attach(te)) : l.detach(),
        l.setTranslationSnap(m ? x : null),
        l.setRotationSnap(m ? MathUtils.degToRad(15) : null),
        l.setScaleSnap(m ? 0.1 : null),
        (h.visible = Ae && !I.lamp),
        h.visible && c.setFromObject(te),
        (d.visible = g && !M),
        L());
    }
    function j(te) {
      ((I = te || null), Q());
    }
    (l.addEventListener('dragging-changed', (te) => {
      ((p.enabled = !te.value),
        (P = te.value),
        te.value ? ((R = null), o.startEdit()) : I && (o.transformChanged(I), o.endEdit()));
    }),
      l.addEventListener('objectChange', () => {
        if (!I) return;
        let te = I.object;
        (te.scale.clampScalar(0.01, 100), h.visible && c.setFromObject(te), o.transformChanged(I), L());
      }),
      l.addEventListener('change', L));
    function re(te = I) {
      if (!te) return;
      let Ae = 1;
      te.lamp
        ? B.copy(te.object.position)
        : (c.setFromObject(te.object),
          c.isEmpty()
            ? B.copy(te.object.position)
            : (c.getCenter(B), (Ae = c.getSize(new Vector3()).length() * 0.5)));
      let ze = e.position.clone().sub(p.target).normalize(),
        ge = MathUtils.degToRad(e.fov * 0.5),
        Se = clamp((Ae * 1.12) / Math.sin(Math.atan(Math.tan(ge) * Math.min(1, e.aspect))), 4, 360);
      (p.target.copy(B), e.position.copy(B).addScaledVector(ze, Se), p.update(), O());
    }
    function se(te) {
      let Ae = i.getBoundingClientRect();
      return (
        w.set(((te.clientX - Ae.left) * 2) / Ae.width - 1, 1 - ((te.clientY - Ae.top) * 2) / Ae.height),
        F.setFromCamera(w, e),
        F
      );
    }
    function V(te) {
      let Ae = new Map(),
        ze = [];
      for (let Se of o.items.values()) Se.object.visible && (Ae.set(Se.object, Se), ze.push(Se.object));
      let ge = se(te).intersectObjects(ze, true);
      for (let Se of ge) {
        let Ye = Se.object;
        for (; Ye && !Ae.has(Ye);) Ye = Ye.parent;
        if (Ye) return Ae.get(Ye);
      }
      return null;
    }
    i.addEventListener('contextmenu', (te) => te.preventDefault());
    let K = null;
    function Y() {
      let te = new Vector3().setFromMatrixColumn(e.matrixWorld, 0);
      return ((te.y = 0), te.normalize());
    }
    function N(te) {
      let Ae = new Box3().setFromObject(te.object).getSize(new Vector3()),
        ze = Y(),
        ge = te.object.position,
        Se = Math.min(Ae.x / Math.max(0.001, Math.abs(ze.x)), Ae.z / Math.max(0.001, Math.abs(ze.z))),
        Ye = ge.clone().addScaledVector(ze, te.lamp ? 2 : clamp(Se + 0.35, 1.25, 60));
      return (te.lamp || (Ye.y += s.ground(Ye.x, Ye.z) - s.ground(ge.x, ge.z)), Ye);
    }
    function b(te) {
      (te.preventDefault(), te.stopImmediatePropagation());
    }
    (i.addEventListener(
      'pointerdown',
      (te) => {
        if (K) {
          b(te);
          return;
        }
        if (M || P || q || !te.altKey || te.button !== 0 || te.ctrlKey || te.metaKey) return;
        (se(te), l.pointerHover(w));
        let Ae = !!(l.object && l.axis),
          ze = Ae ? I : V(te);
        if (!ze) return;
        (b(te), i.focus({ preventScroll: true }));
        let ge = o.duplicate(ze, true);
        if (!ge) return;
        let Se = ge.object.position.clone(),
          Ye = Y(),
          ye =
            (Math.max(1, e.position.distanceTo(Se)) * 2 * Math.tan(MathUtils.degToRad(e.fov * 0.5))) /
            i.clientHeight;
        ((K = {
          axis: Ae,
          copy: ge,
          id: te.pointerId,
          x: te.clientX,
          y: te.clientY,
          start: Se,
          right: Ye,
          scale: ye,
          moved: false,
        }),
          i.setPointerCapture(te.pointerId),
          (p.enabled = false),
          (R = null),
          (i.style.cursor = 'copy'),
          Ae && l.pointerDown({ x: w.x, y: w.y, button: 0 }));
      },
      true,
    ),
      i.addEventListener(
        'pointermove',
        (te) => {
          let Ae = K;
          if (!Ae || Ae.id !== te.pointerId) return;
          b(te);
          let ze = te.clientX - Ae.x,
            ge = te.clientY - Ae.y;
          if (!Ae.moved && Math.hypot(ze, ge) < 3) return;
          if (((Ae.moved = true), Ae.axis)) {
            (se(te), l.pointerMove({ x: w.x, y: w.y, button: -1 }));
            return;
          }
          let Se = Ae.copy.object.position;
          (Se.copy(Ae.start).addScaledVector(Ae.right, ze * Ae.scale),
            (Se.x -= Ae.right.z * ge * Ae.scale),
            (Se.z += Ae.right.x * ge * Ae.scale),
            m && ((Se.x = Math.round(Se.x / x) * x), (Se.z = Math.round(Se.z / x) * x)),
            Ae.copy.lamp || (Se.y += s.ground(Se.x, Se.z) - s.ground(Ae.start.x, Ae.start.z)),
            o.transformChanged(Ae.copy),
            Q());
        },
        true,
      ));
    function J(te) {
      let Ae = K;
      !Ae ||
        (te && Ae.id !== te.pointerId) ||
        (te && b(te),
        (K = null),
        Ae.moved || Ae.copy.object.position.copy(N(Ae.copy)),
        Ae.axis ? l.pointerUp(null) : (o.transformChanged(Ae.copy), o.endEdit()),
        i.hasPointerCapture(Ae.id) && i.releasePointerCapture(Ae.id),
        (p.enabled = true),
        (i.style.cursor = ''),
        Q());
    }
    for (let te of ['pointerup', 'pointercancel', 'lostpointercapture']) i.addEventListener(te, J, true);
    (window.addEventListener('blur', () => J()),
      i.addEventListener('pointerdown', (te) => {
        (i.focus({ preventScroll: true }),
          te.button === 2 && !P
            ? (te.preventDefault(),
              (q = { x: te.clientX, y: te.clientY, id: te.pointerId }),
              i.setPointerCapture(te.pointerId),
              (p.enabled = false),
              (i.style.cursor = 'grabbing'))
            : !P && te.button === 0 && (R = { x: te.clientX, y: te.clientY, id: te.pointerId }));
      }));
    let k = new Euler(0, 0, 0, 'YXZ');
    i.addEventListener('pointermove', (te) => {
      if (q && te.pointerId === q.id) {
        let Ae = p.getDistance();
        (k.setFromQuaternion(e.quaternion, 'YXZ'),
          (k.y -= (te.clientX - q.x) * 0.004),
          (k.x = clamp(k.x - (te.clientY - q.y) * 0.004, -1.53, 1.53)),
          (q.x = te.clientX),
          (q.y = te.clientY),
          e.quaternion.setFromEuler(k),
          p.target.copy(e.position).addScaledVector(e.getWorldDirection(B), Ae),
          O());
      } else
        !P && te.buttons && (!R || Math.hypot(te.clientX - R.x, te.clientY - R.y) > 4) && ((R = null), O());
    });
    let W = () => {
      ((q = null), H.clear(), (p.enabled = !P), (i.style.cursor = ''));
    };
    (i.addEventListener('pointerup', (te) => {
      if (q) {
        W();
        return;
      }
      (R && R.id === te.pointerId && te.button === 0 && !M && !P && o.choose(V(te)?.id ?? 'sun'), (R = null));
    }),
      window.addEventListener('blur', () => {
        ((R = null), W());
      }),
      i.addEventListener('pointercancel', () => {
        ((R = null), W());
      }),
      window.addEventListener(
        'keydown',
        (te) => {
          q &&
            (te.code === 'Escape' ? W() : H.add(te.code), te.preventDefault(), te.stopImmediatePropagation());
        },
        true,
      ),
      window.addEventListener('keyup', (te) => H.delete(te.code)));
    function ae(te) {
      if (!q || !H.size) return;
      let Ae = (ge) => +H.has('Key' + ge),
        ze = new Vector3(Ae('D') - Ae('A'), 0, Ae('S') - Ae('W')).applyQuaternion(e.quaternion);
      ((ze.y += Ae('E') - Ae('Q')),
        ze.normalize().multiplyScalar(G * te * (H.has('ShiftLeft') ? 3 : 1)),
        e.position.add(ze),
        p.target.add(ze),
        O());
    }
    let ee = document.querySelector('#axis'),
      _ = ee.getContext('2d');
    function ue() {
      _.clearRect(0, 0, 156, 156);
      let te = e.quaternion.clone().invert(),
        Ae = [
          ['X', '#fa6563', 1, 0, 0],
          ['Y', '#83cf70', 0, 1, 0],
          ['Z', '#599cfd', 0, 0, 1],
        ]
          .map(([ze, ge, Se, Ye, ye]) => ({
            name: ze,
            color: ge,
            v: new Vector3(Se, Ye, ye).applyQuaternion(te),
          }))
          .sort((ze, ge) => ze.v.z - ge.v.z);
      ((_.font = 'bold 20px Arial'), (_.textAlign = 'center'), (_.textBaseline = 'middle'));
      for (let { color: ze, name: ge, v: Se } of Ae) {
        let Ye = 78 + Se.x * 53,
          ye = 78 - Se.y * 53;
        ((_.strokeStyle = ze),
          (_.lineWidth = 4),
          _.beginPath(),
          _.moveTo(78, 78),
          _.lineTo(Ye, ye),
          _.stroke(),
          _.beginPath(),
          _.arc(Ye, ye, 14, 0, 2 * Math.PI),
          (_.fillStyle = ze),
          _.fill(),
          (_.fillStyle = '#161b22'),
          _.fillText(ge, Ye, ye + 1));
      }
    }
    function xe() {
      if (d.visible) {
        let Ae = I?.object.position || p.target;
        d.position.set(Math.round(Ae.x), s.ground(Ae.x, Ae.z) + 0.05, Math.round(Ae.z));
      }
      for (let Ae of o.items.values())
        Ae.lamp &&
          ((Ae.marker.visible = !M),
          Ae.marker.scale.setScalar(clamp(e.position.distanceTo(Ae.object.position) * 0.041, 0.1, 5)));
      (e.updateMatrixWorld(), s.update(X, a.update));
      for (let Ae of o.data.copies) o.items.get(Ae.id).object.userData.syncPose?.();
      (r.render(t, e), M || ue());
      let te = e.position;
      ((document.querySelector('#coords').textContent = ['X', 'Y', 'Z']
        .map((Ae) => Ae + ' ' + te[Ae.toLowerCase()].toFixed(1))
        .join('   ')),
        (S = false));
    }
    let Be = 0,
      qe = 0;
    function Te(te) {
      if ((requestAnimationFrame(Te), document.hidden)) return;
      let Ae = Math.min(0.08, (te - Be) * 0.001);
      ((Be = te), ae(Ae), y && (X += Ae), (S || T || (y && te - qe > 33)) && (xe(), (T = false), (qe = te)));
    }
    function Ve(te) {
      ((M = te), Q());
    }
    function et(te = 0) {
      let Ae = M;
      (Ve(true), xe());
      let ze;
      if (te) {
        let ge = document.createElement('canvas'),
          Se = i.width,
          Ye = i.height;
        ((ge.width = te), (ge.height = Math.round(te * 0.585)));
        let ye = Math.max(ge.width / Se, ge.height / Ye);
        (ge
          .getContext('2d')
          .drawImage(i, (ge.width - Se * ye) / 2, (ge.height - Ye * ye) / 2, Se * ye, Ye * ye),
          (ze = ge.toDataURL('image/jpeg', 0.88)));
      } else ze = i.toDataURL('image/png');
      return (Ve(Ae), ze);
    }
    return (
      requestAnimationFrame(Te),
      {
        select: j,
        focus: re,
        updateTool: Q,
        setCamera: D,
        cameraData: Z,
        render: xe,
        capture: et,
        showClean: Ve,
        invalidate: L,
        offsetFor: N,
        get mode() {
          return f;
        },
        get space() {
          return u;
        },
        get snap() {
          return m;
        },
        get step() {
          return x;
        },
        get grid() {
          return g;
        },
        get speed() {
          return G;
        },
        get animate() {
          return y;
        },
        get index() {
          return E;
        },
        get target() {
          return p.target;
        },
        get dragging() {
          return P || !!K;
        },
        setMode(te) {
          ((f = te), Q());
        },
        toggleSpace() {
          ((u = u === 'world' ? 'local' : 'world'), Q());
        },
        toggleGrid() {
          ((g = !g), Q());
        },
        toggleSnap() {
          ((m = !m), Q());
        },
        setStep(te) {
          ((x = te), (m = true), Q());
        },
        setSpeed(te) {
          G = te;
        },
        setFov(te) {
          ((e.fov = te), e.updateProjectionMatrix(), O());
        },
        setAnimate(te) {
          ((y = te), L());
        },
      }
    );
  }
  var cloneResources = new WeakMap();
  function $9(o) {
    return Object.create(o, { userData: { value: {} } }).clone(false);
  }
  function _9(o, e) {
    if (typeof o == 'function') return;
    if (!o || typeof o != 'object') return o;
    if (e.has(o)) return e.get(o);
    if (o.isColor || o.isVector2 || o.isVector3 || o.isVector4 || o.isQuaternion || o.isEuler || o.isMatrix4)
      return o.clone();
    if (!Array.isArray(o) && Object.getPrototypeOf(o) !== Object.prototype) return;
    let t = Array.isArray(o) ? [] : {};
    e.set(o, t);
    for (let [r, s] of Object.entries(o)) {
      if (r === '__proto__') continue;
      let a = _9(s, e);
      a !== void 0 && (t[r] = a);
    }
    return t;
  }
  function Jz(o) {
    let e = o.material;
    o.userData.rockTint && e.color.multiply(o.userData.rockTint);
    let t = e.onBeforeCompile,
      r = e.customProgramCacheKey();
    ((e.customProgramCacheKey = () => r + '|individual-cliff'),
      (e.onBeforeCompile = function (s, a) {
        (t.call(this, s, a),
          (s.vertexShader = s.vertexShader.replace(
            'instanceMatrix*vec4(position',
            'modelMatrix*vec4(position',
          )));
      }),
      (o.visible = true));
  }
  function cloneItem(o, e, t, r) {
    let s = o.object.userData.near,
      a = new Map(),
      i = new Map(),
      n = new Map(),
      p = new Set(),
      l = [];
    function A(z) {
      if (i.has(z)) return i.get(z);
      let f = $9(z);
      return (
        (f.onBeforeCompile = z.onBeforeCompile),
        (f.customProgramCacheKey = z.customProgramCacheKey),
        i.set(z, f),
        p.add(f),
        f
      );
    }
    function c(z) {
      let f = $9(z);
      (a.set(z, f),
        z.material && (f.material = Array.isArray(z.material) ? z.material.map(A) : A(z.material)));
      for (let u of ['customDepthMaterial', 'customDistanceMaterial']) z[u] && (f[u] = A(z[u]));
      (f.isInstancedMesh && p.add(f),
        f.isBone && l.push([z, f]),
        /^(Interior_|PetDisplay_|WallTools$)/.test(f.name) && (f.visible = true));
      for (let u of z.children) f.add(c(u));
      return f;
    }
    let h = c(o.object),
      d = [...a, ...i],
      B = new Map(d);
    for (let [z, f] of d) f.userData = _9(z.userData, B);
    for (let [z, f] of a) {
      if (!f.isSkinnedMesh) continue;
      let u = z.skeleton;
      if (!n.has(u)) {
        let m = new Skeleton(
          u.bones.map((x) => a.get(x)),
          u.boneInverses.map((x) => x.clone()),
        );
        (n.set(u, m), p.add(m));
      }
      (f.bind(n.get(u), z.bindMatrix), (f.frustumCulled = false), (f.boundingBox = f.boundingSphere = null));
    }
    if (
      (l.length &&
        (h.userData.syncPose = () => {
          for (let [z, f] of l)
            (f.position.copy(z.position), f.quaternion.copy(z.quaternion), f.scale.copy(z.scale));
        }),
      s)
    ) {
      let z = a.get(s);
      ((z.visible = true), Object.defineProperty(h.userData, 'near', { value: z, configurable: true }));
    }
    return (
      (h.userData.editorId = e),
      (h.name = t),
      (h.visible = true),
      r.add(h),
      o.id.startsWith('rock-') && Jz(h.children[0]),
      h.updateMatrixWorld(true),
      cloneResources.set(h, p),
      { id: e, name: t, object: h, category: o.category, sourceId: o.id }
    );
  }
  function disposeClone(o) {
    let e = cloneResources.get(o.object);
    if (e) {
      (o.object.removeFromParent(), paint(o, void 0));
      for (let t of e) t.dispose();
      (delete o.object.userData.syncPose, cloneResources.delete(o.object));
    }
  }
  var sceneFormat = 'timber-valley-scene-v1',
    limits = {
      mix: [0, 100, 1, '%'],
      sunIntensity: [0, 10, 0.01],
      azimuth: [0, 360, 0.1, '°'],
      elevation: [2, 89, 0.1, '°'],
      ambientIntensity: [0, 4, 0.01],
      rimIntensity: [0, 3, 0.01],
      exposure: [0.1, 3, 0.01],
      cloudOpacity: [0, 1, 0.01],
      fogHeight: [-10, 80, 0.5, 'm'],
      fogFalloff: [0, 0.3, 0.005],
      fogDensity: [0, 0.05, 5e-4],
      shadowStrength: [0, 1, 0.01],
      shadowBias: [-0.002, 0.002, 1e-5],
      intensity: [0, 2e3, 1],
      distance: [1, 120, 0.1, 'm'],
      angle: [5, 85, 0.5, '°'],
      penumbra: [0, 1, 0.01],
    },
    { radToDeg: vz, degToRad: ou } = MathUtils;
  function readTransform(o) {
    return {
      p: o.position.toArray(),
      r: [o.rotation.x, o.rotation.y, o.rotation.z].map(vz),
      s: o.scale.toArray(),
      visible: o.visible,
    };
  }
  function applyTransform(o, e) {
    (o.position.fromArray(e.p),
      o.rotation.set(...e.r.map(ou)),
      o.scale.fromArray(e.s),
      (o.visible = e.visible),
      o.updateMatrixWorld(true));
  }
  function validate(o) {
    if (!o) throw Error('文件格式或参数不正确，请打开本编辑器导出的场景 JSON。');
  }
  var isHex = (o) => typeof o == 'string' && /^#[0-9a-f]{6}$/i.test(o),
    inRange = (o, e, t) => Number.isFinite(o) && o >= e - 1e-6 && o <= t + 1e-6,
    isVector = (o, e = -1e4, t = 1e4) =>
      Array.isArray(o) && o.length === 3 && o.every((r) => inRange(r, e, t)),
    isTransform = (o) =>
      o &&
      isVector(o.p) &&
      isVector(o.r, -36e3, 36e3) &&
      isVector(o.s, 0.001, 100) &&
      typeof o.visible == 'boolean';
  function isCamera(o) {
    return (
      o &&
      isVector(o.eye) &&
      isVector(o.at) &&
      inRange(o.fov, 15, 100) &&
      Math.hypot(...o.eye.map((e, t) => e - o.at[t])) > 0.001
    );
  }
  var lampDefaults = { color: '#ffe1a3', intensity: 85, distance: 16, angle: 36, penumbra: 0.45 };
  function emptyScene() {
    return {
      format: sceneFormat,
      env: { ...daylight },
      edits: {},
      paint: {},
      lamps: [],
      marks: [],
      copies: [],
      deleted: [],
    };
  }
  function parseScene(data, sources) {
    validate(
      data?.format === sceneFormat &&
        data.env &&
        data.edits &&
        Array.isArray(data.lamps) &&
        data.lamps.length <= 12,
    );
    let result = emptyScene();
    for (let [a, i] of Object.entries(daylight)) {
      let n = data.env[a];
      (validate(
        typeof i == 'number'
          ? inRange(n, ...limits[a])
          : typeof i == 'string'
            ? isHex(n)
            : typeof n == 'boolean',
      ),
        (result.env[a] = n));
    }
    let items = new Map(sources);
    validate(
      Array.isArray(data.deleted ?? []) &&
        Array.isArray(data.copies ?? []) &&
        (data.copies?.length ?? 0) <= 512,
    );
    for (let a of data.deleted ?? [])
      (validate(items.has(a) && !items.get(a).lamp), items.delete(a), result.deleted.push(a));
    for (let a of data.copies ?? []) {
      validate(
        isTransform(a) && typeof a.id == 'string' && /^copy-[1-9]\d{0,8}$/.test(a.id) && !items.has(a.id),
      );
      let i = sources.get(a.source);
      (validate(i && !i.lamp && !i.sourceId),
        items.set(a.id, i),
        result.copies.push({ id: a.id, source: a.source, p: a.p, r: a.r, s: a.s, visible: a.visible }));
    }
    for (let [a, i] of Object.entries(data.edits))
      (validate(items.has(a) && !items.get(a).lamp && isTransform(i)),
        (result.edits[a] = { p: i.p, r: i.r, s: i.s, visible: i.visible }));
    for (let [a, i] of Object.entries(data.paint ?? {})) {
      let n = items.get(a);
      validate(n && !n.lamp && i && typeof i == 'object');
      let p = palette(n);
      for (let [l, A] of Object.entries(i))
        (validate(Object.hasOwn(p, l) && isHex(A?.tint) && inRange(A.mix, 0, 100)),
          ((result.paint[a] ??= {})[l] = { tint: A.tint.toLowerCase(), mix: A.mix }));
    }
    let lampIds = new Set();
    for (let a of data.lamps) {
      (validate(
        isTransform(a) && typeof a.id == 'string' && /^lamp-\d{1,3}$/.test(a.id) && !lampIds.has(a.id),
      ),
        lampIds.add(a.id),
        validate(['spot', 'point'].includes(a.kind) && isHex(a.color)));
      for (let i of ['intensity', 'distance', 'angle', 'penumbra']) validate(inRange(a[i], ...limits[i]));
      result.lamps.push({
        id: a.id,
        kind: a.kind,
        color: a.color,
        intensity: a.intensity,
        distance: a.distance,
        angle: a.angle,
        penumbra: a.penumbra,
        p: a.p,
        r: a.r,
        s: a.s,
        visible: a.visible,
      });
    }
    if (data.marks) {
      validate(Array.isArray(data.marks) && data.marks.length <= 16);
      for (let a of data.marks) {
        validate(isCamera(a) && typeof a.name == 'string' && a.name.length <= 32);
        let i =
          typeof a.thumb == 'string' &&
          a.thumb.length < 15e4 &&
          /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(a.thumb)
            ? a.thumb
            : '';
        result.marks.push({ name: a.name, thumb: i, eye: a.eye, at: a.at, fov: a.fov });
      }
    }
    return (isCamera(data.camera) && (result.camera = data.camera), result);
  }
  function addLamp(o, e) {
    let t = o.data.lamps;
    if (t.length >= 12) return null;
    let r = 1;
    for (; o.items.has('lamp-' + r);) r++;
    let s = o.vp.target,
      a = o.camera,
      i = a.position.clone().lerp(s, Math.min(0.85, 10 / a.position.distanceTo(s)));
    i.y = o.world.ground(i.x, i.z) + 3;
    let n = {
      ...lampDefaults,
      id: 'lamp-' + r,
      kind: e,
      p: i.toArray(),
      r: [0, 0, 0],
      s: [1, 1, 1],
      visible: true,
    };
    return (e === 'spot' && ((n.intensity = 265), (n.r[0] = 15)), t.push(n), buildLamp(o, n), n.id);
  }
  function buildLamp(o, e) {
    let t = new Group(),
      r = e.kind === 'spot',
      s = r ? new SpotLight() : new PointLight();
    (t.add(s), r && (s.target.position.set(0, -1, 0), t.add(s.target)));
    let a = new Group(),
      i = new Mesh(
        new SphereGeometry(0.39, 16, 12),
        new MeshBasicMaterial({ fog: false, toneMapped: false }),
      ),
      n = new Mesh(
        new TorusGeometry(0.55, 0.046, 6, 24),
        new MeshBasicMaterial({ color: 16761687, fog: false, toneMapped: false }),
      );
    if ((a.add(i, n), r)) {
      let l = new LineSegments(
        new EdgesGeometry(new ConeGeometry(0.56, 0.94, 8, 1, true)),
        new LineBasicMaterial({ color: 16761687, fog: false }),
      );
      ((l.position.y = -0.67), a.add(l));
    }
    t.add(a);
    let p = {
      id: e.id,
      name: (r ? '聚光灯 ' : '点光源 ') + e.id.slice(5),
      category: '自定义灯光',
      object: t,
      marker: a,
      light: s,
      lamp: e,
    };
    (o.items.set(e.id, p), o.scene.add(t), applyTransform(t, e), (p.base = readTransform(t)), updateLamp(p));
  }
  function updateLamp(o) {
    let { lamp: e, light: t, marker: r } = o;
    (t.color.set(e.color),
      (t.intensity = e.intensity),
      (t.distance = e.distance),
      e.kind === 'spot' && ((t.angle = ou(e.angle)), (t.penumbra = e.penumbra)),
      r.children[0].material.color.copy(t.color));
  }
  function removeLamp(o, e) {
    let t = o.items.get(e);
    t?.lamp &&
      (t.object.removeFromParent(),
      t.marker.traverse((r) => {
        (r.geometry?.dispose(), r.material?.dispose());
      }),
      t.light.dispose(),
      o.items.delete(e));
  }
  function nextId(o, e) {
    let t = 1;
    for (; o.items.has(e + t);) t++;
    return e + t;
  }
  function restoreCopy(o, e) {
    let t = o.sources.get(e.source),
      r = o.data.paint[t.id],
      s;
    r && paint(t);
    try {
      s = cloneItem(t, e.id, t.name + ' · 副本 ' + e.id.slice(5), o.scene);
    } finally {
      r && paint(t, r);
    }
    return (
      (s.originalKeys = t.originalKeys),
      applyTransform(s.object, e),
      (s.base = readTransform(s.object)),
      o.items.set(s.id, s),
      s
    );
  }
  function duplicateItem(o, e, t) {
    let r = readTransform(e.object);
    if (((r.visible = true), t && (r.p = t.toArray()), e.lamp)) {
      if (o.data.lamps.length >= 12) return null;
      let i = { ...e.lamp, ...r, id: nextId(o, 'lamp-') };
      return (o.data.lamps.push(i), buildLamp(o, i), o.items.get(i.id));
    }
    let s = { id: nextId(o, 'copy-'), source: e.sourceId || e.id, ...r },
      a = restoreCopy(o, s);
    if ((o.data.copies.push(s), o.data.paint[e.id])) {
      let i = structuredClone(o.data.paint[e.id]);
      ((o.data.paint[a.id] = i), paint(a, i));
    }
    return a;
  }
  function deleteItem(o, e) {
    let { id: t } = e;
    (o.vp.select(null),
      e.lamp
        ? (removeLamp(o, t), (o.data.lamps = o.data.lamps.filter((r) => r.id !== t)))
        : e.sourceId
          ? (disposeClone(e), (o.data.copies = o.data.copies.filter((r) => r.id !== t)))
          : (o.data.paint[t] && paint(e),
            applyTransform(e.object, e.base),
            (e.object.visible = false),
            o.data.deleted.push(t)),
      delete o.data.edits[t],
      delete o.data.paint[t],
      o.items.delete(t),
      o.vp.invalidate());
  }
  function restoreScene(o, e) {
    o.vp.select(null);
    let t = o.data,
      r = o.items,
      s = new Set(e.deleted);
    for (let n of t.lamps) removeLamp(o, n.id);
    let a = new Map(e.copies.map((n) => [n.id, n])),
      i = new Set();
    for (let n of t.copies)
      JSON.stringify(n) === JSON.stringify(a.get(n.id)) ? i.add(n.id) : disposeClone(r.get(n.id));
    o.items = new Map();
    for (let [n, p] of o.sources)
      ((!r.has(n) || t.edits[n]) && applyTransform(p.object, p.base),
        s.has(n) ? (p.object.visible = false) : o.items.set(n, p),
        JSON.stringify(t.paint[n]) !== JSON.stringify(e.paint[n]) && paint(p, e.paint[n]));
    o.data = e;
    for (let n of e.copies) {
      let p = n.id,
        l = i.has(p) ? r.get(p) : restoreCopy(o, n);
      (o.items.set(p, l),
        i.has(p) && t.edits[p] && applyTransform(l.object, l.base),
        (i.has(p) ? JSON.stringify(t.paint[p]) !== JSON.stringify(e.paint[p]) : e.paint[p]) &&
          paint(l, e.paint[p]));
    }
    for (let [n, p] of Object.entries(e.edits)) applyTransform(o.items.get(n).object, p);
    for (let n of e.lamps) buildLamp(o, n);
    (o.lighting.apply(e.env), o.vp.invalidate());
  }
  function recordTransform(o, e) {
    let t = readTransform(e.object);
    (e.lamp
      ? Object.assign(e.lamp, t)
      : JSON.stringify(t) === JSON.stringify(e.base)
        ? delete o.data.edits[e.id]
        : (o.data.edits[e.id] = t),
      o.vp.invalidate());
  }
  function resetTransform(o, e) {
    (applyTransform(e.object, e.base),
      e.lamp && (Object.assign(e.lamp, lampDefaults), updateLamp(e)),
      recordTransform(o, e));
  }
  var keyCache = new WeakMap();
  function originalColorKey(o) {
    let e = o.geometry.attributes.color;
    if (!e) return o.material.color.getHexString();
    if (keyCache.has(e)) return keyCache.get(e);
    let t = new Set();
    for (let s = 0; s < e.count; s++) {
      let a = e.getX(s),
        i = e.getY(s),
        n = e.getZ(s),
        p = Math.max(a, i, n);
      p > 0 && t.add([a, i, n].map((l) => Math.round((4095 * l) / p)).join('.'));
    }
    let r = [...t].sort().join('/');
    return (keyCache.set(e, r), r);
  }
  function collectColorKeys(o) {
    let e = o.object.userData.near;
    if (o.category === '树木' && e) {
      let t = originalColorKey(e.children[0]),
        r = originalColorKey(e.children[1]);
      o.originalKeys = { bark: t, leaves: r, all: t + '|' + r };
    } else if (o.category === '岩石') {
      let t = o.object.children[0];
      o.originalKeys = { all: t.userData.rockTint ? 'sandstone' : 'river/' + originalColorKey(t) };
    }
  }
  function linkedItems(o, e, t) {
    let r = e.originalKeys?.[t];
    return r
      ? Array.from(o.values()).filter((s) => s.category === e.category && s.originalKeys?.[t] === r)
      : [e];
  }
  var icons = {
    Search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    ChevronDown: '<path d="m6 9 6 6 6-6"/>',
    ChevronRight: '<path d="m9 18 6-6-6-6"/>',
    Folder:
      '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
    FolderOpen:
      '<path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/>',
    Sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
    SunMedium:
      '<circle cx="12" cy="12" r="4"/><path d="M12 3v1"/><path d="M12 20v1"/><path d="M3 12h1"/><path d="M20 12h1"/><path d="m18.364 5.636-.707.707"/><path d="m6.343 17.657-.707.707"/><path d="m5.636 5.636.707.707"/><path d="m17.657 17.657.707.707"/>',
    Sunrise:
      '<path d="M12 2v8"/><path d="m4.93 10.93 1.41 1.41"/><path d="M2 18h2"/><path d="M20 18h2"/><path d="m19.07 10.93-1.41 1.41"/><path d="M22 22H2"/><path d="m8 6 4-4 4 4"/><path d="M16 18a4 4 0 0 0-8 0"/>',
    Sunset:
      '<path d="M12 10V2"/><path d="m4.93 10.93 1.41 1.41"/><path d="M2 18h2"/><path d="M20 18h2"/><path d="m19.07 10.93-1.41 1.41"/><path d="M22 22H2"/><path d="m16 6-4 4-4-4"/><path d="M16 18a4 4 0 0 0-8 0"/>',
    Moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    Cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
    CloudSun:
      '<path d="M12 2v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="M20 12h2"/><path d="m19.07 4.93-1.41 1.41"/><path d="M15.947 12.65a4 4 0 0 0-5.925-4.128"/><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z"/>',
    CloudFog:
      '<path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M16 17H7"/><path d="M17 21H9"/>',
    Cloudy:
      '<path d="M17.5 21H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/><path d="M22 10a3 3 0 0 0-3-3h-2.207a5.502 5.502 0 0 0-10.702.5"/>',
    Wind: '<path d="M12.8 19.6A2 2 0 1 0 14 16H2"/><path d="M17.5 8a2.5 2.5 0 1 1 2 4H2"/><path d="M9.8 4.4A2 2 0 1 1 11 8H2"/>',
    TreePine:
      '<path d="m17 14 3 3.3a1 1 0 0 1-.7 1.7H4.7a1 1 0 0 1-.7-1.7L7 14h-.3a1 1 0 0 1-.7-1.7L9 9h-.2A1 1 0 0 1 8 7.3L12 3l4 4.3a1 1 0 0 1-.8 1.7H15l3 3.3a1 1 0 0 1-.7 1.7H17Z"/><path d="M12 22v-3"/>',
    Trees:
      '<path d="M10 10v.2A3 3 0 0 1 8.9 16H5a3 3 0 0 1-1-5.8V10a3 3 0 0 1 6 0Z"/><path d="M7 16v6"/><path d="M13 19v3"/><path d="M12 19h8.3a1 1 0 0 0 .7-1.7L18 14h.3a1 1 0 0 0 .7-1.7L16 9h.2a1 1 0 0 0 .8-1.7L13 3l-1.4 1.5"/>',
    Flower2:
      '<path d="M12 5a3 3 0 1 1 3 3m-3-3a3 3 0 1 0-3 3m3-3v1M9 8a3 3 0 1 0 3 3M9 8h1m5 0a3 3 0 1 1-3 3m3-3h-1m-2 3v-1"/><circle cx="12" cy="8" r="2"/><path d="M12 10v12"/><path d="M12 22c4.2 0 7-1.667 7-5-4.2 0-7 1.667-7 5Z"/><path d="M12 22c-4.2 0-7-1.667-7-5 4.2 0 7 1.667 7 5Z"/>',
    House:
      '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    Store:
      '<path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/><path d="M22 7v3a2 2 0 0 1-2 2a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7"/>',
    Building2:
      '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/>',
    MapPin:
      '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
    Box: '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
    Boxes:
      '<path d="M2.97 12.92A2 2 0 0 0 2 14.63v3.24a2 2 0 0 0 .97 1.71l3 1.8a2 2 0 0 0 2.06 0L12 19v-5.5l-5-3-4.03 2.42Z"/><path d="m7 16.5-4.74-2.85"/><path d="m7 16.5 5-3"/><path d="M7 16.5v5.17"/><path d="M12 13.5V19l3.97 2.38a2 2 0 0 0 2.06 0l3-1.8a2 2 0 0 0 .97-1.71v-3.24a2 2 0 0 0-.97-1.71L17 10.5l-5 3Z"/><path d="m17 16.5-5-3"/><path d="m17 16.5 4.74-2.85"/><path d="M17 16.5v5.17"/><path d="M7.97 4.42A2 2 0 0 0 7 6.13v4.37l5 3 5-3V6.13a2 2 0 0 0-.97-1.71l-3-1.8a2 2 0 0 0-2.06 0l-3 1.8Z"/><path d="M12 8 7.26 5.15"/><path d="m12 8 4.74-2.85"/><path d="M12 13.5V8"/>',
    Mountain: '<path d="m8 3 4 8 5-5 5 15H2L8 3z"/>',
    CableCar:
      '<path d="M10 3h.01"/><path d="M14 2h.01"/><path d="m2 9 20-5"/><path d="M12 12V6.5"/><rect width="16" height="10" x="4" y="12" rx="3"/><path d="M9 12v5"/><path d="M15 12v5"/><path d="M4 17h16"/>',
    Fence:
      '<path d="M4 3 2 5v15c0 .6.4 1 1 1h2c.6 0 1-.4 1-1V5Z"/><path d="M6 8h4"/><path d="M6 18h4"/><path d="m12 3-2 2v15c0 .6.4 1 1 1h2c.6 0 1-.4 1-1V5Z"/><path d="M14 8h4"/><path d="M14 18h4"/><path d="m20 3-2 2v15c0 .6.4 1 1 1h2c.6 0 1-.4 1-1V5Z"/>',
    Waves:
      '<path d="M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/>',
    Signpost:
      '<path d="M12 13v8"/><path d="M12 3v3"/><path d="M18 6a2 2 0 0 1 1.387.56l2.307 2.22a1 1 0 0 1 0 1.44l-2.307 2.22A2 2 0 0 1 18 13H6a2 2 0 0 1-1.387-.56l-2.306-2.22a1 1 0 0 1 0-1.44l2.306-2.22A2 2 0 0 1 6 6z"/>',
    Car: '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>',
    TreeDeciduous:
      '<path d="M8 19a4 4 0 0 1-2.24-7.32A3.5 3.5 0 0 1 9 6.03V6a3 3 0 1 1 6 0v.04a3.5 3.5 0 0 1 3.24 5.65A4 4 0 0 1 16 19Z"/><path d="M12 19v3"/>',
    Eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
    EyeOff:
      '<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/>',
    Undo2: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"/>',
    Redo2: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5A5.5 5.5 0 0 0 9.5 20H13"/>',
    Plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    Save: '<path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/>',
    Download:
      '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
    Upload:
      '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>',
    Camera:
      '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
    SlidersHorizontal:
      '<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>',
    RotateCcw: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    Focus:
      '<circle cx="12" cy="12" r="3"/><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/>',
    Move3D: '<path d="M5 3v16h16"/><path d="m5 19 6-6"/><path d="m2 6 3-3 3 3"/><path d="m18 16 3 3-3 3"/>',
    Scale3D:
      '<path d="M5 7v11a1 1 0 0 0 1 1h11"/><path d="M5.293 18.707 11 13"/><circle cx="19" cy="19" r="2"/><circle cx="5" cy="5" r="2"/>',
    MousePointer2:
      '<path d="M4.037 4.688a.495.495 0 0 1 .651-.651l16 6.5a.5.5 0 0 1-.063.947l-6.124 1.58a2 2 0 0 0-1.438 1.435l-1.579 6.126a.5.5 0 0 1-.947.063z"/>',
    Rotate3D:
      '<path d="M16.466 7.5C15.643 4.237 13.952 2 12 2 9.239 2 7 6.477 7 12s2.239 10 5 10c.342 0 .677-.069 1-.2"/><path d="m15.194 13.707 3.814 1.86-1.86 3.814"/><path d="M19 15.57c-1.804.885-4.274 1.43-7 1.43-5.523 0-10-2.239-10-5s4.477-5 10-5c4.838 0 8.873 1.718 9.8 4"/>',
    Grid3X3:
      '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/><path d="M9 3v18"/><path d="M15 3v18"/>',
    Magnet:
      '<path d="m6 15-4-4 6.75-6.77a7.79 7.79 0 0 1 11 11L13 22l-4-4 6.39-6.36a2.14 2.14 0 0 0-3-3L6 15"/><path d="m5 8 4 4"/><path d="m12 15 4 4"/>',
    Globe:
      '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
    BoxSelect:
      '<path d="M5 3a2 2 0 0 0-2 2"/><path d="M19 3a2 2 0 0 1 2 2"/><path d="M21 19a2 2 0 0 1-2 2"/><path d="M5 21a2 2 0 0 1-2-2"/><path d="M9 3h1"/><path d="M9 21h1"/><path d="M14 3h1"/><path d="M14 21h1"/><path d="M3 9v1"/><path d="M21 9v1"/><path d="M3 14v1"/><path d="M21 14v1"/>',
    Scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/>',
    Maximize:
      '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>',
    Minimize:
      '<path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/>',
    Route:
      '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
    Crosshair:
      '<circle cx="12" cy="12" r="10"/><line x1="22" x2="18" y1="12" y2="12"/><line x1="6" x2="2" y1="12" y2="12"/><line x1="12" x2="12" y1="6" y2="2"/><line x1="12" x2="12" y1="22" y2="18"/>',
    Axis3D: '<path d="M4 4v16h16"/><path d="m4 20 7-7"/>',
    Type: '<polyline points="4 7 4 4 20 4 20 7"/><line x1="9" x2="15" y1="20" y2="20"/><line x1="12" x2="12" y1="4" y2="20"/>',
    Info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    HelpCircle:
      '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
    Contrast: '<circle cx="12" cy="12" r="10"/><path d="M12 18a6 6 0 0 0 0-12v12z"/>',
    Sparkles:
      '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>',
    Aperture:
      '<circle cx="12" cy="12" r="10"/><path d="m14.31 8 5.74 9.94"/><path d="M9.69 8h11.48"/><path d="m7.38 12 5.74-9.94"/><path d="M9.69 16 3.95 6.06"/><path d="M14.31 16H2.83"/><path d="m16.62 12-5.74 9.94"/>',
    Lightbulb:
      '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
    LampDesk:
      '<path d="m14 5-3 3 2 7 8-8-7-2Z"/><path d="m14 5-3 3-3-3 3-3 3 3Z"/><path d="M9.5 6.5 4 12l3 6"/><path d="M3 22v-2c0-1.1.9-2 2-2h4a2 2 0 0 1 2 2v2H3Z"/>',
    LampCeiling: '<path d="M12 2v5"/><path d="M6 7h12l4 9H2l4-9Z"/><path d="M9.17 16a3 3 0 1 0 5.66 0"/>',
    Flashlight:
      '<path d="M18 6c0 2-2 2-2 4v10a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V10c0-2-2-2-2-4V2h12z"/><line x1="6" x2="18" y1="6" y2="6"/><line x1="12" x2="12" y1="12" y2="12"/>',
    Trash2:
      '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>',
    Copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    Check: '<path d="M20 6 9 17l-5-5"/>',
    X: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    ArrowDownToLine: '<path d="M12 17V3"/><path d="m6 11 6 6 6-6"/><path d="M19 21H5"/>',
    AlignVerticalJustifyEnd:
      '<rect width="14" height="6" x="5" y="12" rx="2"/><rect width="10" height="6" x="7" y="2" rx="2"/><path d="M2 22h20"/>',
    Link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    Link2:
      '<path d="M9 17H7A5 5 0 0 1 7 7h2"/><path d="M15 7h2a5 5 0 1 1 0 10h-2"/><line x1="8" x2="16" y1="12" y2="12"/>',
    Link2Off:
      '<path d="M9 17H7A5 5 0 0 1 7 7"/><path d="M15 7h2a5 5 0 0 1 4 8"/><line x1="8" x2="12" y1="12" y2="12"/><line x1="2" x2="22" y1="2" y2="22"/>',
    Menu: '<line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="18" y2="18"/>',
    Ellipsis: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
    FolderInput:
      '<path d="M2 9V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-1"/><path d="M2 13h10"/><path d="m9 16 3-3-3-3"/>',
    FileJson:
      '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 12a1 1 0 0 0-1 1v1a1 1 0 0 1-1 1 1 1 0 0 1 1 1v1a1 1 0 0 0 1 1"/><path d="M14 18a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1 1 1 0 0 1-1-1v-1a1 1 0 0 0-1-1"/>',
    FileDown:
      '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M12 18v-6"/><path d="m9 15 3 3 3-3"/>',
    FileUp:
      '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M12 12v6"/><path d="m15 15-3-3-3 3"/>',
    ChevronUp: '<path d="m18 15-6-6-6 6"/>',
    ListTree:
      '<path d="M21 12h-8"/><path d="M21 6H8"/><path d="M21 18h-8"/><path d="M3 6v4c0 1.1.9 2 2 2h3"/><path d="M3 10v6c0 1.1.9 2 2 2h3"/>',
    Layers3:
      '<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"/><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"/><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"/>',
    Layers:
      '<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"/><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"/><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"/>',
    PanelLeft: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/>',
    PanelRight: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M15 3v18"/>',
    Keyboard:
      '<path d="M10 8h.01"/><path d="M12 12h.01"/><path d="M14 8h.01"/><path d="M16 12h.01"/><path d="M18 8h.01"/><path d="M6 8h.01"/><path d="M7 16h10"/><path d="M8 12h.01"/><rect width="20" height="16" x="2" y="4" rx="2"/>',
    SunDim:
      '<circle cx="12" cy="12" r="4"/><path d="M12 4h.01"/><path d="M20 12h.01"/><path d="M12 20h.01"/><path d="M4 12h.01"/><path d="M17.657 6.343h.01"/><path d="M17.657 17.657h.01"/><path d="M6.343 17.657h.01"/><path d="M6.343 6.343h.01"/>',
    Settings2:
      '<path d="M20 7h-9"/><path d="M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',
    ArrowUpRight: '<path d="M7 7h10v10"/><path d="M7 17 17 7"/>',
    Move: '<path d="M12 2v20"/><path d="m15 19-3 3-3-3"/><path d="m19 9 3 3-3 3"/><path d="M2 12h20"/><path d="m5 9-3 3 3 3"/><path d="m9 5 3-3 3 3"/>',
    ArrowRightLeft:
      '<path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/>',
    Pipette:
      '<path d="m2 22 1-1h3l9-9"/><path d="M3 21v-3l9-9"/><path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z"/>',
    Mouse: '<rect x="5" y="2" width="14" height="20" rx="7"/><path d="M12 6v4"/>',
    Hand: '<path d="M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2"/><path d="M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2"/><path d="M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>',
    Gamepad2:
      '<line x1="6" x2="10" y1="11" y2="11"/><line x1="8" x2="8" y1="9" y2="13"/><line x1="15" x2="15.01" y1="12" y2="12"/><line x1="18" x2="18.01" y1="10" y2="10"/><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z"/>',
    Play: '<polygon points="6 3 20 12 6 21 6 3"/>',
    Pause:
      '<rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/>',
    Image:
      '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
    Film: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 3v18"/><path d="M3 7.5h4"/><path d="M3 12h18"/><path d="M3 16.5h4"/><path d="M17 3v18"/><path d="M17 7.5h4"/><path d="M17 16.5h4"/>',
    SquareDashed:
      '<path d="M5 3a2 2 0 0 0-2 2"/><path d="M19 3a2 2 0 0 1 2 2"/><path d="M21 19a2 2 0 0 1-2 2"/><path d="M5 21a2 2 0 0 1-2-2"/><path d="M9 3h1"/><path d="M9 21h1"/><path d="M14 3h1"/><path d="M14 21h1"/><path d="M3 9v1"/><path d="M21 9v1"/><path d="M3 14v1"/><path d="M21 14v1"/>',
    Compass:
      '<path d="m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z"/><circle cx="12" cy="12" r="10"/>',
    TriangleAlert:
      '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    Lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    LockOpen: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>',
    View: '<path d="M21 17v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2"/><path d="M21 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v2"/><circle cx="12" cy="12" r="1"/><path d="M18.944 12.33a1 1 0 0 0 0-.66 7.5 7.5 0 0 0-13.888 0 1 1 0 0 0 0 .66 7.5 7.5 0 0 0 13.888 0"/>',
    SplitSquareHorizontal:
      '<path d="M8 19H5c-1 0-2-1-2-2V7c0-1 1-2 2-2h3"/><path d="M16 5h3c1 0 2 1 2 2v10c0 1-1 2-2 2h-3"/><line x1="12" x2="12" y1="4" y2="20"/>',
    SquareSplitHorizontal:
      '<path d="M8 19H5c-1 0-2-1-2-2V7c0-1 1-2 2-2h3"/><path d="M16 5h3c1 0 2 1 2 2v10c0 1-1 2-2 2h-3"/><line x1="12" x2="12" y1="4" y2="20"/>',
    Blend: '<circle cx="9" cy="9" r="7"/><circle cx="15" cy="15" r="7"/>',
    Monitor:
      '<rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/>',
    Fullscreen:
      '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><rect width="10" height="8" x="7" y="8" rx="1"/>',
    Pin: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
    RefreshCcw:
      '<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/>',
    Map: '<path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z"/><path d="M15 5.764v15"/><path d="M9 3.236v15"/>',
    Landmark:
      '<line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/>',
    ArrowDown: '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
    MousePointerClick:
      '<path d="M14 4.1 12 6"/><path d="m5.1 8-2.9-.8"/><path d="m6 12-1.9 2"/><path d="M7.2 2.2 8 5.1"/><path d="M9.037 9.69a.498.498 0 0 1 .653-.653l11 4.5a.5.5 0 0 1-.074.949l-4.349 1.041a1 1 0 0 0-.74.739l-1.04 4.35a.5.5 0 0 1-.95.074z"/>',
    LocateFixed:
      '<line x1="2" x2="5" y1="12" y2="12"/><line x1="19" x2="22" y1="12" y2="12"/><line x1="12" x2="12" y1="2" y2="5"/><line x1="12" x2="12" y1="19" y2="22"/><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3"/>',
    Expand:
      '<path d="m21 21-6-6m6 6v-4.8m0 4.8h-4.8"/><path d="M3 16.2V21m0 0h4.8M3 21l6-6"/><path d="M21 7.8V3m0 0h-4.8M21 3l-6 6"/><path d="M3 7.8V3m0 0h4.8M3 3l6 6"/>',
    Shrink:
      '<path d="m15 15 6 6m-6-6v4.8m0-4.8h4.8"/><path d="M9 19.8V15m0 0H4.2M9 15l-6 6"/><path d="M15 4.2V9m0 0h4.8M15 9l6-6"/><path d="M9 4.2V9m0 0H4.2M9 9 3 3"/>',
    Star: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>',
    RotateCw: '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
    MountainSnow:
      '<path d="m8 3 4 8 5-5 5 15H2L8 3z"/><path d="M4.14 15.08c2.62-1.57 5.24-1.43 7.86.42 2.74 1.94 5.49 2 8.23.19"/>',
    Paintbrush:
      '<path d="m14.622 17.897-10.68-2.913"/><path d="M18.376 2.622a1 1 0 1 1 3.002 3.002L17.36 9.643a.5.5 0 0 0 0 .707l.944.944a2.41 2.41 0 0 1 0 3.408l-.944.944a.5.5 0 0 1-.707 0L8.354 7.348a.5.5 0 0 1 0-.707l.944-.944a2.41 2.41 0 0 1 3.408 0l.944.944a.5.5 0 0 0 .707 0z"/><path d="M9 8c-1.804 2.71-3.97 3.46-6.583 3.948a.507.507 0 0 0-.302.819l7.32 8.883a1 1 0 0 0 1.185.204C12.735 20.405 16 16.792 16 15"/>',
    ChevronLeft: '<path d="m15 18-6-6 6-6"/>',
    SquareStack:
      '<path d="M4 10c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h4c1.1 0 2 .9 2 2"/><path d="M10 16c-1.1 0-2-.9-2-2v-4c0-1.1.9-2 2-2h4c1.1 0 2 .9 2 2"/><rect width="8" height="8" x="14" y="14" rx="2"/>',
    ScanLine:
      '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 12h10"/>',
    CircleDot: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="1"/>',
    MoveHorizontal: '<path d="m18 8 4 4-4 4"/><path d="M2 12h20"/><path d="m6 8-4 4 4 4"/>',
    Zap: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
    CircleHelp:
      '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
    Palette:
      '<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/>',
    CheckCheck: '<path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/>',
    CloudOff:
      '<path d="m2 2 20 20"/><path d="M5.782 5.782A7 7 0 0 0 9 19h8.5a4.5 4.5 0 0 0 1.307-.193"/><path d="M21.532 16.5A4.5 4.5 0 0 0 17.5 10h-1.79A7.008 7.008 0 0 0 10 5.07"/>',
    FileBox:
      '<path d="M14.5 22H18a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v4"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M3 13.1a2 2 0 0 0-1 1.76v3.24a2 2 0 0 0 .97 1.78L6 21.7a2 2 0 0 0 2.03.01L11 19.9a2 2 0 0 0 1-1.76V14.9a2 2 0 0 0-.97-1.78L8 11.3a2 2 0 0 0-2.03-.01Z"/><path d="M7 17v5"/><path d="M11.7 14.2 7 17l-4.7-2.8"/>',
    Coffee:
      '<path d="M10 2v2"/><path d="M14 2v2"/><path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"/><path d="M6 2v2"/>',
    PlusCircle: '<circle cx="12" cy="12" r="10"/><path d="M8 12h8"/><path d="M12 8v8"/>',
    FolderTree:
      '<path d="M20 10a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2.5a1 1 0 0 1-.8-.4l-.9-1.2A1 1 0 0 0 15 3h-2a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1Z"/><path d="M20 21a1 1 0 0 0 1-1v-3a1 1 0 0 0-1-1h-2.9a1 1 0 0 1-.88-.55l-.42-.85a1 1 0 0 0-.92-.6H13a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1Z"/><path d="M3 5a2 2 0 0 0 2 2h3"/><path d="M3 3v13a2 2 0 0 0 2 2h3"/>',
    Clipboard:
      '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>',
    Smartphone: '<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>',
    PaintBucket:
      '<path d="m19 11-8-8-8.6 8.6a2 2 0 0 0 0 2.8l5.2 5.2c.8.8 2 .8 2.8 0L19 11Z"/><path d="m5 2 5 5"/><path d="M2 13h15"/><path d="M22 20a2 2 0 1 1-4 0c0-1.6 1.7-2.4 2-4 .3 1.6 2 2.4 2 4Z"/>',
    Pickaxe:
      '<path d="M14.531 12.469 6.619 20.38a1 1 0 1 1-3-3l7.912-7.912"/><path d="M15.686 4.314A12.5 12.5 0 0 0 5.461 2.958 1 1 0 0 0 5.58 4.71a22 22 0 0 1 6.318 3.393"/><path d="M17.7 3.7a1 1 0 0 0-1.4 0l-4.6 4.6a1 1 0 0 0 0 1.4l2.6 2.6a1 1 0 0 0 1.4 0l4.6-4.6a1 1 0 0 0 0-1.4z"/><path d="M19.686 8.314a12.501 12.501 0 0 1 1.356 10.225 1 1 0 0 1-1.751-.119 22 22 0 0 0-3.393-6.319"/>',
    Cylinder: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/>',
    Castle:
      '<path d="M22 20v-9H2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2Z"/><path d="M18 11V4H6v7"/><path d="M15 22v-4a3 3 0 0 0-3-3a3 3 0 0 0-3 3v4"/><path d="M22 11V9"/><path d="M2 11V9"/><path d="M6 4V2"/><path d="M18 4V2"/><path d="M10 4V2"/><path d="M14 4V2"/>',
    DoorOpen:
      '<path d="M13 4h3a2 2 0 0 1 2 2v14"/><path d="M2 20h3"/><path d="M13 20h9"/><path d="M10 12v.01"/><path d="M13 4.562v16.157a1 1 0 0 1-1.242.97L5 20V5.562a2 2 0 0 1 1.515-1.94l4-1A2 2 0 0 1 13 4.561Z"/>',
    Building:
      '<rect width="16" height="20" x="4" y="2" rx="2" ry="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01"/><path d="M16 6h.01"/><path d="M12 6h.01"/><path d="M12 10h.01"/><path d="M12 14h.01"/><path d="M16 10h.01"/><path d="M16 14h.01"/><path d="M8 10h.01"/><path d="M8 14h.01"/>',
    Warehouse:
      '<path d="M22 8.35V20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.35A2 2 0 0 1 3.26 6.5l8-3.2a2 2 0 0 1 1.48 0l8 3.2A2 2 0 0 1 22 8.35Z"/><path d="M6 18h12"/><path d="M6 14h12"/><rect width="12" height="12" x="6" y="10"/>',
    Sprout:
      '<path d="M7 20h10"/><path d="M10 20c5.5-2.5.8-6.4 3-10"/><path d="M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z"/><path d="M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z"/>',
    MoonStar: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9"/><path d="M20 3v4"/><path d="M22 5h-4"/>',
    CircleGauge:
      '<path d="M15.6 2.7a10 10 0 1 0 5.7 5.7"/><circle cx="12" cy="12" r="2"/><path d="M13.4 10.6 19 5"/>',
    Radio:
      '<path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"/><path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5"/><circle cx="12" cy="12" r="2"/><path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5"/><path d="M19.1 4.9C23 8.8 23 15.1 19.1 19"/>',
    Orbit:
      '<circle cx="12" cy="12" r="3"/><circle cx="19" cy="5" r="2"/><circle cx="5" cy="19" r="2"/><path d="M10.4 21.9a10 10 0 0 0 9.941-15.416"/><path d="M13.5 2.1a10 10 0 0 0-9.841 15.416"/>',
    PersonStanding:
      '<circle cx="12" cy="5" r="1"/><path d="m9 20 3-6 3 6"/><path d="m6 8 6 2 6-2"/><path d="M12 10v4"/>',
    Home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  };
  function icon(o, e = 16) {
    return `<svg aria-hidden="true" width="${e}" height="${e}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[o] || icons.Box}</svg>`;
  }
  var swatches = [
      '#e8755d',
      '#f5a052',
      '#f4cc6c',
      '#98bd72',
      '#38947d',
      '#50b8cf',
      '#487ed3',
      '#9275d8',
      '#ee93b4',
      '#f7e8cc',
      '#404953',
    ],
    byId = (o) => document.getElementById(o),
    escapeHTML = (o) =>
      String(o).replace(
        /[&<>"']/g,
        (e) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[e],
      ),
    menuItem = (o, e, t = '', r = '', s = '') =>
      '<button class="' + s + '" data-cmd="' + o + '" title="' + (r || t) + '">' + icon(e) + t + '</button>',
    z4 = [
      ['sun', '太阳光', 'Sun', '#ffc364'],
      ['sky', '天空与环境光', 'CloudSun', '#86cafd'],
      ['fog', '指数高度雾', 'CloudFog', '#b1cbd8'],
      ['shadow', '阴影与曝光', 'Contrast', '#c3afe9'],
    ],
    Bu = (o) => z4.some((e) => e[0] === o),
    m4 = {
      自定义灯光: ['Lightbulb', '#fcce73'],
      建筑: ['House', '#e2b787'],
      树木: ['TreePine', '#82c399'],
      道具: ['Box', '#94bedd'],
      桥梁: ['Fence', '#cca983'],
      载具: ['Car', '#87b8ea'],
      角色: ['PersonStanding', '#ca9cde'],
      岩石: ['Mountain', '#a8afba'],
    };
  function B4(o) {
    let e = o.sourceId || o.id;
    return e.startsWith('station')
      ? 'CableCar'
      : e === 'den'
        ? 'Mountain'
        : e === 'mill'
          ? 'Warehouse'
          : o.category === '建筑' && e !== 'cabin'
            ? 'Store'
            : o.lamp?.kind === 'spot'
              ? 'Flashlight'
              : m4[o.category]?.[0] || 'Box';
  }
  var uu = {
      sun: [
        ['sunIntensity', '强度'],
        ['sunColor', '光源颜色'],
        ['azimuth', '方位角'],
        ['elevation', '高度角'],
      ],
      sky: [
        ['skyColor', '天空颜色'],
        ['horizonColor', '地平线'],
        ['cloudOpacity', '云层不透明度'],
        ['ambientIntensity', '环境光强度'],
        ['ambientColor', '天空光'],
        ['groundColor', '地面反射'],
        ['rimIntensity', '轮廓光'],
      ],
      fog: [
        ['fogDensity', '雾气密度'],
        ['fogColor', '雾气颜色'],
        ['fogHeight', '雾层高度'],
        ['fogFalloff', '高度衰减'],
      ],
      shadow: [
        ['shadowStrength', '阴影强度'],
        ['shadowBias', '阴影偏移'],
        ['exposure', '曝光倍率'],
      ],
    },
    E1 = (o, e = 3) => Number(o.toFixed(e)),
    fu = (o, e, t) =>
      '<button data-cmd="toggle:' +
      o +
      '" role="switch" aria-checked="' +
      e +
      '" title="' +
      t +
      '"><i class="toggle ' +
      (e ? 'active' : '') +
      '"></i></button>',
    Uz = (o) => menuItem('restore:' + o, 'RotateCcw', '', '重置本组'),
    Qz = {
      azimuth: '0° 北，90° 东，180° 南，270° 西',
      elevation: '太阳距离地平线的角度',
      fogDensity: '数值越大，远处的雾气越浓',
      fogHeight: '雾层开始变淡的世界高度（米）',
      fogFalloff: '越大，雾越集中于低处。设为 0 可获得均匀的距离雾',
      shadowBias: '微调阴影与接收面的距离，消除阴影条纹',
      exposure: '整体画面亮度倍率',
      distance: '灯光最远照射距离（米）',
      angle: '聚光灯半角',
    };
  function y1([o, e], t) {
    let r = t[o],
      s = limits[o],
      a = ' data-k="' + o + '" aria-label="' + e + '"',
      i;
    if (!s)
      i =
        '<input type="color" value="' +
        r +
        '"' +
        a +
        '><input type="text" class="hex" value="' +
        r +
        '" maxlength="7" spellcheck="false"' +
        a +
        '>';
    else {
      let [n, p, l, A] = s,
        c = ' min="' + n + '" max="' + p + '" step="' + l + '" value="' + E1(r, 6) + '"' + a;
      ((i =
        '<input type="range"' +
        c +
        ' style="--fill:' +
        (100 * (r - n)) / (p - n) +
        '%"><input type="number"' +
        c +
        '>'),
        A && (e += ' ' + A));
    }
    return '<div class="param" title="' + (Qz[o] || e) + '"><span>' + e + '</span>' + i + '</div>';
  }
  function createPanels(o) {
    let e = new Set(),
      t = new Set(['环境与光照', '建筑', '自定义灯光']),
      r = byId('props'),
      s = '',
      a = true,
      i,
      n = () => o.active,
      p = (E) => !!(o.data.edits[E] || o.data.paint[E] || o.items.get(E)?.sourceId),
      l = true,
      A,
      c = 'all';
    function h(E, H) {
      if (!H.length) return '';
      let F = s || t.has(E);
      return (
        '<button class="folder" data-cmd="folder:' +
        E +
        '">' +
        icon(F ? 'ChevronDown' : 'ChevronRight', 13) +
        icon(F ? 'FolderOpen' : 'Folder', 16) +
        E +
        '<span class="count">' +
        H.length +
        '</span></button>' +
        (F
          ? H.map(([L, v, D, Z, O]) => {
              let Q = O !== void 0,
                j = [n() === L ? ' selected' : '', O === false ? ' muted' : '', p(L) ? ' changed' : ''].join(
                  '',
                ),
                re = Q ? menuItem('hide:' + L, O ? 'Eye' : 'EyeOff', '', O ? '隐藏' : '显示', 'vis') : '';
              return (
                '<div class="row' +
                j +
                '" data-key="' +
                L +
                '" data-cmd="choose:' +
                L +
                '" style="--category:' +
                Z +
                '" title="' +
                escapeHTML(v) +
                '">' +
                icon(D, 15) +
                '<span class="label">' +
                escapeHTML(v) +
                '</span>' +
                re +
                '</div>'
              );
            }).join('')
          : '')
      );
    }
    let d = (E, H) => !s || (E + ' ' + H).toLowerCase().includes(s);
    function B(E = false) {
      let H = o.items.get(n());
      E && t.add(H?.category || '环境与光照');
      let F = new Map(Object.keys(m4).map((L) => [L, []]));
      for (let L of o.items.values())
        d(L.name, L.category + ' ' + L.id + ' ' + (L.sourceId || '')) &&
          (F.has(L.category) || F.set(L.category, []),
          F.get(L.category).push([L.id, L.name, B4(L), m4[L.category]?.[1], L.object.visible]));
      let w = h(
        '环境与光照',
        z4.filter((L) => d(L[1], '环境与光照 ' + L[0])),
      );
      for (let [L, v] of F) w += h(L, v);
      ((byId('objects').innerHTML = w || '<div class="empty">没有匹配的物体</div>'),
        (byId('count').textContent = o.items.size + 4),
        E && byId('objects').querySelector('.selected')?.scrollIntoView({ block: 'nearest' }),
        (byId('activeInfo').innerHTML =
          icon(H ? B4(H) : 'Layers3', 15) +
          escapeHTML(H?.name || '环境与光照') +
          '<span style="margin-left:auto">' +
          (H ? '已选中' : '世界空间') +
          '</span>'));
    }
    function z(E, H, F, w, L, v = '') {
      return (
        '<section class="group ' +
        (e.has(E) ? 'closed' : '') +
        '" id="sec-' +
        E +
        '" style="--accent:' +
        w +
        '"><h3 data-cmd="fold:' +
        E +
        '">' +
        icon('ChevronDown', 14) +
        icon(F, 16) +
        H +
        v +
        '</h3><div class="body">' +
        L +
        '</div></section>'
      );
    }
    function f() {
      let E = o.data.env;
      ((r.innerHTML =
        '<div class="presets"><div class="line"><b>光照预设</b>' +
        menuItem('resetEnv', 'RotateCcw', '重置') +
        '</div><div class="preset">' +
        presets
          .map(
            (H, F) =>
              '<button data-preset="' +
              F +
              '" data-cmd="preset:' +
              F +
              '" style="--tone:' +
              ['#ffc663', '#ffbc8e', '#ff8b62', '#abbbff'][F] +
              '">' +
              icon(['Sun', 'Sunrise', 'Sunset', 'MoonStar'][F], 16) +
              H.name +
              '</button>',
          )
          .join('') +
        '</div></div>' +
        z4
          .map(([H, F, w, L]) =>
            z(
              H,
              F,
              w,
              L,
              uu[H].map((v) => y1(v, E)).join(''),
              H === 'fog'
                ? fu('fogEnabled', E.fogEnabled, '开关雾气')
                : H === 'shadow'
                  ? fu('shadows', E.shadows, '开关阴影')
                  : Uz(H),
            ),
          )
          .join('')),
        m(),
        u());
    }
    function u() {
      for (let E of ['fogEnabled', 'shadows'])
        for (let H of E === 'fogEnabled'
          ? ['fogColor', 'fogHeight', 'fogDensity', 'fogFalloff']
          : ['shadowBias', 'shadowStrength'])
          r.querySelectorAll('[data-k=' + H + ']').forEach((F) => {
            ((F.disabled = !o.data.env[E]), (F.parentElement.style.opacity = F.disabled ? 0.44 : 1));
          });
    }
    function m() {
      r.querySelectorAll('[data-preset]').forEach((E) =>
        E.classList.toggle(
          'on',
          Object.entries(presets[+E.dataset.preset].values).every(([H, F]) => o.data.env[H] === F),
        ),
      );
    }
    function x(E) {
      let H = o.data.paint[E.id];
      return { ...(H?.[c] || H?.all || { tint: palette(E)[c].tint, mix: 100 }) };
    }
    function g(E) {
      let H = palette(E),
        F = o.data.paint[E.id] || {};
      if (!H.all) return '';
      (A !== E.id || !H[c]) && ((A = E.id), (c = 'all'));
      let w = x(E),
        L = Object.entries(H)
          .map(([j, re]) => {
            let se = F[j]?.tint || F.all?.tint || re.tint,
              V =
                j === 'all'
                  ? '整体改色，保留单独设置的分区颜色'
                  : F[j]
                    ? '已单独设置，重置后跟随整体'
                    : re.label;
            return (
              '<button data-cmd="part:' +
              j +
              '" title="' +
              V +
              '" class="' +
              (j === c ? 'on' : '') +
              '"><i style="background:' +
              se +
              '"></i>' +
              re.label +
              '</button>'
            );
          })
          .join(''),
        v = swatches
          .map(
            (j) =>
              '<button class="swatch" data-cmd="dye:' +
              j +
              '" style="--swatch:' +
              j +
              '" title="' +
              j.toUpperCase() +
              '"></button>',
          )
          .join(''),
        D = H[c].label,
        Z = E.originalKeys ? linkedItems(o.items, E, c).length : 0,
        Q =
          (Z
            ? '<button class="sync-paint" data-cmd="syncColor" role="switch" aria-checked="' +
              l +
              '" title="按模型原始底色匹配，忽略随机明暗。关闭后只修改选中物体。">' +
              icon(l ? 'Link2' : 'Link2Off', 15) +
              '同原色联动<span>影响 ' +
              (l ? Z : 1) +
              (E.category === '树木' ? ' 棵' : ' 块') +
              '</span><i class="toggle ' +
              (l ? 'active' : '') +
              '"></i></button>'
            : '') +
          (Object.keys(H).length > 1 ? '<div class="regions">' + L + '</div>' : '') +
          y1(['tint', D.length < 5 ? D + '颜色' : '材质色'], w) +
          y1(['mix', '混合强度'], w) +
          '<div class="swatches">' +
          v +
          '</div><div class="paint-reset">' +
          menuItem('resetPart', 'RotateCcw', '重置当前颜色') +
          menuItem('resetPaint', 'Palette', '恢复全部原色') +
          '</div>';
      return z('paint', '材质颜色', 'Palette', '#ecb494', Q);
    }
    function M(E, H, F = false) {
      let w = o.data.paint,
        L = l ? linkedItems(o.items, E, F ? 'all' : c) : [E];
      for (let v of L) {
        let D = v.id;
        (H
          ? ((w[D] ??= {})[c] = { ...H })
          : w[D] && (delete w[D][c], (F || !Object.keys(w[D]).length) && delete w[D]),
          paint(v, w[D]));
      }
      (L.length > 1 &&
        byId('objects')
          .querySelectorAll('.row')
          .forEach((v) => v.classList.toggle('changed', p(v.dataset.key))),
        r.querySelectorAll('.regions button').forEach((v) => {
          let D = v.dataset.cmd.split(':')[1],
            Z = w[E.id];
          ((v.firstChild.style.background = Z?.[D]?.tint || Z?.all?.tint || palette(E)[D].tint),
            D !== 'all' && (v.title = Z?.[D] ? '已单独设置，重置后跟随整体' : v.textContent));
        }),
        R(),
        o.vp.invalidate());
    }
    function P() {
      let E = o.items.get(n());
      if (!E) {
        r.innerHTML =
          '<div class="empty">' +
          icon('MousePointerClick', 35) +
          '从视口或左侧大纲选择物体<br>双击物体可聚焦到它的位置</div>';
        return;
      }
      let H =
          '<div class="selection-head"><div class="lamphead">' +
          icon(B4(E), 22) +
          '<div><b title="' +
          escapeHTML(E.name) +
          '">' +
          escapeHTML(E.name) +
          '</b><div class="sub">' +
          E.category +
          ' · ' +
          E.id +
          '</div></div>' +
          menuItem('hide:' + E.id, E.object.visible ? 'Eye' : 'EyeOff', '', '显示 / 隐藏') +
          '</div><div class="selection-actions" role="group" aria-label="所选物体操作">' +
          menuItem('duplicate', 'Copy', '复制<kbd>Alt</kbd>', '复制到旁边，也可按住 Alt 拖出副本') +
          menuItem('delete', 'Trash2', '删除<kbd>Del</kbd>', '删除所选物体，Ctrl+Z 撤销') +
          '</div></div>',
        F = ['X', 'Y', 'Z'],
        w = '<div class="sub" style="margin:4px 0 7px">世界坐标 · Y 轴向上 · 单位为米</div>',
        L = readTransform(E.object);
      for (let [v, D] of [
        ['p', '位置'],
        ['r', '旋转 °'],
        ['s', '缩放'],
      ])
        (v === 's' && E.lamp) ||
          (v === 'r' && E.lamp?.kind === 'point') ||
          (w +=
            '<div class="axis-row"><span>' +
            D +
            '</span>' +
            F.map(
              (Z, O) =>
                '<label style="--a:' +
                ['#fa8081', '#9ad87c', '#79b4ff'][O] +
                '"><b title="拖动调节">' +
                Z +
                '</b><input type="number" step="' +
                (v === 'r' ? 1 : 0.01) +
                '" data-axis="' +
                v +
                O +
                '" aria-label="' +
                D +
                Z +
                '" value="' +
                E1(L[v][O]) +
                '"></label>',
            ).join('') +
            (v === 's'
              ? menuItem('link', a ? 'Link2' : 'Link2Off', '', '等比缩放', a ? 'on' : '')
              : '<span style="min-width:18px"></span>') +
            '</div>');
      if (
        ((w +=
          '<div class="objactions">' +
          menuItem('focus', 'Focus', '聚焦') +
          menuItem('drop', 'ArrowDownToLine', '落地') +
          menuItem('resetItem', 'RotateCcw', '重置') +
          '</div>'),
        (H += z('transform', '变换', 'Move3D', '#8dc2ff', w)),
        E.lamp)
      ) {
        let v = E.lamp,
          D = [
            ['color', '颜色'],
            ['intensity', '强度'],
            ['distance', '衰减半径'],
          ];
        (v.kind === 'spot' && D.push(['angle', '锥角'], ['penumbra', '边缘柔和度']),
          (H += z('lamp', '光源属性', 'Lightbulb', '#ffd47e', D.map((Z) => y1(Z, v)).join(''))));
      } else H += g(E);
      r.innerHTML =
        H + '<p class="note">按住 Alt 拖出副本　Ctrl+Z 撤销<br>W 移动　E 旋转　R 缩放　F 聚焦</p>';
    }
    function R() {
      let E = o.items.get(n());
      if (!E) return;
      let H = readTransform(E.object);
      (r.querySelectorAll('[data-axis]').forEach((F) => {
        let [w, L] = F.dataset.axis;
        document.activeElement !== F && (F.value = E1(H[w][+L]));
      }),
        byId('objects').querySelector('.selected')?.classList.toggle('changed', p(E.id)));
    }
    function q(E = o.tab, H = false) {
      if (
        ((o.tab = E),
        document
          .querySelectorAll('#tabs button')
          .forEach((F) => F.classList.toggle('on', F.dataset.cmd === E)),
        E === 'item')
      )
        P();
      else if ((H && e.delete(n()), f(), H)) {
        let F = byId('sec-' + n());
        n() === 'sun'
          ? (r.scrollTop = 0)
          : F && (r.scrollTop += F.getBoundingClientRect().top - r.getBoundingClientRect().top);
      }
    }
    function S(E, H) {
      let F = o.items.get(n()),
        [w, L] = E;
      if (!F || !Number.isFinite(H)) return;
      let v = F.object,
        D = Math.max(w === 's' ? 0.01 : -1e3, Math.min(w === 's' ? 100 : 1e3, H));
      (w === 'p' && v.position.setComponent(+L, D),
        w === 'r' && (v.rotation['xyz'[+L]] = (D * Math.PI) / 180),
        w === 's' &&
          (a
            ? v.scale.multiplyScalar(D / v.scale.getComponent(+L)).clampScalar(0.01, 100)
            : v.scale.setComponent(+L, D)),
        o.transformChanged(F),
        o.vp.updateTool());
    }
    function y(E, H) {
      let F = E.dataset.k,
        w = o.items.get(n()),
        L = o.tab === 'item' ? w?.lamp : null,
        v = F === 'tint' || F === 'mix',
        D = v ? x(w) : L || o.data.env;
      if (E.dataset.axis) {
        if ((E.value !== '' && S(E.dataset.axis, E.valueAsNumber), H && w)) {
          let [Q, j] = E.dataset.axis;
          E.value = E1(readTransform(w.object)[Q][+j]);
        }
        return;
      }
      if (!F) return;
      let Z = limits[F],
        O = E.value;
      if (Z) {
        if (!O || !Number.isFinite(+O)) {
          H && (E.value = D[F]);
          return;
        }
        O = Math.min(Z[1], Math.max(Z[0], +O));
      } else {
        if ((/^[0-9a-f]{6}$/i.test(O) && (O = '#' + O), !/^#[0-9a-f]{6}$/i.test(O))) {
          H && (E.value = D[F]);
          return;
        }
        O = O.toLowerCase();
      }
      if (v && D[F] === O) {
        H && (E.value = O);
        return;
      }
      D[F] = O;
      for (let Q of r.querySelectorAll('[data-k=' + F + ']'))
        ((E !== Q || H) && (Q.value = O),
          Q.type === 'range' && Q.style.setProperty('--fill', (100 * (O - Z[0])) / (Z[1] - Z[0]) + '%'));
      (v ? M(w, D) : L ? updateLamp(w) : (o.lighting.apply(D), m()), o.vp.invalidate());
    }
    (r.addEventListener('input', (E) => {
      (o.startEdit(), y(E.target, false), scheduleSave());
    }),
      r.addEventListener('change', (E) => {
        (o.startEdit(), y(E.target, true), o.endEdit());
      }),
      r.addEventListener('focusout', (E) => {
        E.target.matches('input') && o.endEdit();
      }),
      r.addEventListener('keydown', (E) => {
        E.key === 'Enter' && E.target.blur();
      }),
      r.addEventListener('pointerdown', (E) => {
        if (!E.target.matches('.axis-row label b')) return;
        E.preventDefault();
        let H = E.target.nextElementSibling;
        ((i = { key: H.dataset.axis, x: E.clientX, v: H.valueAsNumber }),
          E.target.setPointerCapture(E.pointerId),
          o.startEdit());
      }),
      r.addEventListener('pointermove', (E) => {
        if (!i) return;
        let { key: H, x: F, v: w } = i;
        S(H, w + (E.clientX - F) * { p: 0.04, r: 0.5, s: 0.01 }[H[0]] * (E.shiftKey ? 0.1 : 1));
      }));
    let X = () => {
      i && ((i = null), o.endEdit());
    };
    (r.addEventListener('pointerup', X),
      r.addEventListener('pointercancel', X),
      (byId('query').oninput = (E) => {
        ((s = E.target.value.trim().toLowerCase()), B());
      }),
      (byId('query').onkeydown = (E) => {
        E.key === 'Escape' && ((E.target.value = s = ''), E.target.blur(), B());
      }));
    function T() {
      let E = o.vp;
      ((byId('modes').innerHTML = [
        ['select', 'MousePointer2', '选择 Q'],
        ['translate', 'Move3D', '移动 W'],
        ['rotate', 'Rotate3D', '旋转 E'],
        ['scale', 'Scale3D', '缩放 R'],
      ]
        .map(([H, F, w]) => menuItem('mode:' + H, F, '', w, H === E.mode ? 'on' : ''))
        .join('')),
        (byId('space').innerHTML =
          icon(E.space === 'world' ? 'Globe' : 'Box') +
          '<span>' +
          (E.space === 'world' ? '世界' : '局部') +
          '</span>'),
        (byId('steps').innerHTML =
          (E.mode === 'rotate' ? '15°' : E.mode === 'scale' ? '0.1' : E.step + ' m') +
          icon('ChevronDown', 12)));
      for (let H of ['grid', 'snap']) byId(H).classList.toggle('on', E[H]);
    }
    function I() {
      ((byId('views').innerHTML = [...cameraPresets, ...o.data.marks]
        .map((E, H) => {
          let F = thumbnails[H] || E.thumb;
          return (
            '<div class="view-item"><button data-cmd="view:' +
            H +
            '" class="' +
            (H === o.vp.index ? 'active' : '') +
            '">' +
            (F ? '<img draggable="false" alt="" src="' + F + '">' : '') +
            '<small>' +
            (H + 1) +
            '</small><b>' +
            escapeHTML(E.name) +
            '</b></button>' +
            (H >= cameraPresets.length ? menuItem('unmark:' + H, 'X', '', '删除机位', 'remove') : '') +
            '</div>'
          );
        })
        .join('')),
        (byId('location').textContent = [...cameraPresets, ...o.data.marks][o.vp.index]?.name || '自由视角'));
    }
    function G(E, H) {
      switch (E) {
        case 'part':
          ((c = H), P());
          break;
        case 'syncColor':
          ((l = !l), P());
          break;
        case 'dye':
        case 'resetPart':
        case 'resetPaint':
          o.record(() => {
            let F = o.items.get(n()),
              w = E === 'dye' ? { tint: H, mix: x(F).mix || 100 } : null;
            (M(F, w, E === 'resetPaint'), P());
          });
          break;
        case 'link':
          ((a = !a), P());
          break;
        case 'folder':
          (t.has(H) ? t.delete(H) : t.add(H), B());
          break;
        case 'collapse':
          (t.clear(), (s = byId('query').value = ''), B());
          break;
        case 'fold':
          (e.has(H) ? e.delete(H) : e.add(H), byId('sec-' + H).classList.toggle('closed'));
          break;
        case 'toggle':
          o.record(() => {
            ((o.data.env[H] = !o.data.env[H]), o.lighting.apply(o.data.env), f(), o.vp.invalidate());
          });
          break;
        case 'restore':
          o.record(() => {
            for (let [F] of uu[H]) o.data.env[F] = daylight[F];
            (o.lighting.apply(o.data.env), f(), o.vp.invalidate());
          });
          break;
      }
    }
    return { list: B, refresh: q, syncAxes: R, toolbar: T, film: I, panelCommand: G };
  }
  var embedded = snapshot,
    storageKey = 'doudou-valley-editor:1:' + (embedded?.uid || location.pathname),
    canExportHTML = !!offlineSource,
    templateHTML = offlineSource;
  for (let o of document.querySelectorAll('[data-ico]'))
    o.innerHTML = icon(o.dataset.ico, o.parentNode.classList.contains('mount') ? 44 : 16);
  var editor = { data: emptyScene(), active: 'sun', tab: 'environment', items: new Map() },
    viewportCanvas = byId('view'),
    popup = byId('popup'),
    modal = byId('modal'),
    comparison = null,
    previewing = false,
    undoStack = [],
    redoStack = [],
    transaction = null,
    toastTimer,
    saveTimer,
    deadline,
    dirty = false,
    sameValue = (o, e) => JSON.stringify(o) === JSON.stringify(e);
  function notify(o) {
    (clearTimeout(toastTimer),
      (byId('toast').textContent = o),
      byId('toast').classList.add('show'),
      (toastTimer = setTimeout(() => byId('toast').classList.remove('show'), 2100)));
  }
  let syncPlaytest;
  const backups = createBackups(storageKey, notify);
  function saveDraft(force = false) {
    clearTimeout(saveTimer);
    clearTimeout(deadline);
    deadline = null;
    if (comparison) return;
    const scene = captureScene();
    try {
      localStorage.setItem(storageKey, JSON.stringify(scene));
      dirty = false;
      byId('saved').innerHTML = icon('Check', 15) + '已自动保存';
    } catch {
      byId('saved').innerHTML = icon('CloudOff', 15) + '请另存文件';
      dirty = true;
    }
    backups.save(scene, force);
    syncPlaytest?.();
  }
  function scheduleSave() {
    dirty = true;
    clearTimeout(saveTimer);
    if (byId('saved').textContent !== '正在保存')
      byId('saved').innerHTML = icon('CircleDot', 13) + '正在保存';
    saveTimer = setTimeout(saveDraft, 420);
    // Continuous edits or camera movement should not postpone a draft indefinitely.
    deadline ??= setTimeout(saveDraft, 2000);
  }
  function flushDraft() {
    if (!comparison && (dirty || transaction)) saveDraft();
    backups.flush();
  }
  editor.cameraChanged = () => {
    !comparison && editor.ui && scheduleSave();
  };
  function captureScene() {
    return { ...(comparison || editor.data), camera: editor.vp.cameraData() };
  }
  function syncHistory() {
    ((byId('undo').disabled = !undoStack.length), (byId('redo').disabled = !redoStack.length));
  }
  editor.startEdit = () => {
    !transaction &&
      !comparison &&
      (transaction = { data: JSON.stringify(editor.data), active: editor.active, tab: editor.tab });
  };
  editor.endEdit = () => {
    if (!transaction) return;
    let o = transaction;
    ((transaction = null),
      o.data !== JSON.stringify(editor.data) &&
        (undoStack.push(o),
        undoStack.length > 70 && undoStack.shift(),
        (redoStack = []),
        scheduleSave(),
        syncHistory()));
  };
  editor.record = (o) => {
    (editor.endEdit(), editor.startEdit(), o(), editor.endEdit());
  };
  function restoreHistory(o, e) {
    if ((editor.endEdit(), !o.length)) return;
    let t = o.pop();
    (e.push({ data: JSON.stringify(editor.data), active: editor.active, tab: editor.tab }),
      restoreScene(editor, JSON.parse(t.data)),
      selectItem(t.active, t.tab, false),
      editor.ui.film(),
      syncHistory(),
      scheduleSave());
  }
  editor.transformChanged = (o) => {
    (recordTransform(editor, o), editor.ui.syncAxes());
    if (transaction) scheduleSave();
  };
  editor.duplicate = (o, e = false) => {
    if (!o || comparison || previewing) return;
    (editor.endEdit(), editor.startEdit());
    let t = duplicateItem(editor, o, e ? null : editor.vp.offsetFor(o));
    if (!t) {
      (editor.endEdit(), notify('场景最多可添加 12 盏灯'));
      return;
    }
    return (selectItem(t.id), e || editor.endEdit(), notify('已复制 ' + o.name + '　Ctrl+Z 撤销'), t);
  };
  editor.onViewMoved = () => {
    ((byId('location').textContent = '自由视角'),
      byId('views').querySelector('.active')?.classList.remove('active'));
  };
  function selectItem(o, e, t = true) {
    (!editor.items.has(o) && !Bu(o) && (o = 'sun'), (editor.active = o));
    let r = editor.items.get(o);
    (editor.vp.select(r),
      editor.ui.list(t),
      editor.ui.refresh(e || (r ? 'item' : 'environment'), t),
      r && (byId('props').scrollTop = 0));
  }
  var T1;
  editor.choose = (o, e = 'canvas') => {
    let t = performance.now(),
      r = editor.items.get(o),
      s = r && editor.active === o && T1?.source === e && T1.id === o && t - T1.time < 460;
    ((T1 = s ? null : { time: t, id: o, source: e }), selectItem(o), s && editor.vp.focus(r));
  };
  function usePreset(o) {
    let e = presets[o];
    editor.record(() => {
      ((editor.data.env = { ...e.values }),
        editor.lighting.apply(editor.data.env),
        editor.vp.invalidate(),
        editor.ui.refresh('environment'));
    });
  }
  function showCamera(o) {
    let e = [...cameraPresets, ...editor.data.marks][o];
    e &&
      (editor.vp.setCamera(e, o),
      editor.ui.film(),
      byId('views').children[o]?.scrollIntoView({ inline: 'nearest', block: 'nearest' }),
      comparison || scheduleSave());
  }
  function jz(o) {
    if (editor.vp.dragging) return;
    (editor.endEdit(), closePopup());
    let e = !!comparison;
    if (comparison) {
      let r = comparison;
      ((comparison = null),
        restoreScene(editor, r),
        editor.vp.select(editor.items.get(editor.active)),
        scheduleSave());
    }
    if (o === 'compare' && !e) flushDraft();
    ((previewing = o === 'preview' && !previewing && !e),
      o === 'compare' &&
        !e &&
        !previewing &&
        ((comparison = editor.data), restoreScene(editor, emptyScene())));
    let t = previewing || !!comparison;
    (byId('app').classList.toggle('preview', previewing),
      byId('app').classList.toggle('compare', !!comparison),
      byId('compare').classList.toggle('on', !!comparison),
      (byId('leave').hidden = !t),
      (byId('leave').innerHTML = (comparison ? '原始场景 · 返回编辑' : '退出预览') + '<kbd>Esc</kbd>'),
      editor.vp.showClean(t),
      editor.vp.setAnimate(t || P4));
  }
  var P4 = false;
  function downloadURL(o, e) {
    let t = document.createElement('a');
    ((t.href = o), (t.download = e), document.body.append(t), t.click(), t.remove());
  }
  function downloadFile(o, e, t) {
    let r = URL.createObjectURL(new Blob([o], { type: e }));
    (downloadURL(r, t), setTimeout(() => URL.revokeObjectURL(r), 3e4));
  }
  function exportScene(o) {
    (editor.endEdit(), saveDraft());
    let e = captureScene(),
      t = '豆豆谷场景-' + new Date().toISOString().slice(0, 10);
    if (
      (o === 'json' && downloadFile(JSON.stringify(e, null, 2), 'application/json', t + '.json'),
      o === 'png' && downloadURL(editor.vp.capture(), t + '.png'),
      o === 'html' || o === 'game')
    ) {
      if (o === 'game' && !canPlay(e, editor.sources, notify)) return;
      let r = JSON.stringify({ uid: crypto.randomUUID(), data: e, play: o === 'game' }).replaceAll(
          '<',
          '\\u003c',
        ),
        s = templateHTML.replace(/(<script id="snapshot" type="application\/json">)[^<]*/, (a, i) => i + r);
      if (s === templateHTML) {
        notify('请使用离线编辑器导出场景副本');
        return;
      }
      downloadFile(s, 'text/html;charset=utf-8', t + (o === 'game' ? '-试玩' : '-编辑') + '.html');
    }
    notify(o === 'game' ? '已导出试玩版 HTML' : '已导出 ' + o.toUpperCase());
  }
  // Old v1 files may refer to retired bridges or a different cabin palette.
  // Keep unrelated edits and validate all other IDs.
  function pruneLegacy(data, sources) {
    if (data?.format !== sceneFormat) return 0;
    const retired = new Set(['middle-bridge', 'south-bridge']);
    let count = 0;
    if (Array.isArray(data.copies))
      data.copies = data.copies.filter((copy) => {
        if (!retired.has(copy.source)) return true;
        retired.add(copy.id);
        count++;
        return false;
      });
    if (Array.isArray(data.deleted))
      data.deleted = data.deleted.filter((id) => {
        if (!retired.has(id)) return true;
        count++;
        return false;
      });
    for (const id of retired)
      for (const dict of [data.edits, data.paint]) {
        if (dict && Object.hasOwn(dict, id)) {
          delete dict[id];
          count++;
        }
      }
    if (data.paint?.cabin) {
      const current = palette(sources.get('cabin'));
      for (const region of Object.keys(data.paint.cabin)) {
        if (!Object.hasOwn(current, region)) {
          delete data.paint.cabin[region];
          count++;
        }
      }
    }
    return count;
  }
  function replaceScene(scene, reset = false) {
    editor.endEdit();
    backups.save(captureScene(), true);
    editor.record(() => {
      restoreScene(editor, scene);
      selectItem('sun');
      if (reset) showCamera(0);
      else if (scene.camera) editor.vp.setCamera(scene.camera);
      editor.ui.film();
    });
    saveDraft(true);
  }
  function openScene(raw, message) {
    const ignored = pruneLegacy(raw, editor.sources);
    const scene = parseScene(raw, editor.sources);
    replaceScene(scene);
    notify(message + (ignored ? '，跳过 ' + ignored + ' 项已停用的桥梁或木屋分区' : '，可用 Ctrl+Z 撤销'));
  }
  async function importScene(o) {
    const file = o.target.files[0];
    o.target.value = '';
    if (!file) return;
    try {
      if (file.size > 5 * 1024 * 1024) throw Error('文件超过 5 MB，请选择场景 JSON');
      openScene(JSON.parse(await file.text()), '已打开场景');
    } catch (error) {
      notify(error instanceof SyntaxError ? '文件内容不是有效的 JSON' : error.message);
    }
  }
  async function showBackups() {
    const diskNote = backups.disk ? '磁盘副本在项目的 .work/scene-backups/，可用「打开」导入。' : '';
    let entries;
    try {
      entries = await backups.list(captureScene());
    } catch {
      showDialog('自动备份', '<p>无法读取浏览器备份，请检查存储权限。' + diskNote + '</p>', '关闭');
      return;
    }
    if (modal.open || comparison || previewing) return;
    const note = backups.failures.size
      ? [...backups.failures].join('、') + '备份失败，请按 Ctrl+S 导出 JSON。'
      : '修改地图时约每分钟备份一次，保留最近 30 份。';
    if (!entries.length) {
      showDialog('自动备份', '<p>暂无浏览器备份。' + note + diskNote + '</p>', '关闭');
      return;
    }
    showDialog('恢复自动备份',
      '<p>' + note + diskNote + '</p>' +
      '<select id="backup-list" aria-label="备份时间" style="width:100%;padding:6px;background:var(--well)"></select>' +
      '<p id="backup-info"></p><p>恢复前会自动备份当前场景。恢复后可用 Ctrl+Z 撤销。</p>',
      '恢复所选版本', () => {
        try {
          openScene(entries[list.selectedIndex].scene, '已恢复备份');
        } catch {
          notify('备份无效，请选择其他版本');
        }
      });
    const list = byId('backup-list');
    for (const { time, current } of entries) {
      const label = new Date(time).toLocaleString('zh-CN', { hour12: false });
      list.add(new Option(label + (current ? ' · 当前地图' : '')));
    }
    if (entries[0].current && entries.length > 1) list.selectedIndex = 1;
    list.onchange = () => {
      const { scene } = entries[list.selectedIndex];
      byId('backup-info').textContent = '物体副本 ' + scene.copies?.length + '　调色对象 ' +
        Object.keys(scene.paint ?? {}).length + '　灯光 ' + scene.lamps?.length + '　机位 ' + scene.marks?.length;
    };
    list.onchange();
    list.focus();
  }
  function closePopup() {
    ((popup.hidden = true), (popup.innerHTML = ''));
  }
  function openPopup(o, e) {
    if (!popup.hidden && popup.dataset.owner === o.id) {
      closePopup();
      return;
    }
    ((popup.dataset.owner = o.id), (popup.innerHTML = e), (popup.hidden = false));
    let t = o.getBoundingClientRect();
    ((popup.style.left = Math.min(innerWidth - popup.offsetWidth - 8, t.left) + 'px'),
      (popup.style.top = Math.min(innerHeight - popup.offsetHeight - 8, t.bottom + 6) + 'px'));
  }
  function showDialog(o, e, t, r) {
    ((modal.innerHTML =
      '<h2>' +
      o +
      '</h2>' +
      e +
      '<form method="dialog" class="end">' +
      (r ? '<button value="cancel" formnovalidate>取消</button>' : '') +
      '<button value="ok" class="primary">' +
      t +
      '</button></form>'),
      (modal.returnValue = ''),
      (modal.onclose = () => {
        modal.returnValue === 'ok' && r?.();
      }),
      modal.showModal());
  }
  function saveCamera() {
    let o = editor.data.marks.length;
    if (o >= 16) {
      notify('最多保存 16 个自定义机位');
      return;
    }
    (showDialog(
      '保存当前机位',
      '<p>保存相机位置、朝向和视野角度。机位会随场景一起导出。</p><input id="markName" maxlength="18" autofocus value="自定义机位 ' +
        (o + 1) +
        '">',
      '保存',
      () => {
        let e = byId('markName').value.trim() || '机位 ' + (o + 1);
        (editor.record(() => {
          editor.data.marks.push({ ...editor.vp.cameraData(), name: e, thumb: editor.vp.capture(260) });
        }),
          showCamera(cameraPresets.length + o));
      },
    ),
      byId('markName').select(),
      (byId('markName').onkeydown = (e) => {
        e.key === 'Enter' && modal.close('ok');
      }));
  }
  function showHelp() {
    let o = [
      ['环绕 / 平移 / 推拉', '左键拖动 / 中键拖动 / 滚轮'],
      ['飞行漫游与升降', '按住右键 + WASD · QE'],
      ['加速飞行', '按住 Shift'],
      ['选择 / 移动 / 旋转 / 缩放', 'Q / W / E / R'],
      ['聚焦所选物体', '双击或 F'],
      ['撤销 / 重做', 'Ctrl+Z / Ctrl+Y'],
      ['切换机位', '1 – 6'],
      ['原始对比 / 沉浸预览', 'C / G'],
      ['最大化视口 / 退出', 'Tab / Esc'],
      ['保存场景 JSON', 'Ctrl+S'],
    ];
    (o.splice(
      5,
      0,
      ['复制选中物体', '轻按 Alt 或 Ctrl+D'],
      ['直接复制指定物体', 'Alt + 单击物体或大纲条目'],
      ['复制并移动', 'Alt + 拖动物体或手柄'],
      ['删除选中物体', 'Delete'],
    ),
      showDialog(
        '视口与快捷键',
        o.map(([e, t]) => '<div class="line">' + e + '<kbd>' + t + '</kbd></div>').join('') +
          '<p class="note">树木和岩石默认按原始底色联动，忽略随机明暗。关闭「同原色联动」就能单独修改。分区色优先于整体色。<br>编辑保存在当前浏览器，可用「保存场景」导出。点击「试玩」进入单机测试。按住 Ctrl 或 ⌘ 点击试玩，可另开窗口同步光照。树木与山岩同步碰撞，建筑和道路保留游戏锚点。</p>',
        '知道了',
      ));
  }
  var Yz = () => menuItem('add:point', 'Lightbulb', '点光源') + menuItem('add:spot', 'Flashlight', '聚光灯');
  function showLensMenu(o) {
    let e = editor.vp;
    (openPopup(
      o,
      '<label class="param"><span>视野角度</span><input type="range" min="15" max="100" value="' +
        editor.camera.fov +
        '"><b>' +
        editor.camera.fov +
        '°</b></label><label class="param"><span>漫游速度</span><input type="range" min="1" max="50" value="' +
        e.speed +
        '"><b>' +
        e.speed +
        '</b></label>' +
        menuItem('animate', e.animate ? 'Check' : 'Wind', '风吹草动'),
    ),
      popup.querySelectorAll('input').forEach((t, r) => {
        let s = () => {
          (t.style.setProperty('--fill', (100 * (+t.value - t.min)) / (t.max - t.min) + '%'),
            (t.nextElementSibling.textContent = t.value + (r ? '' : '°')));
        };
        (s(),
          (t.oninput = () => {
            (r ? e.setSpeed(+t.value) : e.setFov(+t.value), s(), scheduleSave());
          }));
      }));
  }
  function command(o, e) {
    if (!editor.ui || editor.vp.dragging) return;
    let [t, r] = o.split(':'),
      s = editor.vp,
      a = editor.ui;
    if ((previewing || comparison) && !['compare', 'preview', 'leave', 'shot'].includes(t)) return;
    ['save', 'newlight', 'steps', 'lens'].includes(t) || closePopup();
    let i = editor.items.get(editor.active);
    switch (t) {
      case 'choose':
        editor.choose(r, 'list');
        break;
      case 'environment':
        selectItem('sun');
        break;
      case 'item':
        a.refresh('item');
        break;
      case 'undo':
        restoreHistory(undoStack, redoStack);
        break;
      case 'redo':
        restoreHistory(redoStack, undoStack);
        break;
      case 'preset':
        usePreset(+r);
        break;
      case 'resetEnv':
        (usePreset(0), notify('已恢复默认光照'));
        break;
      case 'mode':
        (s.setMode(r), a.toolbar());
        break;
      case 'focus':
        i ? s.focus(i) : notify('请先选择一个物体');
        break;
      case 'view':
        showCamera(+r);
        break;
      case 'bookmark':
        saveCamera();
        break;
      case 'unmark':
        (editor.record(() => editor.data.marks.splice(+r - cameraPresets.length, 1)),
          s.setCamera(s.cameraData()),
          a.film());
        break;
      case 'full':
        (byId('app').classList.toggle('expanded'),
          (document.querySelector('[data-cmd=full]').innerHTML = icon(
            byId('app').classList.contains('expanded') ? 'Minimize' : 'Maximize',
          )));
        break;
      case 'preview':
      case 'compare':
      case 'leave':
        jz(t);
        break;
      case 'open':
        byId('importFile').click();
        break;
      case 'save':
        openPopup(
          e,
          menuItem('out:json', 'FileJson', '场景数据 JSON<span>Ctrl+S</span>') +
            (canExportHTML
              ? menuItem('out:game', 'Play', '可试玩离线游戏 HTML') +
                menuItem('out:html', 'FileBox', '可编辑离线副本 HTML')
              : '') +
            menuItem('shot', 'Image', '视口截图 PNG') +
            '<hr>' +
            menuItem('backups', 'FolderOpen', '恢复自动备份') +
            menuItem('reset', 'RotateCcw', '重置整个场景'),
        );
        break;
      case 'backups':
        showBackups();
        break;
      case 'shot':
        exportScene('png');
        break;
      case 'out':
        exportScene(r);
        break;
      case 'reset':
        showDialog(
          '重置整个场景',
          '<p>将恢复初始光照、原始物体、位置和颜色，移除副本、添加的灯光和机位。可以撤销此操作。</p>',
          '重置',
          () => replaceScene(emptyScene(), true),
        );
        break;
      case 'newlight':
        openPopup(e, Yz());
        break;
      case 'add':
        editor.record(() => {
          let n = addLamp(editor, r);
          if (!n) {
            notify('场景最多可添加 12 盏灯');
            return;
          }
          (s.setMode('translate'), a.toolbar(), selectItem(n), notify('已添加灯光，拖动三轴手柄移动'));
        });
        break;
      case 'duplicate':
        editor.duplicate(i);
        break;
      case 'delete':
        i &&
          editor.record(() => {
            (deleteItem(editor, i),
              selectItem('sun', 'item', false),
              notify('已删除 ' + i.name + '　Ctrl+Z 撤销'));
          });
        break;
      case 'hide':
        editor.record(() => {
          let n = editor.items.get(r);
          ((n.object.visible = !n.object.visible),
            recordTransform(editor, n),
            a.list(),
            i === n && (s.updateTool(), a.refresh()));
        });
        break;
      case 'resetItem':
        i &&
          editor.record(() => {
            (resetTransform(editor, i), s.updateTool(), a.refresh(), a.list());
          });
        break;
      case 'drop':
        i &&
          editor.record(() => {
            let n = i.object.position,
              p = editor.world.ground(n.x, n.z),
              l = i.lamp ? n.y - 0.35 : new Box3().setFromObject(i.object).min.y;
            (Number.isFinite(l) && (n.y += p - l), editor.transformChanged(i), s.updateTool());
          });
        break;
      case 'space':
        (s.toggleSpace(), a.toolbar());
        break;
      case 'grid':
        (s.toggleGrid(), a.toolbar());
        break;
      case 'snap':
        (s.toggleSnap(), a.toolbar());
        break;
      case 'steps':
        openPopup(
          e,
          [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5]
            .map((n) => menuItem('step:' + n, s.step === n ? 'Check' : 'MoveHorizontal', n + ' m'))
            .join('') + '<p class="note">旋转 15° · 缩放 0.1</p>',
        );
        break;
      case 'step':
        (s.setStep(+r), a.toolbar());
        break;
      case 'lens':
        showLensMenu(e);
        break;
      case 'animate':
        ((P4 = !s.animate), s.setAnimate(P4));
        break;
      case 'help':
        showHelp();
        break;
      default:
        a.panelCommand(t, r);
    }
  }
  var S4 = null;
  function On() {
    S4 = null;
  }
  function handleKey(o) {
    if (
      (o.key !== 'Alt' && On(),
      o.key === 'Alt' &&
        !o.ctrlKey &&
        !o.metaKey &&
        !o.shiftKey &&
        !modal.open &&
        !comparison &&
        !previewing &&
        !editor.vp.dragging &&
        editor.items.has(editor.active) &&
        !o.target.matches('input,textarea,select,[contenteditable]'))
    ) {
      (o.repeat || (S4 = editor.active), o.preventDefault());
      return;
    }
    if (modal.open || o.target.matches('input,textarea,select,[contenteditable]') || o.altKey) return;
    let e = o.key.toLowerCase(),
      t;
    if (e === 'escape') {
      if (!popup.hidden) {
        closePopup();
        return;
      }
      if (comparison || previewing) t = 'leave';
      else if (byId('app').classList.contains('expanded')) t = 'full';
      else {
        if (editor.vp.dragging) return;
        selectItem('sun');
        return;
      }
    } else if (o.ctrlKey || o.metaKey)
      t = { z: o.shiftKey ? 'redo' : 'undo', y: 'redo', s: 'out:json', o: 'open', d: 'duplicate' }[e];
    else if (e === '/' && !comparison && !previewing) {
      (o.preventDefault(), byId('query').focus());
      return;
    } else
      /^[1-6]$/.test(e)
        ? (t = 'view:' + (+e - 1))
        : (t = {
            q: 'mode:select',
            w: 'mode:translate',
            e: 'mode:rotate',
            r: 'mode:scale',
            f: 'focus',
            g: 'preview',
            c: 'compare',
            tab: 'full',
            '?': 'help',
            delete: 'delete',
            s: o.shiftKey ? 'snap' : null,
          }[e]);
    t && (o.preventDefault(), o.repeat || command(t));
  }
  async function initEditor() {
    let o = new Scene(),
      e = new PerspectiveCamera(46, 1, 0.06, 850),
      t = new WebGLRenderer({
        canvas: viewportCanvas,
        antialias: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      }),
      r = assets,
      s = editorWorld({ scene: o, camera: e, renderer: t, assets: r }),
      a = sceneLighting(o, t);
    Object.assign(editor, { world: s, camera: e, renderer: t, scene: o, lighting: a });
    for (let l of s.items)
      ((l.base = readTransform(l.object)), collectColorKeys(l), editor.items.set(l.id, l));
    ((editor.sources = new Map(editor.items)), (editor.vp = createViewport(editor)));
    let i = embedded?.data ?? defaultScene,
      n = false;
    try {
      let l = localStorage.getItem(storageKey);
      l && (i = JSON.parse(l));
    } catch {
      n = true;
    }
    if (i)
      try {
        if ((restoreScene(editor, parseScene(i, editor.sources)), isCamera(i.camera))) {
          let l = [...cameraPresets, ...editor.data.marks].findIndex(
            (A) => sameValue(A.eye, i.camera.eye) && sameValue(A.at, i.camera.at) && A.fov === i.camera.fov,
          );
          editor.vp.setCamera(i.camera, l);
        }
      } catch {
        n = true;
      }
    editor.ui = createPanels(editor);
    let p = location.hash.slice(1);
    (editor.ui.toolbar(),
      editor.ui.film(),
      selectItem(editor.items.has(p) ? p : 'sun'),
      syncHistory(),
      document.addEventListener('click', (l) => {
        let A = l.target.closest('[data-cmd]');
        if (A) {
          if (
            l.altKey &&
            !l.ctrlKey &&
            !l.metaKey &&
            A.matches('.row[data-key]') &&
            editor.items.has(A.dataset.key)
          ) {
            (l.preventDefault(), editor.vp.dragging || editor.duplicate(editor.items.get(A.dataset.key)));
            return;
          }
          command(A.dataset.cmd, A);
        }
      }),
      document.addEventListener('pointerdown', (l) => {
        !popup.contains(l.target) && l.target.closest('button')?.id !== popup.dataset.owner && closePopup();
      }),
      (byId('importFile').onchange = importScene),
      window.addEventListener('keydown', handleKey),
      window.addEventListener('pointerdown', On, true),
      window.addEventListener('wheel', On, true),
      window.addEventListener('blur', On),
      window.addEventListener('keyup', (l) => {
        if (l.key !== 'Alt') return;
        let A = S4;
        (On(), A && editor.active === A && !modal.open && (l.preventDefault(), command('duplicate')));
      }),
      window.addEventListener('pagehide', flushDraft),
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) flushDraft();
      }),
      (syncPlaytest = bindPlaytest(() => captureScene(), notify, editor.sources)),
      backups.start(captureScene()),
      n ? notify('草稿无法读取，请在「保存场景」里恢复自动备份') : saveDraft(),
      editor.vp.render(),
      (byId('loading').hidden = true));
  }
  await initEditor();
}

import * as T from 'three';

// Batch the static architectural details by shape so that the entire colonnade,
// gardens and waterfront only need a few extra draw calls.
function kit(parent: T.Object3D) {
  const shapes = {
    block: new T.BoxGeometry(),
    drum: new T.CylinderGeometry(1, 1, 1, 20),
    globe: new T.IcosahedronGeometry(1, 1),
    stone: new T.DodecahedronGeometry(1),
    pyramid: new T.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4),
    ring: new T.TorusGeometry(1, 0.025, 6, 36),
    spike: new T.ConeGeometry(1, 1, 8),
  };
  type Shape = keyof typeof shapes;
  const groups = new Map<Shape, { matrix: T.Matrix4; color: string }[]>();
  const obj = new T.Object3D();
  function put(
    shape: Shape,
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    l: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    obj.position.set(x, y, z);
    obj.rotation.set(rx, ry, rz, 'YXZ');
    obj.scale.set(w, h, l);
    obj.updateMatrix();
    if (!groups.has(shape)) groups.set(shape, []);
    groups.get(shape)!.push({ matrix: obj.matrix.clone(), color });
  }
  function finish() {
    const mat = new T.MeshStandardMaterial({ roughness: 0.72 });
    const glow = new T.MeshBasicMaterial();
    for (const shape of Object.keys(shapes) as Shape[]) {
      const parts = groups.get(shape) ?? [];
      if (!parts.length) shapes[shape].dispose();
      for (const lit of [true, false]) {
        const items = parts.filter((p) => p.color.startsWith('!') === lit);
        if (!items.length) continue;
        const batch = new T.InstancedMesh(shapes[shape], lit ? glow : mat, items.length);
        items.forEach(({ matrix, color }, i) => {
          batch.setMatrixAt(i, matrix);
          batch.setColorAt(i, new T.Color(color.replace('!', '')));
        });
        batch.castShadow = batch.receiveShadow = !lit;
        parent.add(batch);
      }
    }
  }
  return { put, finish };
}
const ink = '#21212a',
  trim = '#f4e5d1',
  brass = '#d99a3c',
  gold = '!#ffda76',
  cyan = '!#56eaff',
  glass = '#183646';
export function palace(shell: T.Group) {
  const { put, finish } = kit(shell);
  for (const side of [-1, 0, 1]) {
    const x = side * 6.1,
      z = side ? -9.5 : -7.7,
      top = side ? 5.4 : 6.7;
    const width = side ? 5.6 : 8.4,
      height = side ? 5.7 : 8.3;
    put('block', ink, x, top / 2, z, width, top, width);
    for (const y of [0.32, top - 1.1, top - 0.14]) {
      put('block', '#37323a', x, y, z, width + 0.32, 0.35, width + 0.32);
      put('block', gold, x, y + 0.18, z, width + 0.34, 0.056, width + 0.34);
    }
    put('pyramid', '#edac41', x, top + height / 2, z, width * 0.69, height, width * 0.69);
    for (let i = 1; i < 6; i++) {
      const size = width * 0.49 * (1 - i / 6);
      put(
        'block',
        i === 5 ? gold : brass,
        x,
        top + (height * i) / 6,
        z,
        size * 2 + 0.025,
        0.045,
        size * 2 + 0.025,
      );
    }
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        const v = new T.Vector3(a * width * 0.49, -height, b * width * 0.49);
        const len = v.length();
        put(
          'drum',
          gold,
          x + v.x / 2,
          top + height / 2,
          z + v.z / 2,
          0.04,
          len,
          0.04,
          Math.acos(-height / len),
          Math.atan2(v.x, v.z),
        );
      }
    put('globe', '!#fff8c2', x, top + height, z, 0.13, 0.13, 0.13);
    for (let i = -1; i <= 1; i++) {
      for (const y of [1.55, 3.25]) {
        put('block', gold, x + i * 1.44, y, z + width / 2 + 0.025, 0.65, 0.81, 0.06);
        put('block', ink, x + i * 1.44, y, z + width / 2 + 0.07, 0.07, 0.88, 0.05);
        put('block', gold, x + ((side || 1) * width) / 2, y, z + i * 1.46, 0.08, 0.85, 0.66);
      }
    }
  }
  for (const side of [-1, 1]) {
    put('block', ink, side * 3.3, 2.35, -5.1, 3.8, 4.6, 4.3);
    for (const y of [0.38, 4.12, 4.47]) put('block', trim, side * 3.3, y, -5.08, 4.1, 0.2, 4.65);
    for (let i = 0; i < 3; i++) {
      const x = side * (2.44 + i * 1.06);
      put('block', trim, x, 2.17, -2.86, 0.19, 3.6, 0.26);
      for (const y of [1.47, 3.12]) {
        put('block', trim, x - 0.51 * side, y, -2.89, 0.66, 1.22, 0.15);
        put('block', '!#ffb453', x - 0.51 * side, y, -2.79, 0.44, 1, 0.08);
        put('block', ink, x - 0.51 * side, y, -2.73, 0.06, 1, 0.05);
      }
    }
  }
  for (let i = 0; i < 7; i++)
    put('block', trim, 0, 0.1 + i * 0.1, -0.54 - i * 0.31, 4.1 - i * 0.09, 0.2, 0.36);
  put('block', ink, 0, 2.4, -3, 3.6, 4.1, 0.65);
  put('block', gold, 0, 1.9, -2.64, 1.23, 2.6, 0.1);
  put('block', ink, 0, 1.9, -2.53, 0.1, 2.6, 0.1);
  for (const x of [-1.68, -0.94, 0.94, 1.68]) {
    put('drum', trim, x, 2.62, -2.06, 0.18, 3.7, 0.18);
    for (const y of [0.86, 4.32]) put('block', trim, x, y, -2.06, 0.52, 0.26, 0.52);
  }
  put('block', trim, 0, 4.61, -2.53, 4.38, 0.45, 2.03);
  put('pyramid', trim, 0, 5.39, -2.53, 3.2, 1.16, 1.58);
  put('globe', brass, 0, 5.12, -1.69, 0.22, 0.22, 0.12);
  finish();
}

export function gardens(scene: T.Scene, palms: number[][], cottages: { x: number; z: number }[]) {
  const { put, finish } = kit(scene);
  let seed = 72;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = (a: string[]) => a[Math.floor(rand() * a.length)];
  const green = ['#4f7625', '#83a334', '#254f2c', '#39652f', '#6a9126'];
  function bush(x: number, z: number, size: number) {
    for (let j = 0; j < 5; j++) {
      const a = j * 2.4,
        r = size * (0.23 + rand() * 0.34);
      put(
        'stone',
        pick(green),
        x + Math.cos(a) * size * 0.47,
        r * 0.64,
        z + Math.sin(a) * size * 0.47,
        r,
        r * 1.22,
        r,
        0,
        a,
      );
      if (rand() < 0.3)
        put(
          'globe',
          pick(['#ff5935', '#ffd446', '#f84246']),
          x + Math.cos(a) * size * 0.47,
          r * 1.83,
          z + Math.sin(a) * size * 0.47,
          0.12,
          0.12,
          0.12,
        );
    }
  }
  for (let i = 0; i < 245; i++) {
    const a = i * 2.4,
      r = 19.7 + rand() * 2.15;
    if (Math.sin(a) > 0.65 || (Math.cos(a) > 0.69 && Math.sin(a) > 0.3)) continue;
    const x = Math.cos(a) * r * 1.11,
      z = Math.sin(a) * r,
      h = 0.43 + rand() * 1.12;
    put(
      'stone',
      pick(['#65554d', '#8b7162', '#584e4c', '#ac9280']),
      x,
      h * 0.16 - 0.36,
      z,
      h,
      h,
      h * 1.1,
      rand(),
      a,
    );
    if (i % 2 === 0) bush(x * 0.94, z * 0.94, h * 1.14);
  }
  for (const [x, z] of palms) {
    bush(x, z, 1.15);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4,
        length = 1.7 + rand() * 0.66;
      for (let j = 0; j < 4; j++) {
        const t = (j + 0.5) / 4,
          dist = t * length;
        put(
          'stone',
          green[(i + j) % green.length],
          x - 0.13 + Math.sin(a) * dist,
          3.18 + 1.78 * t - 2.38 * t * t,
          z + Math.cos(a) * dist,
          0.28 * Math.sin(t * 3.1) + 0.07,
          0.085,
          0.44,
          Math.atan((4.76 * t - 1.78) / length),
          a,
        );
      }
    }
  }
  for (const { x, z } of cottages) {
    for (const y of [0.32, 2.07, 2.87]) put('block', trim, x, y, z, 3.99, 0.21, 3.71);
    for (const a of [-1, 1]) {
      put('block', ink, x + a * 1.7, 1.25, z + 1.78, 0.28, 2.35, 0.28);
      for (let j = 0; j < 3; j++) {
        put(
          'block',
          j === 1 ? glass : gold,
          x + a * (0.59 + j * 0.4),
          1.22,
          z + 1.74,
          0.32,
          1.29,
          0.08,
        );
        put('block', glass, x + a * 1.82, 1.28, z + (j - 1) * 0.83, 0.09, 1.38, 0.74);
      }
      bush(x + a * 1.9, z + 1.8, 0.81);
    }
    put('block', glass, x, 2.5, z + 1.55, 3.48, 0.63, 0.12);
    put('block', '#61863b', x, 3, z, 3.38, 0.14, 3.14);
  }

  for (let i = 0; i < 19; i++) {
    for (let j = -1; j <= 1; j++)
      put(
        'block',
        pick(['#cfb69a', '#d9c7ac', '#e7d3b7']),
        j * 0.81,
        0.141,
        i * 0.8,
        0.786,
        0.024,
        0.77,
      );
    for (const sign of [-1, 1]) {
      if (i % 5 === 2) {
        const x = sign * 1.75,
          z = i * 0.8;
        put('drum', ink, x, 0.63, z, 0.077, 1.22, 0.077);
        put('drum', brass, x, 0.22, z, 0.2, 0.42, 0.2);
        put('globe', '!#fff6b0', x, 1.36, z, 0.19, 0.26, 0.19);
        put('spike', brass, x, 1.68, z, 0.24, 0.27, 0.24);
      } else if (i % 5 !== 0) bush(sign * (1.78 + rand() * 0.45), i * 0.8, 0.57);
    }
  }
  for (const sign of [-1, 1]) {
    const x = sign * 5.6;
    put('block', ink, x, 0.18, 0.3, 5, 0.32, 4);
    put('block', glass, x, 0.35, 0.3, 4.7, 0.05, 3.7);
    for (let i = -2; i <= 2; i++) {
      put('block', cyan, x + i * 1.1, 0.39, 0.3, 0.029, 0.02, 3.44);
      put('block', cyan, x, 0.39, 0.3 + i * 0.86, 4.41, 0.02, 0.03);
    }
    for (let i = 0; i < 18; i++) bush(sign * (3 + rand() * 5), -2.1 - rand() * 0.6, 0.72);
  }
  for (const [x, z, color] of [
    [-5.4, 5.9, '!#ee88ff'],
    [15, 0.3, cyan],
    [-16, -3, gold],
  ] as const) {
    put('drum', ink, x, 0.36, z, 2, 0.7, 2);
    put('drum', trim, x, 0.78, z, 1.9, 0.15, 1.9);
    put('drum', glass, x, 0.93, z, 1.65, 0.2, 1.65);
    put('ring', color, x, 1.06, z, 1.38, 1.38, 1.38, Math.PI / 2);
    for (let i = 0; i < 6; i++) put('ring', color, x, 2.24, z, 1, 1, 1, 0, (i * Math.PI) / 6);
    for (const y of [-0.65, 0, 0.65]) {
      const r = Math.sqrt(1 - y * y);
      put('ring', color, x, 2.24 + y, z, r, r, r, Math.PI / 2);
    }
    put('globe', color, x, 2.24, z, 0.29, 0.29, 0.29);
  }
  for (const side of [-1, 1]) {
    const x = side * 10,
      z = side === 1 ? 1 : -1.6;
    put('drum', brass, x, 1.92, z, 0.045, 3.84, 0.045);
    put('block', '#15231b', x + 0.92, 3.27, z, 1.8, 0.96, 0.05);
    for (const sign of [-1, 1]) {
      for (let i = 0; i < 12; i++) {
        put(
          'block',
          '#079848',
          x + 0.92 + (i - 5.5) * 0.14,
          3.27 + sign * (0.47 - Math.min(i, 11 - i) * 0.038),
          z,
          0.15,
          0.055 + Math.min(i, 11 - i) * 0.077,
          0.075,
        );
      }
      put('block', gold, x + 0.92, 3.27, z, 2.02, 0.086, 0.096, 0, 0, sign * 0.48);
    }
    bush(x, z, 1.12);
  }
  for (let i = 0; i < 94; i++) {
    const sign = i % 2 ? 1 : -1;
    const x = sign * (3 + rand() * 14);
    const z = 4 + rand() * 13;
    if (Math.hypot(x / 1.11, z) > 19.8 || (Math.abs(x) < 8 && z < 12)) continue;
    bush(x, z, 0.5 + rand() * 0.84);
  }
  for (let i = 0; i < 50; i++) {
    const a = rand() * Math.PI * 2;
    const x = 14 * Math.cos(a),
      z = 12 * Math.sin(a) - 3;
    if (z > 0 && Math.abs(x) < 10) continue;
    bush(x, z, 0.75 + rand() * 0.8);
  }
  // Terraced rock and white water below the western landing pad.
  for(let i=0;i<17;i++){
    const a=i*.22;
    put('stone','#685348',-22.7+.65*Math.sin(a),.91,-4+a,1,1.8+rand()*.51,1);
    put('drum',i%2?'!#bcebf1':'!#ecfbff',-24.15+.35*Math.sin(a),.92,-4+a,.17,3.05,.17,0,0,.29);
    put('globe','!#dbf7f8',-24.64+rand()*.35,-.44,-4+a,.65,.23,.37);
  }
  // The landing pad and parked helicopter sit beyond the walkable beach.
  const hx = -21,
    hz = -7;
  put('drum', ink, hx, 0.8, hz, 3, 1.6, 3);
  put('ring', gold, hx, 1.63, hz, 2.58, 2.58, 2.58, Math.PI / 2);
  put('globe', ink, hx, 2.64, hz, 1.4, 0.71, 0.76);
  put('globe', glass, hx + 0.69, 2.72, hz, 0.85, 0.57, 0.7);
  put('block', ink, hx - 1.87, 2.84, hz, 2.4, 0.22, 0.29, 0, 0, -0.17);
  put('block', brass, hx - 2.91, 3.26, hz, 0.29, 0.91, 0.19);
  put('drum', ink, hx, 3.4, hz, 0.1, 0.74, 0.1);
  for (const a of [0.34, 1.91]) put('block', ink, hx, 3.78, hz, 5.2, 0.065, 0.14, 0, a);
  for (const s of [-1, 1]) {
    put('block', brass, hx, 1.79, hz + s * 0.55, 2.13, 0.09, 0.1);
    put('block', ink, hx, 2.02, hz + s * 0.55, 0.12, 0.56, 0.1);
  }
  // Beachfront launch with a dark glazed cabin.
  put('globe', trim, -6, -0.11, 23, 1, 0.67, 2.75, 0, -0.44);
  put('globe', ink, -6, 0.29, 23, 0.91, 0.35, 2.38, 0, -0.44);
  put('block', glass, -6, 0.72, 23, 1.27, 0.66, 1.95, 0, -0.44);
  put('block', trim, -6, 1.1, 23, 1.25, 0.13, 1.64, 0, -0.44);
  finish();
}

// Keep the crane and pier furniture in the switchable harbor group.
export function waterfront(harbor: T.Group) {
  const crane = new T.Group();
  crane.position.set(5.5, 0, 4);
  crane.scale.y = .71;
  harbor.add(crane);
  const { put, finish } = kit(crane);
  const dock = kit(harbor);
  put('block', ink, 5, 1.12, 9, 1.21, 1.88, 1.21);
  put('block', brass, 5, 2.02, 9, 1.34, .15, 1.34);
  const paint = '#f6aa2a';
  put('block', ink, 5, 0.17, 9, 5.4, 0.32, 4.2);
  put('block', cyan, 5, 0.28, 9, 5.45, 0.046, 4.25);
  for (const side of [-1, 1]) {
    for (const depth of [-1, 1])
      put('block', paint, 5 + side * 0.35, 4, 9 + depth * 0.35, 0.09, 4, 0.09);
    for (let j = 0; j < 6; j++) {
      put(
        'block',
        paint,
        5,
        2.48 + j * 0.63,
        9 + side * 0.35,
        0.076,
        0.91,
        0.075,
        0,
        0,
        j % 2 ? 0.83 : -0.83,
      );
      put(
        'block',
        paint,
        5 + side * 0.35,
        2.48 + j * 0.63,
        9,
        0.076,
        0.91,
        0.075,
        j % 2 ? 0.83 : -0.83,
      );
    }
    put('block', paint, 6, 6.12, 9 + side * 0.28, 7.4, 0.12, 0.11);
    for (let j = 0; j < 15; j++)
      put(
        'block',
        paint,
        2.52 + j * 0.5,
        6.36,
        9 + side * 0.28,
        0.079,
        0.74,
        0.073,
        0,
        0,
        j % 2 ? 0.79 : -0.79,
      );
    put('block', ink, 9.25, 5.07, 9 + side * 0.11, 0.038, 2.1, 0.038);
    put('block', trim, 5 + side * 1.69, 0.68, 9.82, 0.73, 0.69, 1.42);
    put('block', glass, 5 + side * 1.69, 1.17, 9.82, 0.69, 0.35, 0.86);
    for (let j = 0; j < 4; j++)
      dock.put('drum', ink, 16 + side * 1.46, 0.16, 10 + j * 2.2, 0.125, 1.13, 0.125);
  }
  put('block', paint, 6, 6.65, 9, 7.4, 0.12, 0.11);
  put('block', paint, 5, 6.91, 9, 0.14, 1.62, 0.14);
  put('block', ink, 7.29, 7.17, 9, 4.76, 0.044, 0.05, 0, 0, -0.23);
  put('block', ink, 3.68, 7.17, 9, 2.86, 0.044, 0.05, 0, 0, 0.39);
  put('block', glass, 5.73, 5.77, 9.2, 0.91, 0.92, 0.89);
  put('block', paint, 9.25, 3.91, 9, 0.31, 0.34, 0.31);
  for (let j = 0; j < 15; j++) dock.put('block', '#b7895c', 16, 0.27, 9.28 + j * 0.52, 3, 0.066, 0.47);
  for (let i = 0; i < 3; i++) dock.put('block', gold, -5 + i * 0.71 - 0.7, 1.44, 9.78, 0.48, 0.51, 0.28);
  dock.finish();
  finish();
}

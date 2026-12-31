import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { palace, gardens, waterfront } from '../world/estate';
import { lagoon } from '../world/lagoon';
import { route, type Point } from '../world/navigation';
import { ChunkManager } from '../world/chunkManager';
import { ResourceRegistry } from '../world/resourceLifecycle';
import { StatusPanel, type ChunkResourceStats } from './world/StatusPanel';
import islandMap from '../world/island-map.json';
import crewSheet from '../../../../../agentislandsprite/ChibiClan/E0801701-2D7C-483E-B57F-91F0B99C08AA.PNG?url';
import summonSound from '../world/summon.wav?url';
import {
  agentLocations as defaultAgentLocations,
  defaultWorldPreferences,
  qualityPresets,
  type WorldAgent,
  type WorldAgentId,
  type WorldPreferences,
  type CameraPreference,
} from '../../shared/world';

const headquarters = islandMap.headquarters;
const headquartersOffsetZ = headquarters.z + 6;
const agentLocations = defaultAgentLocations.map((location) => {
  const workstation = islandMap.workstations[location.id];
  return {
    ...location,
    officePosition: { x: headquarters.x + workstation.x, z: headquarters.z + workstation.z },
  };
});
const radius = 22;
const land = (x: number, z: number) => Math.hypot(x / 1.12, z);
const baseObstacles = [
  { ...headquarters, r: 4.2 },
  { x: -5.4, z: 5.9, r: 1.6 },
  { x: 15, z: .3, r: 1.6 },
  { x: -16, z: -3, r: 1.6 },
  ...[-1, 1].flatMap(side => [
    { x: headquarters.x + side * 6, z: headquarters.z - 3.5, r: 3.1 },
    { x: headquarters.x + side * 3.9, z: headquarters.z + 1, r: 2.1 },
  ]),
  { x: -8, z: -15, r: 4 },
  { x: 6, z: -16, r: 4 },
];
const walkable = (x: number, z: number, obstacles: typeof baseObstacles) =>
  land(x, z) < radius - 1.5 && obstacles.every((o) => Math.hypot(x - o.x, z - o.z) > o.r + 0.5);

export function World({
  agentStatus,
  visualStatuses,
  taskActive = false,
  workingAgents = [],
  agents = [],
  preferences = defaultWorldPreferences,
  preferencesReady = true,
  onCamera,
  onAgentSelect,
}: {
  agentStatus?: string;
  visualStatuses?: Record<string, string>;
  taskActive?: boolean;
  workingAgents?: WorldAgentId[];
  agents?: WorldAgent[];
  preferences?: WorldPreferences;
  preferencesReady?: boolean;
  onCamera?: (camera: CameraPreference) => void;
  onAgentSelect?: (id: WorldAgentId) => void;
}) {
  const options = useRef(preferences);
  options.current = preferences;
  const readyOptions = useRef(preferencesReady);
  readyOptions.current = preferencesReady;
  const roster = useRef(agents);
  roster.current = agents;
  const tasksByAgent = useRef(workingAgents);
  tasksByAgent.current = workingAgents;
  const saveCamera = useRef(onCamera);
  saveCamera.current = onCamera;
  const focusBuilding = useRef<() => void>(() => {});
  const followTarget = useRef('');
  const [cameraMode, setCameraMode] = useState('');
  const [inside, setInside] = useState(false);
  const agentState = useRef(agentStatus);
  const indicators = useRef(visualStatuses);
  indicators.current = visualStatuses;
  const summon = useRef<() => void>(() => {});
  const [summoning, setSummoning] = useState(false);
  const assigned = useRef(taskActive);
  assigned.current = taskActive;
  const selectAgent = useRef(onAgentSelect);
  agentState.current = agentStatus;
  selectAgent.current = onAgentSelect;
  const mount = useRef<HTMLDivElement>(null);
  const reset = useRef<() => void>(() => {});
  const [stats, setStats] = useState('Measuring…');
  const [showHud, setShowHud] = useState(false);
  const showHudRef = useRef(showHud);
  showHudRef.current = showHud;
  const [chunkStats, setChunkStats] = useState<ChunkResourceStats>({
    loadedChunks: 0,
    inFlightChunks: 0,
    activeResources: 0,
    events: 0,
  });
  const [error, setError] = useState('');
  useEffect(() => {
    const host = mount.current!;
    // Remove stale canvases (React StrictMode / re-render safety)
    host.querySelectorAll('canvas').forEach(c => c.remove());
    const obstacles = [...baseObstacles];
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      try {
        renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
      } catch {
        setError('WebGL is unavailable. Enable hardware acceleration and reopen World.');
        return;
      }
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    host.appendChild(renderer.domElement);
    const onContextLost = () => setError('World graphics context lost. Reopen World to recover.');
    const onContextRestored = () => setError('');
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);
    const scene = new THREE.Scene();
    const resources = new ResourceRegistry();
    const chunkSize = 16;
    const chunkCoord = (x: number, z: number) => ({
      cx: Math.floor(x / chunkSize),
      cz: Math.floor(z / chunkSize),
    });
    const chunks = new ChunkManager(
      async ({ cx, cz }, signal) => {
        if (signal.aborted) return { dispose: () => {} };
        const entry = resources.acquire(
          `chunk:${cx},${cz}`,
          'geometry',
          { dispose: () => {} },
          { shared: false },
        );
        return {
          dispose: () => {
            resources.release(entry.id);
          },
        };
      },
      { maxConcurrent: 2 },
    );
    let lastChunk = chunkCoord(0, 10);
    chunks.updateCenter(lastChunk.cx, lastChunk.cz);
    scene.background = new THREE.Color('#75cad7');
    scene.fog = new THREE.Fog('#75cad7', 75, 145);
    const camera = new THREE.OrthographicCamera(-30, 30, 30, -30, 0.1, 200);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI / 2.7;
    controls.minPolarAngle = 0.35;
    controls.minZoom = 0.65;
    controls.maxZoom = 3.2;
    controls.enablePan = true;
    let interiorShown = false;
    reset.current = () => {
      camera.position.set(26, 34, 59);
      camera.zoom = 1;
      camera.updateProjectionMatrix();
      controls.target.set(0, 3.9, 0);
      controls.update();
    };
    reset.current();
    const hemisphere = new THREE.HemisphereLight('#fff4ce', '#a48078', 2.4);
    scene.add(hemisphere);
    const sun = new THREE.DirectionalLight('#fff0c8', 3);
    sun.position.set(-36, 32, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -28, right: 28, top: 28, bottom: -28, far: 100 });
    sun.shadow.bias = -0.0005;
    scene.add(sun);

    const material = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
    const sand = material('#efd09a'),
      grass = material('#658334'),
      rock = material('#495837');
    const gold = material('#e8b658'),
      black = material('#202b35'),
      wood = material('#94603e');
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), lagoon());
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = -0.55;
    scene.add(sea);
    function mesh(
      geometry: THREE.BufferGeometry,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      sx = 1,
      sy = 1,
      sz = 1,
    ) {
      const object = new THREE.Mesh(geometry, mat);
      object.position.set(x, y, z);
      object.scale.set(sx, sy, sz);
      object.castShadow = true;
      object.receiveShadow = true;
      scene.add(object);
      return object;
    }
    const disk = new THREE.CylinderGeometry(1, 1, 1, 96);
    resources.acquire('shared:geometry:disk', 'geometry', disk, { shared: true, pinned: true });
    mesh(disk, sand, 0, -0.35, 0, 25, 0.65, 22.5);
    // Mottled turf and a ragged sand margin anchored to the terrain.
    grass.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 p = (vec4(-vViewPosition,0.) * viewMatrix).xz + cameraPosition.xz;
        float grain=fract(sin(dot(floor(p*15.),vec2(17.27,75.63)))*4281.52);
        float patchiness=sin(p.x*1.7+sin(p.y))*sin(p.y*1.35)+.46*sin(p.x*4.+p.y*3.);
        float edge=length(p/vec2(1.10,1.))+.37*patchiness+.23*grain;
        diffuseColor.rgb *= .79+.23*grain+.13*patchiness;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.64,.35),smoothstep(18.3,19.82,edge));
      `);
    };
    mesh(disk, grass, 0, -0.08, 0, 21.8, 0.25, 19.8);
    const box = new THREE.BoxGeometry(1, 1, 1);
    const cone = new THREE.ConeGeometry(1, 1, 5);
    resources.acquire('shared:geometry:box', 'geometry', box, { shared: true, pinned: true });
    resources.acquire('shared:geometry:cone', 'geometry', cone, { shared: true, pinned: true });
    const path = material('#d9ba88');
    const paths = islandMap.paths.map(({ x, z, width, length }) =>
      mesh(box, path, x, 0.09, z, width, 0.08, length),
    );
    const plotMaterial = material('#8e7956');
    const plots = islandMap.plots.map(({ id, x, z, width, length }) => ({
      id,
      body: mesh(box, plotMaterial, x, 0.08, z, width, 0.08, length),
    }));
    const claimedPlots = new Map<string, { plotId: string; started: number; phase: string }>();
    const constructionSites: { agentId: string; plotId: string; started: number; group: THREE.Group; phase: string }[] = [];
    // The first roster arrives asynchronously. Existing residents are not new builds.
    let knownAgentIds: Set<string> | undefined;
    mesh(cone, rock, -8, 1.7, -15, 4.5, 4.2, 4.5);
    mesh(cone, rock, 6, 2, -16, 4.7, 4.8, 4);
    const shell = new THREE.Group(),
      interior = new THREE.Group();
    scene.add(shell, interior);
    interior.visible = false;
    function shellMesh(
      geometry: THREE.BufferGeometry,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      sx = 1,
      sy = 1,
      sz = 1,
    ) {
      const object = mesh(geometry, mat, x + headquarters.x, y, z + headquartersOffsetZ, sx, sy, sz);
      shell.add(object);
      return object;
    }
    function roomMesh(
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      sx: number,
      sy: number,
      sz: number,
    ) {
      const object = mesh(box, mat, x + headquarters.x, y, z + headquartersOffsetZ, sx, sy, sz);
      interior.add(object);
      return object;
    }
    shellMesh(box, black, 0, 1.6, -6, 7, 3.2, 6);
    shellMesh(new THREE.ConeGeometry(1, 1, 4), black, 0, 4.6, -6, 5, 3, 5).rotation.y = Math.PI / 4;
    shellMesh(box, gold, 0, 3.25, -6, 7.15, 0.16, 6.15);
    for (const [x, height, width] of [[0, 4.2, 2.7], [-4.2, 2.7, 1.85], [4.2, 2.7, 1.85]]) {
      shellMesh(cone, gold, x, 5.0 + height * 0.48, -6, width, height, width).rotation.y = Math.PI / 4;
    }
    for (const x of [-2.6, -1.3, 1.3, 2.6]) shellMesh(box, gold, x, 1.5, -2.9, 0.22, 2.8, 0.23);
    shellMesh(box, wood, 0, 0.2, -2.4, 2, 0.4, 1.3);
    palace(shell);
    const windows = material('#365d72');
    windows.emissive.set('#ffba64');
    const skyDay = new THREE.Color('#75cad7');
    const skyNight = new THREE.Color('#101937');
    const moon = new THREE.DirectionalLight('#aebeff', 0);
    moon.position.set(25, 35, -20);
    const sunDisk = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 16),
      new THREE.MeshBasicMaterial({ color: '#fffbdf', depthTest: false, depthWrite: false, toneMapped: false }),
    );
    const moonDisk = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 16),
      new THREE.MeshBasicMaterial({ color: '#e2edff', depthTest: false, depthWrite: false, toneMapped: false }),
    );
    // Keep the celestial bodies in the sky framing as the diorama camera moves.
    sunDisk.material.fog = moonDisk.material.fog = false;
    sunDisk.renderOrder = moonDisk.renderOrder = 100;
    scene.add(moon, sunDisk, moonDisk);
    const skyPosition = new THREE.Vector3();
    const glass = material('#365d72'),
      floor = material('#d6c6a5'),
      partition = material('#465466'),
      desk = material('#704e39');
    for (const x of [-2.6, -1.3, 1.3, 2.6]) shellMesh(box, windows, x, 1.8, -2.94, 0.85, 1.35, 0.08);
    roomMesh(floor, 0, 0.16, -6, 7, 0.2, 6);
    roomMesh(black, 0, 0.8, -8.9, 7, 1.25, 0.18);
    roomMesh(black, -3.4, 0.8, -6, 0.18, 1.25, 6);
    roomMesh(black, 3.4, 0.8, -6, 0.18, 1.25, 6);
    roomMesh(partition, 0, 0.65, -7.7, 0.12, 0.9, 2.4);
    const workstations = agentLocations.map((location) => {
      const office = location.officePosition;
      const x = office.x - headquarters.x;
      const z = office.z - headquartersOffsetZ;
      const table = roomMesh(desk, x, 0.83, z - 1.2, 1.85, 0.22, 0.95);
      roomMesh(black, x, 0.39, z - 1.2, 1.9, 0.65, 0.7);
      roomMesh(glass, x, 1.22, z - 1.43, 0.84, 0.58, 0.12);
      roomMesh(gold, x, 0.18, z + 0.25, 1.6, 0.05, 1.3);
      return { location, table };
    });
    // Shared meeting area and operations display, with unoccupied office space.

    roomMesh(glass, 0, 1.3, -8.75, 2, 0.65, 0.12);
    const cottage = material('#2c3036'),
      roof = material('#25272a');
    const cottages = islandMap.cottages.map(({ id, x, z }) => {
      const body = mesh(box, cottage, x, 1, z, 3.6, 2, 3.4);
      mesh(new THREE.ConeGeometry(1, 1, 4), roof, x, 2.45, z, 2.68, .76, 2.68).rotation.y =
        Math.PI / 4;
      mesh(box, wood, x, 0.65, z + 1.75, 0.7, 1.3, 0.1);
      obstacles.push({ x, z, r: 2.5 });
      return { id, body };
    });
    function loadHarbor() {
      const district = new THREE.Group();
      scene.add(district);
      function harborMesh(
        geometry: THREE.BufferGeometry,
        mat: THREE.Material,
        x: number,
        y: number,
        z: number,
        sx = 1,
        sy = 1,
        sz = 1,
      ) {
        const item = mesh(geometry, mat, x, y, z, sx, sy, sz);
        district.add(item);
        return item;
      }
      harborMesh(box, wood, 16, 0.02, 13, 3, 0.45, 8);
      const boatPaint = material('#252732'),
        canopy = material('#383843'),
        boatWhite = material('#f6e7c8');
      for (const [x, z] of [
        [20, 16],
        [20, 11],
      ]) {
        harborMesh(new THREE.CylinderGeometry(0.75, 1, 1, 8), boatPaint, x, 0.0, z, 1.3, 0.45, 2.5);
        harborMesh(box, boatWhite, x, 0.35, z, 1.35, 0.45, 1.6);
        harborMesh(box, wood, x, 0.7, z, 0.16, 1.2, 0.16);
      }
      for (const [x, z] of [
        [-5, 9],
        [5, 9],
      ]) {
        harborMesh(box, wood, x, 0.62, z, 2.7, 1.1, 1.6);
        harborMesh(box, canopy, x, 2.0, z, 3.05, 0.22, 1.95);
        for (const dx of [-1.15, 1.15]) harborMesh(box, wood, x + dx, 1.5, z, 0.13, 1.3, 0.13);
        for (const dx of [-0.65, 0, 0.65])
          harborMesh(box, gold, x + dx, 1.32, z + 0.1, 0.42, 0.25, 0.32);
      }
      // Static repeated stalls, posts and boat parts use one instanced draw per material.
      const groups = new Map<THREE.Material, THREE.Mesh[]>();
      for (const object of district.children)
        if (object instanceof THREE.Mesh && object.geometry === box) {
          const mat = object.material as THREE.Material;
          const group = groups.get(mat) ?? [];
          group.push(object);
          groups.set(mat, group);
        }
      for (const [mat, items] of groups) {
        if (items.length < 2) continue;
        const batch = new THREE.InstancedMesh(box, mat, items.length);
        batch.castShadow = true;
        batch.receiveShadow = true;
        items.forEach((item, index) => {
          item.updateMatrix();
          batch.setMatrixAt(index, item.matrix);
          district.remove(item);
        });
        batch.computeBoundingSphere();
        district.add(batch);
      }
      waterfront(district);
      return district;
    }
    let harbor: THREE.Group | null = options.current.harbor ? loadHarbor() : null;
    function unloadHarbor(district: THREE.Group) {
      scene.remove(district);
      const materials = new Set<THREE.Material>();
      district.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          if (object instanceof THREE.InstancedMesh) object.dispose();
          if (object.geometry !== box) object.geometry.dispose();
          const mat = object.material as THREE.Material;
          if (mat !== wood && mat !== gold) materials.add(mat);
        }
      });
      for (const mat of materials) mat.dispose();
      district.clear();
    }
    const harborObstacles = [
      { x: -5, z: 9, r: 1.5 },
      { x: 5, z: 9, r: 1.5 },
      { x: 10.5, z: 13, r: 2.1 },
    ];
    const canWalk = (x: number, z: number) =>
      walkable(x, z, options.current.harbor ? [...obstacles, ...harborObstacles] : obstacles);
    const waveMat = new THREE.MeshBasicMaterial({
      color: '#c0f0eb',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const waves = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.2, 0.09), waveMat, 36);
    scene.add(waves);
    const waveDummy = new THREE.Object3D();
    for (let i = 0; i < 36; i++) {
      const angle = (i * Math.PI * 2) / 36;
      waveDummy.position.set(Math.cos(angle) * 29, -0.44, Math.sin(angle) * 26);
      waveDummy.rotation.set(-Math.PI / 2, 0, angle);
      waveDummy.updateMatrix();
      waves.setMatrixAt(i, waveDummy.matrix);
    }
    const trunk = new THREE.CylinderGeometry(0.12, 0.23, 3.2, 7);
    const frond = new THREE.ConeGeometry(0.5, 2.6, 5);
    const leaf = material('#237b52');
    const palms = [
      [-17, 2],
      [-14, 11],
      [-7, 15],
      [8, 15],
      [16, 6],
      [17, -2],
      [-18, -8],
      [15, -12],
      [-7, -10],
      [7, -1],
      [-9, 5],
      [11, 6],
    ];
    const trunks = new THREE.InstancedMesh(trunk, wood, palms.length);
    const leaves = new THREE.InstancedMesh(frond, leaf, palms.length * 6);
    const dummy = new THREE.Object3D();
    palms.forEach(([x, z], i) => {
      dummy.position.set(x, 1.6, z);
      dummy.rotation.set(0, 0, 0.08);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      obstacles.push({ x, z, r: 0.45 });
      for (let j = 0; j < 6; j++) {
        const a = (j * Math.PI) / 3;
        dummy.position.set(x + Math.sin(a) * 0.8, 3.2, z + Math.cos(a) * 0.8);
        dummy.rotation.set(Math.PI / 2, a, 0, 'YXZ');
        dummy.updateMatrix();
        leaves.setMatrixAt(i * 6 + j, dummy.matrix);
      }
    });
    trunks.castShadow = leaves.castShadow = true;
    scene.add(trunks, leaves);
    gardens(scene, palms, islandMap.cottages);
    const player = new THREE.Object3D();
    player.position.set(0, 1.15, 10);
    const agent = new THREE.Object3D();
    agent.position.set(agentLocations[0].spawn.x, 1.4, agentLocations[0].spawn.z);
    const indicatorGeometry = new THREE.SphereGeometry(0.095, 8, 6);
    resources.acquire('shared:geometry:indicator', 'geometry', indicatorGeometry, { shared: true, pinned: true });
    // One shared texture source. Each sprite has its own frame and row.
    const sheet = new THREE.TextureLoader().load(crewSheet, () => {
      for (const avatar of [assistantAvatar, ...extras.map(item => item.avatar)]) {
        avatar.atlas.needsUpdate = true;
      }
    });
    resources.acquire('shared:texture:crew-sheet', 'texture', sheet, { shared: true, pinned: true });
    sheet.colorSpace = THREE.SRGBColorSpace;
    sheet.generateMipmaps = false;
    sheet.minFilter = THREE.LinearFilter;
    const columns = [349, 570, 790, 1010];
    const rows = [74, 196, 319, 441, 563, 686];
    function makeAvatar(row: number) {
      const group = new THREE.Group();
      const indicator = new THREE.MeshBasicMaterial({ color: agentLocations[row].color });
      const atlas = sheet.clone();
      atlas.repeat.set(104 / 1344, 116 / 756);
      atlas.offset.set((columns[0] - 52) / 1344, 1 - (rows[row] + 58) / 756);
      const spriteMaterial = new THREE.SpriteMaterial({ map: atlas, transparent: true, depthWrite: false, toneMapped: false });
      resources.acquire(`avatar:${row}:atlas`, 'atlas', atlas, { shared: false });
      resources.acquire(`avatar:${row}:material`, 'material', spriteMaterial, { shared: false });
      const sprite = new THREE.Sprite(spriteMaterial);
      sprite.position.y = 1.42;
      sprite.scale.set(2.51, 2.8, 1);
      const light = new THREE.Mesh(indicatorGeometry, indicator);
      light.position.set(0.48, 2.55, 0.03);
      group.add(sprite, light);
      scene.add(group);
      return { group, sprite, indicator, atlas, row };
    }
    const assistantAvatar = makeAvatar(0);
    const marker = mesh(new THREE.CircleGeometry(0.8, 24), material('#8cc7ff'), 4, 0.15, 3);
    marker.rotation.x = -Math.PI / 2;
    marker.castShadow = false;
    const extras = agentLocations
      .filter((location) => location.id !== 'local-assistant')
      .map((location, index) => {
        const sprite = new THREE.Object3D();
        sprite.position.set(location.spawn.x, 1.4, location.spawn.z);
        return {
          location,
          sprite,
          avatar: makeAvatar(index + 1),
          ground: { ...location.spawn },
          waypoints: [] as Point[],
          active: false,
          idleSince: 0,
          identity: undefined as string | undefined,
          constructionPlotId: undefined as string | undefined,
        };
      });
    const statusColor: Record<string, string> = {
      IDLE: '#62e6a6', ASSIGNED: '#c197ff', WORKING: '#4ad3ff',
      WAITING_FOR_APPROVAL: '#ffcd60', REVIEW_REQUIRED: '#ffcd60',
      FAILED: '#ff6269', COMPLETED: '#62e6a6', SPEAKING: '#f5f7ff',
    };
    function updateAvatar(
      avatar: ReturnType<typeof makeAvatar>, position: THREE.Vector3,
      status: string | undefined, walking: boolean, time: number,
    ) {
      avatar.group.position.set(position.x, 0.09, position.z);
      avatar.group.children[1].scale.setScalar(status === 'SPEAKING' ? 2.4 : 1);
      avatar.indicator.color.set(statusColor[status ?? ''] ?? agentLocations[avatar.row].color);
      const frame = options.current.reducedMotion ? 0 : Math.floor(time / (walking ? 160 : 900)) % columns.length;
      avatar.atlas.offset.x = (columns[frame] - 52) / 1344;
      avatar.sprite.position.y = 1.42 + (walking ? Math.abs(Math.sin(time * 0.012)) * 0.08 : 0);
    }
    const shadow = mesh(new THREE.CircleGeometry(0.55, 16), material('#42794f'), 0, 0.14, 10);
    shadow.rotation.x = -Math.PI / 2;
    shadow.castShadow = false;
    shadow.visible = false;
    const keys = new Set<string>();
    let destinations: Point[] = [];
    let summonUntil = 0;
    const muster = (id: keyof typeof islandMap.gatheringOffsets) => {
      const offset = islandMap.gatheringOffsets[id];
      return { x: headquarters.x + offset.x, z: headquarters.z + offset.z };
    };
    const chime = new Audio(summonSound);
    chime.volume = 0.4;
    summon.current = () => {
      chime.currentTime = 0;
      void chime.play().catch(() => {});
      summonUntil = performance.now() + 12000;
      agentRoute = route(agentGround, muster('local-assistant'), canWalk);
      extras.forEach((item) => {
        item.waypoints = route(item.ground, muster(item.location.id), canWalk);
      });
      setSummoning(true);
    };
    const summonHotkey = (event: KeyboardEvent) => {
      if (!event.repeat && event.altKey && event.code === 'KeyJ') {
        event.preventDefault();
        summon.current();
      }
    };
    window.addEventListener('keydown', summonHotkey);
    let agentRoute: Point[] = [],
      previousAssignment = false,
      idleSince = 0,
      idleIndex = 0;
    const agentGround = { x: agent.position.x, z: agent.position.z };
    const idleDestinations = [
      { x: 4, z: 3 },
      { x: -5, z: 3 },
      { x: -11, z: -3.5 },
      { x: -13, z: 8 },
      { x: 4, z: 12 },
    ];
    const keydown = (event: KeyboardEvent) => {
      if (
        ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(
          event.key.toLowerCase(),
        )
      ) {
        event.preventDefault();
        keys.add(event.key.toLowerCase());
        destinations = [];
      }
    };
    const keyup = (event: KeyboardEvent) => keys.delete(event.key.toLowerCase());
    const clear = () => keys.clear();
    host.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    host.addEventListener('blur', clear);
    window.addEventListener('blur', clear);
    const ray = new THREE.Raycaster();
    let press = { x: 0, y: 0 };
    const down = (e: PointerEvent) => {
      host.focus();
      press = { x: e.clientX, y: e.clientY };
    };
    const up = (e: PointerEvent) => {
      if (e.button !== 0 || Math.hypot(e.clientX - press.x, e.clientY - press.y) > 5) return;
      const rect = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(
        new THREE.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          (-(e.clientY - rect.top) / rect.height) * 2 + 1,
        ),
        camera,
      );
      if (ray.intersectObject(assistantAvatar.group, true).length) {
        selectAgent.current?.('local-assistant');
        return;
      }
      const other = extras.find(
        (item) => ray.intersectObject(item.avatar.group, true).length,
      );
      if (other && !other.identity && other.location.id !== 'goose') {
        selectAgent.current?.(other.location.id);
        return;
      }
      if (other?.identity) {
        selectAgent.current?.(other.identity);
        return;
      }
      if (interiorShown) {
        const deskHit = workstations.find((item) => ray.intersectObject(item.table).length);
        if (deskHit) {
          const occupant = roster.current.find((a) => a.locationId === deskHit.location.id);
          if (!occupant) selectAgent.current?.(deskHit.location.id);
          if (occupant) {
            selectAgent.current?.(occupant.id);
            return;
          }
        }
      }

    };
    const cameraSnapshot = (): CameraPreference => ({
      x: camera.position.x,
      y: camera.position.y,
      z: camera.position.z,
      targetX: controls.target.x,
      targetY: controls.target.y,
      targetZ: controls.target.z,
      zoom: camera.zoom,
    });
    const persistCamera = () => {
      if (readyOptions.current && !followTarget.current) saveCamera.current?.(cameraSnapshot());
    };
    const setInterior = (value: boolean) => {
      if (interiorShown !== value) {
        interiorShown = value;
        shell.visible = !value;
        interior.visible = value;
        setInside(value);
        renderer.shadowMap.needsUpdate = true;
      }
    };
    let transition: { from: CameraPreference; to: CameraPreference; start: number } | null = null;
    const applyCamera = (state: CameraPreference) => {
      camera.position.set(state.x, state.y, state.z);
      controls.target.set(state.targetX, state.targetY, state.targetZ);
      camera.zoom = state.zoom;
      camera.updateProjectionMatrix();
      controls.update();
    };
    const moveCamera = (to: CameraPreference) => {
      if (options.current.reducedMotion) {
        transition = null;
        applyCamera(to);
        persistCamera();
      } else transition = { from: cameraSnapshot(), to, start: performance.now() };
    };
    reset.current = () =>
      moveCamera({ x: 26, y: 34, z: 59, targetX: 0, targetY: 3.9, targetZ: 0, zoom: 1 });
    focusBuilding.current = () => {
      if (interiorShown || (transition?.to.zoom ?? 0) > 1.8) {
        reset.current();
        return;
      }
      moveCamera({ x: 22, y: 24, z: 19, targetX: headquarters.x, targetY: 0.7, targetZ: headquarters.z, zoom: 2.75 });
    };
    const focus = () => focusBuilding.current();
    const cancelTransition = () => {
      transition = null;
    };
    controls.addEventListener('start', cancelTransition);
    const doubleClick = (event: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(
        new THREE.Vector2(
          ((event.clientX - rect.left) / rect.width) * 2 - 1,
          (-(event.clientY - rect.top) / rect.height) * 2 + 1,
        ),
        camera,
      );
      if (ray.intersectObject(interiorShown ? interior : shell, true).length) focus();
    };
    renderer.domElement.addEventListener('dblclick', doubleClick);
    controls.addEventListener('end', persistCamera);
    renderer.domElement.addEventListener('pointerdown', down);
    renderer.domElement.addEventListener('pointerup', up);
    const resize = () => {
      const w = host.clientWidth,
        h = host.clientHeight;
      if (!w || !h) return;
      const aspect = w / h,
        size = Math.max(15.6, 24.3 / aspect);
      Object.assign(camera, {
        left: -size * aspect,
        right: size * aspect,
        top: size,
        bottom: -size,
      });
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();
    const clock = new THREE.Clock();
    const motion = new THREE.Vector3(),
      forward = new THREE.Vector3(),
      right = new THREE.Vector3();
    let frame = 0,
      frames = 0,
      started = performance.now(),
      nextRender = 0,
      totalFrames = 0,
      currentQuality: string | undefined,
      cameraRestored = false;
    function tick(now = performance.now()) {
      const prefs = options.current,
        preset = qualityPresets[prefs.quality];
      if (!cameraRestored && readyOptions.current) {
        cameraRestored = true;
        const saved = prefs.camera;
        const oldDefault = saved && saved.zoom === 1 && saved.targetX === 0 &&
          saved.targetY === 0 && saved.targetZ === 0 &&
          Math.hypot(saved.x - 37, saved.y - 37, saved.z - 43) < .001;
        if (saved && !oldDefault) {
          camera.position.set(saved.x, saved.y, saved.z);
          controls.target.set(saved.targetX, saved.targetY, saved.targetZ);
          camera.zoom = saved.zoom;
          camera.updateProjectionMatrix();
          controls.update();
        }
      }
      if (currentQuality !== prefs.quality) {
        currentQuality = prefs.quality;
        renderer.setPixelRatio(Math.min(Math.max(devicePixelRatio, 1.5), preset.pixelRatio));
        renderer.shadowMap.enabled = preset.shadows;
        renderer.shadowMap.needsUpdate = true;
        nextRender = now;
        sun.castShadow = preset.shadows;
        if (!preset.shadows && sun.shadow.map) {
          sun.shadow.map.dispose();
          sun.shadow.map = null;
        }
        scene.traverse((object) => {
          if (object instanceof THREE.Mesh) (object.material as THREE.Material).needsUpdate = true;
        });
        resize();
      }
      if (prefs.harbor && !harbor) {
        harbor = loadHarbor();
        renderer.shadowMap.needsUpdate = true;
        if (!canWalk(player.position.x, player.position.z)) {
          player.position.set(0, 1.15, 10);
          destinations = [];
        }
      } else if (!prefs.harbor && harbor) {
        unloadHarbor(harbor);
        renderer.shadowMap.needsUpdate = true;
        harbor = null;
      }
      waves.visible = preset.waves && !prefs.reducedMotion;
      if (document.hidden || now + 1 < nextRender) {
        frame = requestAnimationFrame(tick);
        return;
      }
      const interval = 1000 / preset.maxFps;
      nextRender = now - nextRender > interval ? now + interval : nextRender + interval;
      const dt = Math.min(clock.getDelta(), 0.05);
      if (waves.visible) {
        waves.position.y = Math.sin(now * 0.0015) * 0.035;
        waveMat.opacity = 0.32 + Math.sin(now * 0.001) * 0.07;
      }
      const localTime = new Date();
      const hour = localTime.getHours() + localTime.getMinutes() / 60;
      const daylight = prefs.dayCycle ? Math.max(0, Math.sin((hour - 6) * Math.PI / 12)) : 1;
      (scene.background as THREE.Color).copy(skyNight).lerp(skyDay, daylight);
      sea.material.uniforms.day.value = daylight;
      if (!prefs.reducedMotion) sea.material.uniforms.time.value = now * .001;
      sun.intensity = daylight * 3;
      moon.intensity = (1 - daylight) * 0.55;
      hemisphere.intensity = 0.45 + 1.95 * daylight;
      windows.emissiveIntensity = (1 - daylight) * 0.85;
      controls.enableDamping = !prefs.reducedMotion && !transition;
      if (transition) {
        const amount = Math.min(1, (now - transition.start) / 420),
          ease = amount * amount * (3 - 2 * amount);
        const from = transition.from,
          to = transition.to;
        const lerp = (key: keyof CameraPreference) => from[key] + (to[key] - from[key]) * ease;
        applyCamera({
          x: lerp('x'),
          y: lerp('y'),
          z: lerp('z'),
          targetX: lerp('targetX'),
          targetY: lerp('targetY'),
          targetZ: lerp('targetZ'),
          zoom: lerp('zoom'),
        });
        if (amount === 1) {
          transition = null;
          persistCamera();
        }
      }
      motion.set(0, 0, 0);
      camera.getWorldDirection(forward);
      forward.y = 0;
      forward.normalize();
      right.crossVectors(forward, new THREE.Vector3(0, 1, 0));
      if (keys.has('w') || keys.has('arrowup')) motion.add(forward);
      if (keys.has('s') || keys.has('arrowdown')) motion.sub(forward);
      if (keys.has('d') || keys.has('arrowright')) motion.add(right);
      if (keys.has('a') || keys.has('arrowleft')) motion.sub(right);
      const destination = destinations[0];
      if (destination) {
        motion.set(destination.x - player.position.x, 0, destination.z - player.position.z);
        if (motion.length() < 0.18) {
          destinations.shift();
          motion.set(0, 0, 0);
        }
      }
      motion.normalize().multiplyScalar(dt * 6);
      const { x, z } = player.position;
      if (canWalk(x + motion.x, z)) player.position.x += motion.x;
      if (canWalk(player.position.x, z + motion.z)) player.position.z += motion.z;
      if (destination && motion.length() > 0 && player.position.x === x && player.position.z === z)
        destinations = [];
      shadow.position.x = player.position.x;
      shadow.position.z = player.position.z;
      const currentChunk = chunkCoord(player.position.x, player.position.z);
      if (currentChunk.cx !== lastChunk.cx || currentChunk.cz !== lastChunk.cz) {
        lastChunk = currentChunk;
        chunks.updateCenter(currentChunk.cx, currentChunk.cz);
      }
      const assembling = now < summonUntil;
      if (summonUntil && !assembling) {
        summonUntil = 0;
        setSummoning(false);
      }
      if (!assembling && assigned.current !== previousAssignment) {
        previousAssignment = assigned.current;
        agentRoute = route(
          agentGround,
          previousAssignment ? { x: 0, z: -0.8 } : { x: 4, z: 3 },
          canWalk,
        );
        idleSince = 0;
      }
      const idle =
        !assembling && !assigned.current &&
        ['IDLE', 'COMPLETED'].includes(agentState.current ?? '') &&
        !prefs.reducedMotion;
      if (!idle) {
        idleSince = 0;
        if (!assembling && !assigned.current && prefs.reducedMotion) agentRoute = [];
      } else if (!idleSince) idleSince = now;
      else if (!agentRoute.length && now - idleSince > 6000) {
        idleIndex = (idleIndex + 1) % idleDestinations.length;
        agentRoute = route(agentGround, idleDestinations[idleIndex], canWalk);
        idleSince = now;
      }
      const agentTarget = agentRoute[0];
      if (agentTarget) {
        const dx = agentTarget.x - agentGround.x,
          dz = agentTarget.z - agentGround.z;
        const length = Math.hypot(dx, dz),
          step = Math.min(length, dt * 3.5);
        if (length < 0.1) agentRoute.shift();
        else {
          agentGround.x += (dx / length) * step;
          agentGround.z += (dz / length) * step;
        }
      }
      setInterior(camera.zoom >= 1.8 && Math.hypot(controls.target.x, controls.target.z + 6) < 9);
      const atOffice = !assembling && assigned.current && !agentRoute.length;
      const insideOffice = interiorShown && atOffice;
      const office = agentLocations[0].officePosition;
      agent.position.set(
        insideOffice ? office.x : agentGround.x,
        1.4,
        insideOffice ? office.z : agentGround.z,
      );
      marker.position.x = agent.position.x;
      marker.position.z = agent.position.z;
      for (const site of constructionSites) {
        const progress = Math.min(1, (now - site.started) / 3200);
        site.group.scale.y = 0.15 + progress * 0.85;
        site.group.position.y = (1 - site.group.scale.y) * -0.12;
        site.phase = progress < 0.25 ? 'foundation' : progress < 0.75 ? 'framing' : progress < 1 ? 'finishing' : 'complete';
      }
      if (!knownAgentIds && roster.current.length) {
        knownAgentIds = new Set(roster.current.map(entry => entry.id));
      }
      for (const item of extras) {
        const data = roster.current.find((a) => a.locationId === item.location.id);
        if (data && knownAgentIds && !knownAgentIds.has(data.id)) {
          knownAgentIds.add(data.id);
          const plot = plots.find((candidate) => ![...claimedPlots.values()].some((claim) => claim.plotId === candidate.id));
          if (plot) {
            const group = new THREE.Group();
            const plotPoint = islandMap.plots.find((entry) => entry.id === plot.id)!;
            const foundation = new THREE.Mesh(box, material('#d9c69a'));
            foundation.position.set(plotPoint.x, 0.35, plotPoint.z);
            foundation.scale.set(2.5, 0.5, 2.25);
            const walls = new THREE.Mesh(box, material('#17202b'));
            walls.position.set(plotPoint.x, 1.25, plotPoint.z);
            walls.scale.set(2.1, 1.3, 1.8);
            const roof = new THREE.Mesh(cone, material('#d49b42'));
            roof.position.set(plotPoint.x, 2.2, plotPoint.z);
            roof.scale.set(1.55, 1.0, 1.35);
            const seam = new THREE.Mesh(box, material('#e8bb62'));
            seam.position.set(plotPoint.x, 1.3, plotPoint.z + 0.91);
            seam.scale.set(1.3, 0.08, 0.06);
            group.add(foundation, walls, roof, seam);
            scene.add(group);
            const started = now;
            claimedPlots.set(data.id, { plotId: plot.id, started, phase: 'foundation' });
            constructionSites.push({ agentId: data.id, plotId: plot.id, started, group, phase: 'foundation' });
            item.constructionPlotId = plot.id;
            if (!assembling) item.waypoints = route(item.ground, { x: plotPoint.x, z: plotPoint.z }, canWalk);
          }
        }
        item.identity = data?.id;
        const active = !!data && tasksByAgent.current.includes(data.id);
        if (!assembling && active !== item.active) {
          item.active = active;
          item.waypoints = route(
            item.ground,
            active ? { x: 1, z: -0.8 } : item.location.homePosition,
            canWalk,
          );
          item.idleSince = 0;
        }
        const build = constructionSites.find((site) => site.agentId === item.identity);
        if (!assembling && build?.phase === 'complete' && item.constructionPlotId) {
          item.constructionPlotId = undefined;
          item.waypoints = route(item.ground, item.location.homePosition, canWalk);
        }
        const idle =
          !assembling && !active && (!data || ['IDLE', 'COMPLETED'].includes(data.status)) && !prefs.reducedMotion;
        if (!idle) item.idleSince = 0;
        else if (!item.idleSince) item.idleSince = now;
        else if (!item.waypoints.length && now - item.idleSince > 8000) {
          item.waypoints = route(
            item.ground,
            Math.hypot(
              item.ground.x - item.location.homePosition.x,
              item.ground.z - item.location.homePosition.z,
            ) < 1
              ? item.location.spawn
              : item.location.homePosition,
            canWalk,
          );
          item.idleSince = now;
        }
        if (item.waypoints.length) {
          const point = item.waypoints[0],
            dx = point.x - item.ground.x,
            dz = point.z - item.ground.z,
            length = Math.hypot(dx, dz),
            step = Math.min(length, dt * 3.5);
          if (length < 0.1) item.waypoints.shift();
          else {
            item.ground.x += (dx / length) * step;
            item.ground.z += (dz / length) * step;
          }
        }
        const atDesk = !assembling && interiorShown && active && !item.waypoints.length;
        item.sprite.position.set(
          atDesk ? item.location.officePosition.x : item.ground.x,
          1.4,
          atDesk ? item.location.officePosition.z : item.ground.z,
        );
      }
      agent.visible = marker.visible = !!agentState.current;
      windows.emissiveIntensity = assembling ? 1.6 : windows.emissiveIntensity;
      updateAvatar(assistantAvatar, agent.position, indicators.current?.['local-assistant'] ?? agentState.current, !!agentRoute.length && !prefs.reducedMotion, now);
      for (const item of extras) {
        const status = roster.current.find((entry) => entry.id === item.identity)?.status;
        updateAvatar(item.avatar, item.sprite.position, indicators.current?.[item.identity ?? ''] ?? status, !!item.waypoints.length && !prefs.reducedMotion, now);
      }
      const follow = followTarget.current === 'local-assistant'
        ? assistantAvatar.group
        : extras.find((item) => item.location.id === followTarget.current)?.avatar.group;
      if (follow) {
        transition = null;
        const { x, z } = follow.position;
        const blend = prefs.reducedMotion ? 1 : Math.min(1, dt * 7);
        controls.target.lerp(new THREE.Vector3(x, 1.1, z), blend);
        camera.position.lerp(new THREE.Vector3(x + 5, 5, z + 8), blend);
        camera.zoom += (2.7 - camera.zoom) * blend;
        camera.updateProjectionMatrix();
      }
      controls.update();
      const celestial = daylight > 0 ? sunDisk : moonDisk;
      sunDisk.visible = celestial === sunDisk;
      moonDisk.visible = celestial === moonDisk;
      camera.updateMatrixWorld();
      skyPosition.set(celestial === sunDisk ? -0.76 : -0.68, 0.65 + daylight * 0.06, 0.85);
      celestial.position.copy(skyPosition.unproject(camera));
      celestial.scale.setScalar((camera.top - camera.bottom) / camera.zoom * 0.021);
      renderer.render(scene, camera);
      frames++;
      totalFrames++;
      if (now - started >= 1000) {
        const currentFps = Math.round((frames * 1000) / (now - started));
        setStats(
          currentFps +
            ' FPS · ' +
            renderer.info.render.calls +
            ' draws · ' +
            renderer.info.render.triangles.toLocaleString() +
            ' tris',
        );
        if (showHudRef.current) {
          setChunkStats({
            loadedChunks: chunks.getLoadedKeys().length,
            inFlightChunks: chunks.getInFlightCount(),
            activeResources: resources.activeCount(),
            events: chunks.events.length,
          });
        }
        started = now;
        frames = 0;
      }
      frame = requestAnimationFrame(tick);
    }
    const gl = renderer.getContext();
    const debugRenderer = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererName = debugRenderer
      ? String(gl.getParameter(debugRenderer.UNMASKED_RENDERER_WEBGL))
      : String(gl.getParameter(gl.RENDERER));
    const projectPoint = (position: THREE.Vector3) => {
      const projected = position.clone().project(camera);
      return Object.freeze({
        x: position.x,
        y: position.y,
        z: position.z,
        screenX: (projected.x + 1) / 2,
        screenY: (1 - projected.y) / 2,
      });
    };
    const pointState = (object: THREE.Object3D) => projectPoint(object.position);
    Object.defineProperty(window, '__agentIslandState', {
      configurable: true,
      get: () =>
        Object.freeze({
          player: pointState(player),
          landmarks: Object.freeze({
            ground: projectPoint(new THREE.Vector3(0, 0, 13)),
            water: projectPoint(new THREE.Vector3(0, 0, 24)),
            headquarters: projectPoint(new THREE.Vector3(headquarters.x, 0, headquarters.z)),
            cliff: projectPoint(new THREE.Vector3(-8, 0, -15)),
          }),
          assistant: pointState(agent),
          assistantActivity: assigned.current
            ? agentRoute.length
              ? 'walking-to-office'
              : 'at-office'
            : agentRoute.length
              ? 'roaming'
              : 'idle',
          agentStatus: agentState.current,
          agentVisible: agent.visible,
          walkable: canWalk(player.position.x, player.position.z),
          camera: Object.freeze({
            zoom: camera.zoom,
            x: camera.position.x,
            y: camera.position.y,
            z: camera.position.z,
          }),
          avatarCount: 1 + extras.length,
          followTarget: followTarget.current,
          cameraTarget: projectPoint(controls.target),
          draws: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          frames: totalFrames,
          rendererName,
          daylight: sun.intensity,
          moonlight: moon.intensity,
          sunVisible: sunDisk.visible,
          moonVisible: moonDisk.visible,
          windowLight: windows.emissiveIntensity,
          summoning: summonUntil > 0,
          agentLight: assistantAvatar.indicator.color.getHexString(),
          paths: paths.map(pointState),
          plots: plots.map(({ id, body }) => ({ id, ...pointState(body) })),
          construction: constructionSites.map(({ agentId, plotId, phase, started }) => ({ agentId, plotId, phase, elapsedMs: Math.max(0, performance.now() - started) })),
          dayCycle: options.current.dayCycle,
          gpuResources: Object.freeze({ ...renderer.info.memory }),
          visibility: document.visibilityState,
          quality: options.current.quality,
          pixelRatio: renderer.getPixelRatio(),
          shadows: renderer.shadowMap.enabled,
          maxFps: qualityPresets[options.current.quality].maxFps,
          interior: interiorShown,
          cameraTransition: !!transition,
          harbor: !!harbor,
          building: pointState(shell.children[0]),
          cottages: Object.freeze(cottages.map(({ id, body }) => Object.freeze({ id, ...pointState(body) }))),
          workstations: Object.freeze(
            workstations.map((item) =>
              Object.freeze({ id: item.location.id, ...pointState(item.table) }),
            ),
          ),
          agents: Object.freeze(
            [
              {
                id: 'local-assistant',
                visible: agent.visible,
                status: agentState.current,
                ...pointState(agent),
              },
              ...extras.map((item) => ({
                id: item.identity ?? item.location.id,
                visible: item.avatar.group.visible,
                status: roster.current.find((a) => a.id === item.identity)?.status,
                ...pointState(item.sprite),
              })),
            ].map(Object.freeze),
          ),
        }),
    });
    tick();
    return () => {
      Reflect.deleteProperty(window, '__agentIslandState');
      controls.removeEventListener('end', persistCamera);
      controls.removeEventListener('start', cancelTransition);
      renderer.domElement.removeEventListener('dblclick', doubleClick);
      renderer.domElement.removeEventListener('pointerdown', down);
      renderer.domElement.removeEventListener('pointerup', up);
      cancelAnimationFrame(frame);
      observer.disconnect();
      chime.pause();
      window.removeEventListener('keydown', summonHotkey);
      controls.dispose();
      host.removeEventListener('keydown', keydown);
      host.removeEventListener('blur', clear);
      window.removeEventListener('keyup', keyup);
      window.removeEventListener('blur', clear);
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          if (object instanceof THREE.InstancedMesh) object.dispose();
          (object.material as THREE.Material).dispose();
        }
      });
      chunks.disposeAll();
      resources.unpin('shared:geometry:disk');
      resources.unpin('shared:geometry:box');
      resources.unpin('shared:geometry:cone');
      resources.unpin('shared:geometry:indicator');
      resources.unpin('shared:texture:crew-sheet');
      resources.disposeUnpinned();
      sun.shadow.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);
  return (
    <div
      style={{ height: 'auto', alignSelf: 'start', minHeight: 360, display: 'flex', flexDirection: 'column', gap: 8 }}
    >
      <div
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}
      >
        <div>
          <strong>Agent Island</strong>
          <div style={{ fontSize: 11 }}>Click an avatar to chat</div>
        </div>
        <div className="island-camera-actions">
          <button type="button" onClick={() => summon.current()} aria-keyshortcuts="Alt+J">
            Summon to HQ (Alt+J)
          </button>
          <button onClick={() => focusBuilding.current()}>
            {inside ? 'Exit Black House' : 'Enter Black House'}
          </button>
          <label>
            Camera
            <select value={cameraMode} onChange={(event) => {
              const target = event.target.value;
              followTarget.current = target;
              setCameraMode(target);
              if (!target) reset.current();
            }}>
              <option value="">Free isometric</option>
              {agentLocations.map((location) => (
                <option key={location.id} value={location.id}>Follow {location.name}</option>
              ))}
            </select>
          </label>
          <button onClick={() => { followTarget.current = ''; setCameraMode(''); reset.current(); }}>Reset camera</button>
        </div>
      </div>
      <div
        ref={mount}
        tabIndex={0}
        aria-label="Island scene, click an agent to chat"
        style={{
          flex: 'none',
          width: '100%', minHeight: 285, maxHeight: 'max(440px, 70vh)', aspectRatio: '1.52',
          overflow: 'hidden',
          borderRadius: 12,
          background: '#75cad7',
          position: 'relative',
        }}
      >
        {summoning && (
          <span role="status" className="island-summon-badge">
            Gathering at headquarters
          </span>
        )}
        {showHud && <StatusPanel stats={chunkStats} error={error || undefined} />}
        {error && <p role="alert">{error}</p>}
      </div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 6,
          fontSize: 11,
        }}
      >
        <span>
          Drag to orbit · Right-drag to pan · Scroll to zoom · Click characters or
          offices to chat
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <span aria-label="Render performance">{stats}</span>
          <button
            type="button"
            className="island-hud-toggle"
            aria-pressed={showHud}
            onClick={() => setShowHud((prev) => !prev)}
          >
            HUD
          </button>
        </span>
      </div>
    </div>
  );
}


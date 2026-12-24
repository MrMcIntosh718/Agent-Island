import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  precheckWish,
  validateWish as runWishValidation,
  type GenieWishRequest,
  type WishEffect,
} from '../local-ai-command-center-development-directive/outputs/app/shared/genie.ts';

export type GeniePhase = 'IDLE' | 'IN' | 'WISH' | 'OUT';
export interface GenieCtx {
  phase: GeniePhase;
  agentId: string;
  agent: string;
  left: 0 | 1 | 2 | 3;
}

export type GenieWishValidator = (request: GenieWishRequest) => Promise<unknown>;

export interface WorldProps {
  validateWish: GenieWishValidator;
  portraitUrlForAgentId?: (agentId: string) => string | undefined;
  recordWishApplied?: (wishId: string, beforeState: unknown) => Promise<void>;
  undoWish?: () => Promise<{ beforeState: unknown }>;
  onGenieHold?: (active: boolean) => Promise<void>;
}
interface WorldStateSnapshot {
  aura: boolean;
  weather: 'clear' | 'rain';
  timeShifted: boolean;
  speedMultiplier: number;
  props: { id: string; prop: 'crystal' | 'flower' | 'lantern'; x: number; z: number }[];
}

const radius = 22;
const land = (x: number, z: number) => Math.hypot(x / 1.12, z);
const baseObstacles = [
  { x: 0, z: -6, r: 4.2 },
  { x: -11, z: -7, r: 2.5 },
  { x: 11, z: -7, r: 2.5 },
  { x: -8, z: -15, r: 4 },
  { x: 6, z: -16, r: 4 },
];
const walkable = (x: number, z: number, obstacles: typeof baseObstacles) =>
  land(x, z) < radius - 1.5 && obstacles.every(o => Math.hypot(x-o.x,z-o.z) > o.r + .5);

export function World({
  validateWish: validateWishRequest,
  portraitUrlForAgentId,
  recordWishApplied,
  undoWish,
  onGenieHold,
}: WorldProps) {
  const mount = useRef<HTMLDivElement>(null);
  const reset = useRef<() => void>(() => {});
  const [genie, setGenie] = useState<GenieCtx>({ phase: 'IDLE', agentId: '', agent: '', left: 0 });
  const genieRef = useRef(genie);
  const beginGenie = useRef<(index: number) => void>(() => {});
  const dispatchEffect = useRef<(effect: WishEffect) => void>(() => {});
  const captureWorldState = useRef<() => WorldStateSnapshot>(() => ({
    aura: false, weather: 'clear', timeShifted: false, speedMultiplier: 1, props: [],
  }));
  const restoreWorldState = useRef<(state: WorldStateSnapshot) => void>(() => {});
  const undoStack = useRef<{ wishId?: string; beforeState: WorldStateSnapshot }[]>([]);
  const validationInFlight = useRef(false);
  const [wish, setWish] = useState('');
  const [reply, setReply] = useState('');
  const [validating, setValidating] = useState(false);
  const [speedBoostActive, setSpeedBoostActive] = useState(false);
  const [undoCount, setUndoCount] = useState(0);
  const [stats, setStats] = useState('Measuring…');
  const [error, setError] = useState('');
  const changeGenie = (next: GenieCtx) => {
    genieRef.current = next;
    setGenie(next);
  };
  const submitWish = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (validationInFlight.current || genieRef.current.phase !== 'WISH') return;
    const text = wish.trim();
    const check = precheckWish(text);
    const current = genieRef.current;
    if (current.left === 0) return;
    if (check === 'empty') {
      setReply('Tell me what you wish for first.');
      void validateWishRequest({
        wish: '',
        agentId: current.agentId,
        agentName: current.agent,
        wishesRemaining: current.left,
        dryRun: false,
      }).catch(validationError => console.error('Empty wish log failed:', validationError));
      return;
    }
    validationInFlight.current = true;
    setValidating(true);
    try {
      const request: GenieWishRequest = {
        wish: text,
        agentId: current.agentId,
        agentName: current.agent,
        wishesRemaining: current.left,
        dryRun: false,
      };
      let auditId: string | undefined;
      const run = await runWishValidation(text, async wishText => {
        const response = await validateWishRequest({ ...request, wish: wishText });
        if (response && typeof response === 'object') {
          const record = response as { wishId?: unknown; raw?: unknown; error?: unknown };
          if (typeof record.wishId === 'string') auditId = record.wishId;
          if (record.error) throw new Error(String(record.error));
          if (typeof record.raw === 'string') return record.raw;
        }
        return typeof response === 'string' ? response : JSON.stringify(response);
      });
      if (!run) return;
      if (run.mode === 'regex') {
        const logged = await validateWishRequest(request);
        if (logged && typeof logged === 'object' && typeof (logged as { wishId?: unknown }).wishId === 'string') {
          auditId = (logged as { wishId: string }).wishId;
        }
      }
      const result = run.parsed;
      setWish('');
      if (!result.ok) {
        setReply(result.say);
        return;
      }
      const beforeState = captureWorldState.current();
      if (auditId && recordWishApplied) await recordWishApplied(auditId, beforeState);
      undoStack.current.push({ wishId: auditId, beforeState });
      setUndoCount(undoStack.current.length);
      dispatchEffect.current(result.effect);
      const left = (current.left - 1) as GenieCtx['left'];
      setReply(left === 0 ? 'Your third wish is granted. Farewell!' : `Granted. You have ${left} ${left === 1 ? 'wish' : 'wishes'} remaining. What is your next wish?`);
      changeGenie({ ...current, phase: left === 0 ? 'OUT' : 'WISH', left });
    } catch (validationError) {
      console.error('Genie wish validation failed:', validationError);
      setReply('I could not validate that wish, so it was not counted. Please try again.');
    } finally {
      validationInFlight.current = false;
      setValidating(false);
    }
  };
  const undoLatest = async () => {
    if (validationInFlight.current) return;
    const local = undoStack.current.at(-1);
    if (!local) return;
    try {
      const record = undoWish ? await undoWish() : local;
      const state = record.beforeState as WorldStateSnapshot;
      restoreWorldState.current(state);
      undoStack.current.pop();
      setUndoCount(undoStack.current.length);
      setReply('Undid the newest applied wish effect.');
    } catch (undoError) {
      console.error('Wish undo failed:', undoError);
      setReply('I could not undo that effect. The wish history was left unchanged.');
    }
  };
  useEffect(() => {
    let disposed = false;
    const host = mount.current!;
    const obstacles = [...baseObstacles];
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      setError('WebGL 2 is unavailable. Enable hardware acceleration and reopen World.');
      return;
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    host.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#ee9c78');
    scene.fog = new THREE.Fog('#f1b27f', 75, 145);
    const camera = new THREE.OrthographicCamera(-30,30,30,-30,.1,200);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI / 2.7;
    controls.minPolarAngle = .35;
    controls.minZoom = .65;
    controls.maxZoom = 3.2;
    controls.enablePan = false;
    reset.current = () => {
      camera.position.set(37,37,43);
      camera.zoom = 1;
      camera.updateProjectionMatrix();
      controls.target.set(0,0,0);
      controls.update();
    };
    reset.current();
    const hemisphere = new THREE.HemisphereLight('#ffd6a8','#355f78', 2.4);
    scene.add(hemisphere);
    const sun = new THREE.DirectionalLight('#ffcf91', 3.2);
    sun.position.set(-25,45,20);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024,1024);
    Object.assign(sun.shadow.camera,{left:-28,right:28,top:28,bottom:-28,far:100});
    sun.shadow.bias = -.0005;
    scene.add(sun);
    const auraRing = new THREE.Mesh(
      new THREE.TorusGeometry(.92,.075,8,36),
      new THREE.MeshBasicMaterial({color:'#fff18a',transparent:true,opacity:.8,depthWrite:false})
    );
    auraRing.rotation.x=Math.PI/2;
    auraRing.position.y=.2;
    auraRing.visible=false;
    scene.add(auraRing);
    const auraLight=new THREE.PointLight('#fff18a',2.2,6);
    auraLight.position.y=1.2;
    auraLight.visible=false;
    scene.add(auraLight);
    const rainCount=180;
    const rainPositions=new Float32Array(rainCount*3);
    for(let i=0;i<rainCount;i++) {
      rainPositions[i*3]=(Math.random()-.5)*40;
      rainPositions[i*3+1]=Math.random()*14;
      rainPositions[i*3+2]=(Math.random()-.5)*40;
    }
    const rainGeometry=new THREE.BufferGeometry();
    rainGeometry.setAttribute('position',new THREE.BufferAttribute(rainPositions,3));
    const rain=new THREE.Points(
      rainGeometry,
      new THREE.PointsMaterial({color:'#d7efff',size:.12,transparent:true,opacity:.75,depthWrite:false})
    );
    rain.visible=false;
    scene.add(rain);

    const material = (color: string) => new THREE.MeshStandardMaterial({color,roughness:.85});
    const sand = material('#efd09a'), grass = material('#65a65a'), rock = material('#537562');
    const gold = material('#e8b658'), black = material('#202b35'), wood = material('#94603e');
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(260,260),material('#20a6ba'));
    sea.rotation.x = -Math.PI/2;
    sea.position.y = -.55;
    scene.add(sea);
    function mesh(geometry: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, sx=1, sy=1, sz=1) {
      const object = new THREE.Mesh(geometry,mat);
      object.position.set(x,y,z);
      object.scale.set(sx,sy,sz);
      object.castShadow = true;
      object.receiveShadow = true;
      scene.add(object);
      return object;
    }
    const disk = new THREE.CylinderGeometry(1,1,1,96);
    mesh(disk,sand,0,-.35,0,25,.65,22.5);
    mesh(disk,grass,0,-.08,0,21.8,.25,19.8);
    const box = new THREE.BoxGeometry(1,1,1);
    const cone = new THREE.ConeGeometry(1,1,5);
    const path = material('#d9ba88');
    mesh(box,path,0,.09,1,2.4,.08,28);
    mesh(box,path,0,.09,-7,29,.08,2.3);
    mesh(cone,rock,-8,1.7,-15,4.5,4.2,4.5);
    mesh(cone,rock,6,2,-16,4.7,4.8,4);
    mesh(box,black,0,1.8,-6,8,3.6,6.4);
    mesh(box,black,-5.4,1.1,-6,3,2.2,5);
    mesh(box,black,5.4,1.1,-6,3,2.2,5);
    mesh(new THREE.ConeGeometry(1,1,4),gold,-3.2,5.1,-8,4.1,8,4.1).rotation.y=Math.PI/4;
    mesh(new THREE.ConeGeometry(1,1,4),gold,3.2,5.1,-8,4.1,8,4.1).rotation.y=Math.PI/4;
    mesh(new THREE.ConeGeometry(1,1,3),gold,0,6.1,-9.5,4.8,11,4.8).rotation.y=Math.PI/4;
    mesh(box,gold,0,3.65,-6,8.15,.16,6.55);
    for (const x of [-3,-1.5,0,1.5,3]) {
      mesh(new THREE.CylinderGeometry(.22,.28,3.3,10),gold,x,1.75,-2.75);
    }
    mesh(box,material('#d69b3f'),0,1.15,-2.75,2.1,2.3,.18);
    mesh(box,material('#ffd978'),0,3.55,-2.72,1.2,.12,.12);
    mesh(box,wood,0,.2,-2.4,2.2,.4,1.3);
    const cottage = material('#f5dbc4'), roof = material('#b75a42');
    for (const x of [-11,11]) {
      mesh(box,cottage,x,1,-7,3.6,2,3.4);
      mesh(new THREE.ConeGeometry(1,1,4),roof,x,2.7,-7,2.8,1.5,2.8).rotation.y=Math.PI/4;
      mesh(box,wood,x,.65,-5.25,.7,1.3,.1);
    }
    const plot = material('#b8c58a');
    for (const [x,z] of [[-15,3],[14,-18],[14,0]]) {
      mesh(box,plot,x,.12,z,3.2,.08,3.2);
      const edge = material('#79d6b4');
      for (const sx of [-1.25,1.25]) {
        mesh(box,edge,x+sx,.18,z,0.12,.18,2.8);
        mesh(box,edge,x,.18,z+sx,2.8,.18,.12);
      }
    }
    mesh(box,cottage,14,.8,-18,3.6,1.6,3.4);
    mesh(box,wood,14,1,-16.25,.7,1.3,.1);
    mesh(box,material('#6f7d87'),14,1.5,-18,2.8,.18,2.8);
    for (const x of [12.7,15.3]) mesh(box,material('#b9c2c7'),x,1.15,-18,.22,2.2,.22);
    mesh(box,material('#d64d42'),13.5,3,-18,2.8,.16,.16);
    mesh(box,material('#d64d42'),16,2.2,-18,.16,1.7,.16);
    mesh(box,material('#f0c36a'),15.45,2.75,-18,.45,.45,.45);
    mesh(box,wood,16,.02,13,3,.45,8);
    const trunk = new THREE.CylinderGeometry(.12,.23,3.2,7);
    const frond = new THREE.ConeGeometry(.5,2.6,5);
    const leaf = material('#237b52');
    const palms = [[-17,2],[-14,11],[-7,15],[8,15],[16,6],[17,-2],[-18,-8],[15,-12],[-7,-10],[7,-1],[-9,5],[11,6]];
    const trunks = new THREE.InstancedMesh(trunk,wood,palms.length);
    const leaves = new THREE.InstancedMesh(frond,leaf,palms.length*6);
    const dummy = new THREE.Object3D();
    palms.forEach(([x,z],i) => {
      dummy.position.set(x,1.6,z); dummy.rotation.set(0,0,.08); dummy.updateMatrix();
      trunks.setMatrixAt(i,dummy.matrix);
      obstacles.push({x,z,r:.45});
      for(let j=0;j<6;j++) {
        const a = j*Math.PI/3;
        dummy.position.set(x+Math.sin(a)*.8,3.2,z+Math.cos(a)*.8);
        dummy.rotation.set(Math.PI/2,a,0,'YXZ'); dummy.updateMatrix();
        leaves.setMatrixAt(i*6+j,dummy.matrix);
      }
    });
    trunks.castShadow = leaves.castShadow = true;
    scene.add(trunks,leaves);
    // Original pixel-art explorer, rendered as a camera-facing sprite.
    const canvas = document.createElement('canvas'); canvas.width=32; canvas.height=32;
    const ctx = canvas.getContext('2d')!;
    const pixel = (color:string,x:number,y:number,w:number,h:number) => {ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
    pixel('#293845',8,4,16,9); pixel('#aa6544',10,10,12,10);
    pixel('#ffe16b',8,19,16,8); pixel('#244d65',10,27,5,5); pixel('#244d65',17,27,5,5);
    pixel('#f5c497',11,11,10,7); pixel('#202b35',12,14,2,2); pixel('#202b35',18,14,2,2);
    const spriteTexture = new THREE.CanvasTexture(canvas);
    spriteTexture.magFilter = spriteTexture.minFilter = THREE.NearestFilter;
    const player = new THREE.Sprite(new THREE.SpriteMaterial({map:spriteTexture,alphaTest:.5}));
    player.scale.set(2.1,2.1,1); player.position.set(0,1.15,10); scene.add(player);
    const agentSpecs = [
      {id:'mira',name:'Mira',x:-12,z:5,color:'#63a6ff',light:'#70aaff',phase:.2},
      {id:'pip',name:'Pip',x:-5,z:13,color:'#ef718c',light:'#ff8da7',phase:1.4},
      {id:'sol',name:'Sol',x:8,z:8,color:'#52c7a4',light:'#74e3b9',phase:2.6},
      {id:'nova',name:'Nova',x:13,z:-5,color:'#d89af5',light:'#ecaaff',phase:3.8},
    ];
    const agents = agentSpecs.map(({id,name,x,z,color,light,phase}) => {
      const agentCanvas = document.createElement('canvas');
      agentCanvas.width=agentCanvas.height=32;
      const agentCtx=agentCanvas.getContext('2d')!;
      agentCtx.fillStyle='#263a48'; agentCtx.fillRect(8,4,16,8);
      agentCtx.fillStyle='#f2c49b'; agentCtx.fillRect(10,10,12,9);
      agentCtx.fillStyle=color; agentCtx.fillRect(7,18,18,10);
      agentCtx.fillStyle='#1f3342'; agentCtx.fillRect(10,28,5,4); agentCtx.fillRect(17,28,5,4);
      agentCtx.fillStyle='#18303d'; agentCtx.fillRect(12,14,2,2); agentCtx.fillRect(18,14,2,2);
      const texture=new THREE.CanvasTexture(agentCanvas);
      texture.magFilter=texture.minFilter=THREE.NearestFilter;
      const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,alphaTest:.5,transparent:true,depthWrite:false}));
      sprite.scale.set(1.7,1.7,1); sprite.position.set(x,1.05,z); scene.add(sprite);
      const portraitCanvas=document.createElement('canvas');
      portraitCanvas.width=portraitCanvas.height=256;
      const portrait=portraitCanvas.getContext('2d')!;
      const face=portrait.createRadialGradient(122,99,15,128,112,92);
      face.addColorStop(0,'#ffdec0'); face.addColorStop(.72,'#eeb991'); face.addColorStop(1,'#c8876c');
      portrait.fillStyle=face; portrait.beginPath(); portrait.ellipse(128,111,72,88,0,0,Math.PI*2); portrait.fill();
      const hair=portrait.createLinearGradient(64,35,194,92);
      hair.addColorStop(0,'#172a38'); hair.addColorStop(.5,'#364c59'); hair.addColorStop(1,'#152633');
      portrait.fillStyle=hair; portrait.beginPath(); portrait.ellipse(128,69,76,45,0,0,Math.PI*2); portrait.fill();
      portrait.fillStyle=face; portrait.beginPath(); portrait.ellipse(128,121,59,70,0,0,Math.PI); portrait.fill();
      portrait.fillStyle='#25333b';
      portrait.beginPath(); portrait.ellipse(105,119,5,7,0,0,Math.PI*2); portrait.ellipse(151,119,5,7,0,0,Math.PI*2); portrait.fill();
      portrait.strokeStyle='#a65f56'; portrait.lineWidth=4; portrait.beginPath(); portrait.arc(128,147,17,.15,Math.PI-.15); portrait.stroke();
      const shirt=portrait.createLinearGradient(48,180,205,252);
      shirt.addColorStop(0,color); shirt.addColorStop(.55,'#ffffff'); shirt.addColorStop(1,color);
      portrait.fillStyle=shirt; portrait.beginPath(); portrait.moveTo(72,185); portrait.quadraticCurveTo(128,163,184,185); portrait.lineTo(224,256); portrait.lineTo(32,256); portrait.fill();
      portrait.fillStyle='rgba(255,255,255,.2)';
      for(let i=0;i<1800;i++) {
        const x=(i*73)%256, y=(i*151)%256;
        portrait.fillRect(x,y,1,1);
      }
      const portraitTexture=new THREE.CanvasTexture(portraitCanvas);
      portraitTexture.colorSpace=THREE.SRGBColorSpace;
      const portraitSprite=new THREE.Sprite(new THREE.SpriteMaterial({map:portraitTexture,transparent:true,opacity:0,depthWrite:false}));
      portraitSprite.renderOrder=1;
      portraitSprite.scale.set(1.7,1.7,1); portraitSprite.position.set(x,1.05,z); scene.add(portraitSprite);
      const photorealSprite=new THREE.Sprite(new THREE.SpriteMaterial({transparent:true,opacity:0,depthWrite:false}));
      photorealSprite.renderOrder=2;
      photorealSprite.scale.set(1.7,1.7,1); photorealSprite.position.set(x,1.05,z); scene.add(photorealSprite);
      const status=new THREE.Mesh(
        new THREE.SphereGeometry(.16,8,6),
        new THREE.MeshStandardMaterial({color:light,emissive:light,emissiveIntensity:2.2})
      );
      status.position.set(x,2.15,z); scene.add(status);
      const photorealTexture: THREE.Texture | null = null;
      return {id,name,sprite,portraitSprite,photorealSprite,photorealTexture,portraitBlend:0,status,texture,portraitTexture,origin:new THREE.Vector3(x,1.05,z),phase};
    });
    const portraitCache=new Map<string,Promise<THREE.Texture|null>>();
    const loadPhotorealPortrait=(agentId:string) => {
      const cached=portraitCache.get(agentId);
      if(cached) return cached;
      const url=portraitUrlForAgentId?.(agentId) ?? `/assets/agents/${agentId}`;
      const request=new THREE.TextureLoader().loadAsync(url).then(texture=>{
        texture.colorSpace=THREE.SRGBColorSpace;
        if(disposed) {texture.dispose();return null;}
        return texture;
      }).catch(loadError=>{
        console.warn(`Photoreal portrait unavailable for ${agentId}; keeping procedural fallback.`,loadError);
        return null;
      });
      portraitCache.set(agentId,request);
      return request;
    };
    type SpawnedProp = WorldStateSnapshot['props'][number] & { mesh: THREE.Mesh };
    const spawnedProps:SpawnedProp[]=[];
    let auraRemaining=0, weatherState:WorldStateSnapshot['weather']='clear';
    let timeShifted=false, timeShiftRemaining=0, speedMultiplier=1, speedBoostRemaining=0;
    const createProp=(record:WorldStateSnapshot['props'][number]) => {
      const color=record.prop==='crystal'?'#82eaff':record.prop==='flower'?'#f78fc7':'#ffc95c';
      const prop=mesh(
        new THREE.OctahedronGeometry(.55,0),
        new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:1.1,metalness:.3,roughness:.25}),
        record.x,.8,record.z
      );
      prop.userData.propId=record.id;
      spawnedProps.push({...record,mesh:prop});
    };
    const snapshotWorld=():WorldStateSnapshot => ({
      aura:auraRemaining>0,
      weather:weatherState,
      timeShifted,
      speedMultiplier,
      props:spawnedProps.map(({id,prop,x,z})=>({id,prop,x,z})),
    });
    captureWorldState.current=snapshotWorld;
    const setNight=(night:boolean) => {
      timeShifted=night;
      sun.color.set(night?'#8aa5ff':'#ffcf91');
      sun.intensity=night?1.1:3.2;
      hemisphere.color.set(night?'#8297d8':'#ffd6a8');
      hemisphere.groundColor.set(night?'#1a2548':'#355f78');
      scene.background=new THREE.Color(night?'#26385f':'#ee9c78');
      if(scene.fog instanceof THREE.Fog) scene.fog.color.set(night?'#36466b':'#f1b27f');
    };
    const setAura=(enabled:boolean) => {
      auraRemaining=enabled?Math.max(auraRemaining,1):0;
      auraRing.visible=enabled;
      auraLight.visible=enabled;
    };
    const setWeather=(weather:WorldStateSnapshot['weather']) => {
      weatherState=weather;
      rain.visible=weather==='rain';
    };
    restoreWorldState.current=(state) => {
      auraRemaining=state.aura?30:0;
      auraRing.visible=state.aura;
      auraLight.visible=state.aura;
      setWeather(state.weather);
      setNight(state.timeShifted);
      speedMultiplier=state.speedMultiplier;
      speedBoostRemaining=state.speedMultiplier>1?8:0;
      setSpeedBoostActive(speedBoostRemaining>0);
      for(const existing of spawnedProps) {
        scene.remove(existing.mesh);
        existing.mesh.geometry.dispose();
        (existing.mesh.material as THREE.Material).dispose();
      }
      spawnedProps.length=0;
      state.props.forEach(createProp);
    };
    dispatchEffect.current=(effect) => {
      switch(effect.type) {
        case 'aura':
          auraRemaining=effect.durationMs/1000;
          setAura(true);
          break;
        case 'spawn_prop': {
          createProp({id:crypto.randomUUID(),prop:effect.prop,x:effect.x,z:effect.z});
          break;
        }
        case 'time_shift':
          timeShiftRemaining=effect.minutes*60;
          setNight(true);
          break;
        case 'weather':
          setWeather(effect.weather);
          break;
        case 'speed_boost':
          speedBoostRemaining=effect.durationMs/1000;
          speedMultiplier=effect.multiplier;
          setSpeedBoostActive(true);
          break;
        case 'none':
          break;
      }
    };
    const cameraHomePosition=camera.position.clone();
    const cameraHomeTarget=controls.target.clone();
    const cameraTransitionStartPosition=camera.position.clone();
    const cameraTransitionStartTarget=controls.target.clone();
    let cameraHomeZoom=camera.zoom, cameraTransitionStartZoom=camera.zoom;
    let activeAgentIndex=-1, transitionTime=0, previousPhase: GeniePhase='IDLE', genieHoldPending=false;
    beginGenie.current=(index) => {
      if(genieRef.current.phase!=='IDLE'||genieHoldPending) return;
      const agent=agents[index];
      if(!agent) return;
      const start=() => {
        if(disposed||genieRef.current.phase!=='IDLE') {
          void onGenieHold?.(false).catch(holdError=>console.error('Genie GPU hold release failed:',holdError));
          return;
        }
        activeAgentIndex=index;
        cameraHomePosition.copy(camera.position);
        cameraHomeTarget.copy(controls.target);
        cameraHomeZoom=camera.zoom;
        agent.portraitBlend=0;
        void loadPhotorealPortrait(agent.id).then(texture=>{
          if(!texture || disposed) return;
          agent.photorealTexture=texture;
          agent.photorealSprite.material.map=texture;
          agent.photorealSprite.material.needsUpdate=true;
          const image=texture.image as {width?:number;height?:number};
          if(image.width && image.height) agent.photorealSprite.scale.set(1.7*image.width/image.height,1.7,1);
        });
        transitionTime=0;
        setWish('');
        setReply('');
        changeGenie({phase:'IN',agentId:agent.id,agent:agent.name,left:3});
      };
      if(onGenieHold) {
        genieHoldPending=true;
        void onGenieHold(true).then(start).catch(holdError=>{
          console.error('Genie GPU hold acquisition failed:',holdError);
          setError('Could not reserve the interactive GPU slot; Genie Mode was not started.');
        }).finally(()=>{genieHoldPending=false;});
      } else start();
    };
    const shadow=mesh(new THREE.CircleGeometry(.55,16),material('#42794f'),0,.14,10);
    shadow.rotation.x=-Math.PI/2; shadow.castShadow=false;
    const keys = new Set<string>();
    let destination: THREE.Vector3 | null = null;
    const keydown = (event: KeyboardEvent) => {
      if (['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(event.key.toLowerCase())) {
        event.preventDefault();
        if(genieRef.current.phase==='IDLE') {keys.add(event.key.toLowerCase()); destination=null;}
      }
    };
    const keyup = (event: KeyboardEvent) => keys.delete(event.key.toLowerCase());
    const clear = () => keys.clear();
    host.addEventListener('keydown',keydown);
    window.addEventListener('keyup',keyup);
    host.addEventListener('blur',clear);
    window.addEventListener('blur',clear);
    const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0,1,0),0);
    let press = {x:0,y:0};
    const down = (e: PointerEvent) => {host.focus(); press={x:e.clientX,y:e.clientY};};
    const up = (e: PointerEvent) => {
      if(e.button!==0 || Math.hypot(e.clientX-press.x,e.clientY-press.y)>5) return;
      if(genieRef.current.phase!=='IDLE') return;
      const rect=renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1),camera);
      const clickedAgent=ray.intersectObjects(agents.map(agent=>agent.sprite),false)[0]?.object;
      if(clickedAgent) {
        beginGenie.current(agents.findIndex(agent=>agent.sprite===clickedAgent));
        return;
      }
      const point = ray.ray.intersectPlane(plane,new THREE.Vector3());
      if(point && walkable(point.x,point.z,obstacles)) destination=point;
    };
    renderer.domElement.addEventListener('pointerdown',down);
    renderer.domElement.addEventListener('pointerup',up);
    const resize = () => {
      const w=host.clientWidth,h=host.clientHeight;
      if(!w||!h)return;
      const aspect=w/h, size=Math.max(25,28/aspect);
      Object.assign(camera,{left:-size*aspect,right:size*aspect,top:size,bottom:-size});
      camera.updateProjectionMatrix(); renderer.setSize(w,h);
    };
    const observer=new ResizeObserver(resize); observer.observe(host); resize();
    const clock=new THREE.Clock();
    const motion=new THREE.Vector3(), forward=new THREE.Vector3(), right=new THREE.Vector3();
    let frame=0, frames=0, started=performance.now();
    function tick() {
      const dt=Math.min(clock.getDelta(),.05);
      const currentGenie=genieRef.current;
      if(currentGenie.phase!==previousPhase) {
        if(currentGenie.phase==='IN'||currentGenie.phase==='OUT') {
          transitionTime=0;
          if(currentGenie.phase==='IN') {
            cameraTransitionStartPosition.copy(cameraHomePosition);
            cameraTransitionStartTarget.copy(cameraHomeTarget);
            cameraTransitionStartZoom=cameraHomeZoom;
          } else {
            cameraTransitionStartPosition.copy(camera.position);
            cameraTransitionStartTarget.copy(controls.target);
            cameraTransitionStartZoom=camera.zoom;
          }
        }
        previousPhase=currentGenie.phase;
      }
      controls.enabled=currentGenie.phase==='IDLE';
      controls.enableDamping=currentGenie.phase==='IDLE';
      motion.set(0,0,0);
      camera.getWorldDirection(forward); forward.y=0; forward.normalize();
      right.crossVectors(forward,new THREE.Vector3(0,1,0));
      if(keys.has('w')||keys.has('arrowup')) motion.add(forward);
      if(keys.has('s')||keys.has('arrowdown')) motion.sub(forward);
      if(keys.has('d')||keys.has('arrowright')) motion.add(right);
      if(keys.has('a')||keys.has('arrowleft')) motion.sub(right);
      if(destination && currentGenie.phase==='IDLE') {
        motion.set(destination.x-player.position.x,0,destination.z-player.position.z);
        if(motion.length()<.18) {destination=null; motion.set(0,0,0);}
      }
      motion.normalize().multiplyScalar(dt*6*(speedBoostRemaining>0?speedMultiplier:1));
      const {x,z}=player.position;
      if(currentGenie.phase==='IDLE' && walkable(x+motion.x,z,obstacles)) player.position.x+=motion.x;
      if(currentGenie.phase==='IDLE' && walkable(player.position.x,z+motion.z,obstacles)) player.position.z+=motion.z;
      if(currentGenie.phase!=='IDLE') {keys.clear();destination=null;}
      if(destination && player.position.x===x && player.position.z===z) destination=null;
      shadow.position.x=player.position.x; shadow.position.z=player.position.z;
      const elapsed=clock.elapsedTime;
      sea.position.y=-.55+Math.sin(elapsed*.7)*.025;
      auraRing.position.x=player.position.x;
      auraRing.position.z=player.position.z;
      auraLight.position.x=player.position.x;
      auraLight.position.z=player.position.z;
      spawnedProps.forEach(prop=>prop.rotation.y+=dt);
      if(auraRemaining>0) {
        auraRemaining=Math.max(0,auraRemaining-dt);
        if(auraRemaining===0) setAura(false);
      }
      if(timeShiftRemaining>0) {
        timeShiftRemaining=Math.max(0,timeShiftRemaining-dt);
        if(timeShiftRemaining===0) setNight(false);
      }
      if(rain.visible) {
        const positions=rainGeometry.attributes.position.array as Float32Array;
        for(let i=0;i<rainCount;i++) {
          positions[i*3+1]-=dt*7;
          if(positions[i*3+1]<-.5) {
            positions[i*3]=player.position.x+(Math.random()-.5)*40;
            positions[i*3+1]=12+Math.random()*5;
            positions[i*3+2]=player.position.z+(Math.random()-.5)*40;
          }
        }
        rainGeometry.attributes.position.needsUpdate=true;
      }
      if(speedBoostRemaining>0 && currentGenie.phase==='IDLE') {
        speedBoostRemaining=Math.max(0,speedBoostRemaining-dt);
        if(speedBoostRemaining===0) {
          speedMultiplier=1;
          setSpeedBoostActive(false);
        }
      }
      agents.forEach((agent,i)=>{
        const phase=elapsed*.22+agent.phase;
        const radius=.55+(i%2)*.25;
        agent.sprite.position.x=agent.origin.x+Math.cos(phase)*radius;
        agent.sprite.position.z=agent.origin.z+Math.sin(phase*.8)*radius;
        agent.sprite.position.y=1.05+Math.sin(elapsed*2+agent.phase)*.04;
        agent.portraitSprite.position.copy(agent.sprite.position);
        agent.photorealSprite.position.copy(agent.sprite.position);
        agent.status.position.x=agent.sprite.position.x;
        agent.status.position.z=agent.sprite.position.z;
        agent.status.position.y=2.15+Math.sin(elapsed*2+agent.phase)*.04;
      });
      if(activeAgentIndex>=0) {
        const selected=agents[activeAgentIndex];
        const entering=currentGenie.phase==='IN';
        const leaving=currentGenie.phase==='OUT';
        const inDialogue=currentGenie.phase==='WISH';
        if((entering||inDialogue) && selected.photorealTexture) {
          selected.portraitBlend=Math.min(1,selected.portraitBlend+dt/.6);
        }
        if(entering||leaving) {
          transitionTime=Math.min(1,transitionTime+dt/1.1);
          const eased=transitionTime*transitionTime*(3-2*transitionTime);
          const target=entering?selected.sprite.position:cameraHomeTarget;
          if(entering) {
            const closePosition=target.clone().add(cameraHomePosition.clone().sub(cameraHomeTarget).multiplyScalar(.34));
            camera.position.lerpVectors(cameraTransitionStartPosition,closePosition,eased);
            controls.target.lerpVectors(cameraTransitionStartTarget,target,eased);
            camera.zoom=THREE.MathUtils.lerp(cameraTransitionStartZoom,cameraHomeZoom*12,eased);
            selected.sprite.material.opacity=1-eased;
            selected.portraitSprite.material.opacity=eased*(1-selected.portraitBlend);
            selected.photorealSprite.material.opacity=eased*selected.portraitBlend;
          } else {
            camera.position.lerpVectors(cameraTransitionStartPosition,cameraHomePosition,eased);
            controls.target.lerpVectors(cameraTransitionStartTarget,cameraHomeTarget,eased);
            camera.zoom=THREE.MathUtils.lerp(cameraTransitionStartZoom,cameraHomeZoom,eased);
            selected.sprite.material.opacity=eased;
            selected.portraitSprite.material.opacity=(1-eased)*(1-selected.portraitBlend);
            selected.photorealSprite.material.opacity=(1-eased)*selected.portraitBlend;
          }
          camera.updateProjectionMatrix();
          if(transitionTime>=1) {
            if(entering) changeGenie({ ...genieRef.current,phase:'WISH' });
            else {
              selected.portraitSprite.material.opacity=0;
              selected.photorealSprite.material.opacity=0;
              selected.sprite.material.opacity=1;
              activeAgentIndex=-1;
              changeGenie({phase:'IDLE',agentId:'',agent:'',left:0});
              void onGenieHold?.(false).catch(holdError=>{
                console.error('Genie GPU hold release failed:',holdError);
                setError('Genie Mode ended, but the GPU hold could not be released yet.');
              });
            }
          }
        } else if(currentGenie.phase==='WISH') {
          selected.sprite.material.opacity=0;
          selected.portraitSprite.material.opacity=1-selected.portraitBlend;
          selected.photorealSprite.material.opacity=selected.portraitBlend;
          const lookAt=selected.sprite.position.clone();
          controls.target.lerp(lookAt,.12);
          const offset=cameraHomePosition.clone().sub(cameraHomeTarget).multiplyScalar(.34);
          camera.position.lerp(lookAt.clone().add(offset),.12);
        }
      }
      controls.update(); renderer.render(scene,camera);
      frames++;
      const now=performance.now();
      if(now-started>=1000) {
        setStats(Math.round(frames*1000/(now-started))+' FPS · '+renderer.info.render.calls+' draws · '+renderer.info.render.triangles.toLocaleString()+' tris');
        started=now;frames=0;
      }
      frame=requestAnimationFrame(tick);
    }
    tick();
    return () => {
      void onGenieHold?.(false).catch(holdError=>console.error('Genie GPU hold cleanup failed:',holdError));
      cancelAnimationFrame(frame); observer.disconnect(); controls.dispose();
      host.removeEventListener('keydown',keydown); host.removeEventListener('blur',clear);
      window.removeEventListener('keyup',keyup); window.removeEventListener('blur',clear);
      scene.traverse(object=>{
        if(object instanceof THREE.Mesh || object instanceof THREE.Points) {
          object.geometry.dispose();
          (object.material as THREE.Material).dispose();
        }
      });
      player.material.dispose();spriteTexture.dispose();sun.shadow.dispose();renderer.dispose();renderer.domElement.remove();
      agents.forEach(agent=>{
        agent.sprite.material.dispose();
        agent.portraitSprite.material.dispose();
        agent.photorealSprite.material.dispose();
        agent.photorealTexture?.dispose();
        agent.texture.dispose();
        agent.portraitTexture.dispose();
      });
      beginGenie.current=()=>{};
      dispatchEffect.current=()=>{};
      disposed=true;

    };
  },[]);
  return <div style={{height:'100%',minHeight:360,display:'flex',flexDirection:'column',gap:8}}>
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8}}>
      <div><strong>Agent Island</strong><div style={{fontSize:11}}>Explore the coastal village</div></div>
      <button onClick={()=>reset.current()} disabled={genie.phase!=='IDLE'}>Reset camera</button>
    </div>
    <div ref={mount} tabIndex={0} aria-label="Island scene, click to focus and move" style={{flex:1,minHeight:280,overflow:'hidden',borderRadius:12,background:'#75cad7',position:'relative'}}>
      {error && <p role="alert">{error}</p>}
      {genie.phase==='WISH' && <section aria-label={`${genie.agent} genie dialogue`} style={{position:'absolute',left:'50%',bottom:14,transform:'translateX(-50%)',width:'min(440px,calc(100% - 24px))',padding:16,borderRadius:14,background:'rgba(18,30,42,.94)',color:'#fff',boxShadow:'0 8px 32px #0008'}}>
        <strong>{genie.agent}</strong>
        <p style={{margin:'8px 0'}}>{reply || (genie.left===3?'I have three wishes for you. What is your first wish?':`What is your next wish? You have ${genie.left} ${genie.left===1?'wish':'wishes'} remaining.`)}</p>
        <form onSubmit={submitWish} style={{display:'flex',gap:8}}>
          <input autoFocus disabled={validating} value={wish} onChange={event=>setWish(event.target.value)} aria-label="Your wish" placeholder="Tell me your wish…" style={{flex:1,minWidth:0,padding:'9px 10px',borderRadius:8,border:'1px solid #718398',background:'#263a4b',color:'#fff'}} />
          <button type="submit" disabled={validating} style={{padding:'8px 12px',borderRadius:8,border:0,cursor:validating?'wait':'pointer'}}>{validating?'Validating…':'Wish'}</button>
        </form>
        <small style={{display:'block',marginTop:8,opacity:.75}}>{genie.left} {genie.left===1?'wish':'wishes'} remaining · No extra wishes</small>
        {undoCount>0 && <button type="button" disabled={validating} onClick={()=>void undoLatest()} style={{marginTop:8}}>Undo newest effect</button>}
      </section>}
    </div>
    <div style={{display:'flex',justifyContent:'space-between',flexWrap:'wrap',gap:6,fontSize:11}}>
      <span>Click an agent to enter Genie Mode · Click land to move · WASD / arrows · Drag to orbit · Scroll to zoom{speedBoostActive?' · Speed boost active':''}</span><span aria-label="Render performance">{stats}</span>
    </div>
  </div>;
}


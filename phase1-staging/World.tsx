import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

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

export function World() {
  const mount = useRef<HTMLDivElement>(null);
  const reset = useRef<() => void>(() => {});
  const [stats, setStats] = useState('Measuring…');
  const [error, setError] = useState('');
  useEffect(() => {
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
    scene.add(new THREE.HemisphereLight('#ffd6a8','#355f78', 2.4));
    const sun = new THREE.DirectionalLight('#ffcf91', 3.2);
    sun.position.set(-25,45,20);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024,1024);
    Object.assign(sun.shadow.camera,{left:-28,right:28,top:28,bottom:-28,far:100});
    sun.shadow.bias = -.0005;
    scene.add(sun);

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
      {x:-12,z:5,color:'#63a6ff',light:'#70aaff',phase:.2},
      {x:-5,z:13,color:'#ef718c',light:'#ff8da7',phase:1.4},
      {x:8,z:8,color:'#52c7a4',light:'#74e3b9',phase:2.6},
      {x:13,z:-5,color:'#d89af5',light:'#ecaaff',phase:3.8},
    ];
    const agents = agentSpecs.map(({x,z,color,light,phase}) => {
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
      const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,alphaTest:.5}));
      sprite.scale.set(1.7,1.7,1); sprite.position.set(x,1.05,z); scene.add(sprite);
      const status=new THREE.Mesh(
        new THREE.SphereGeometry(.16,8,6),
        new THREE.MeshStandardMaterial({color:light,emissive:light,emissiveIntensity:2.2})
      );
      status.position.set(x,2.15,z); scene.add(status);
      return {sprite,status,texture,origin:new THREE.Vector3(x,1.05,z),phase};
    });
    const shadow=mesh(new THREE.CircleGeometry(.55,16),material('#42794f'),0,.14,10);
    shadow.rotation.x=-Math.PI/2; shadow.castShadow=false;
    const keys = new Set<string>();
    let destination: THREE.Vector3 | null = null;
    const keydown = (event: KeyboardEvent) => {
      if (['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(event.key.toLowerCase())) {
        event.preventDefault(); keys.add(event.key.toLowerCase()); destination=null;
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
      const rect=renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1),camera);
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
      motion.set(0,0,0);
      camera.getWorldDirection(forward); forward.y=0; forward.normalize();
      right.crossVectors(forward,new THREE.Vector3(0,1,0));
      if(keys.has('w')||keys.has('arrowup')) motion.add(forward);
      if(keys.has('s')||keys.has('arrowdown')) motion.sub(forward);
      if(keys.has('d')||keys.has('arrowright')) motion.add(right);
      if(keys.has('a')||keys.has('arrowleft')) motion.sub(right);
      if(destination) {
        motion.set(destination.x-player.position.x,0,destination.z-player.position.z);
        if(motion.length()<.18) {destination=null; motion.set(0,0,0);}
      }
      motion.normalize().multiplyScalar(dt*6);
      const {x,z}=player.position;
      if(walkable(x+motion.x,z,obstacles)) player.position.x+=motion.x;
      if(walkable(player.position.x,z+motion.z,obstacles)) player.position.z+=motion.z;
      if(destination && player.position.x===x && player.position.z===z) destination=null;
      shadow.position.x=player.position.x; shadow.position.z=player.position.z;
      const elapsed=clock.elapsedTime;
      sea.position.y=-.55+Math.sin(elapsed*.7)*.025;
      agents.forEach((agent,i)=>{
        const phase=elapsed*.22+agent.phase;
        const radius=.55+(i%2)*.25;
        agent.sprite.position.x=agent.origin.x+Math.cos(phase)*radius;
        agent.sprite.position.z=agent.origin.z+Math.sin(phase*.8)*radius;
        agent.sprite.position.y=1.05+Math.sin(elapsed*2+agent.phase)*.04;
        agent.status.position.x=agent.sprite.position.x;
        agent.status.position.z=agent.sprite.position.z;
        agent.status.position.y=2.15+Math.sin(elapsed*2+agent.phase)*.04;
      });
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
      cancelAnimationFrame(frame); observer.disconnect(); controls.dispose();
      host.removeEventListener('keydown',keydown); host.removeEventListener('blur',clear);
      window.removeEventListener('keyup',keyup); window.removeEventListener('blur',clear);
      scene.traverse(object=>{if(object instanceof THREE.Mesh){object.geometry.dispose();(object.material as THREE.Material).dispose();}});
      player.material.dispose();spriteTexture.dispose();sun.shadow.dispose();renderer.dispose();renderer.domElement.remove();
      agents.forEach(agent=>{agent.sprite.material.dispose();agent.texture.dispose();});

    };
  },[]);
  return <div style={{height:'100%',minHeight:360,display:'flex',flexDirection:'column',gap:8}}>
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8}}>
      <div><strong>Agent Island</strong><div style={{fontSize:11}}>Explore the coastal village</div></div>
      <button onClick={()=>reset.current()}>Reset camera</button>
    </div>
    <div ref={mount} tabIndex={0} aria-label="Island scene, click to focus and move" style={{flex:1,minHeight:280,overflow:'hidden',borderRadius:12,background:'#75cad7',position:'relative'}}>
      {error && <p role="alert">{error}</p>}
    </div>
    <div style={{display:'flex',justifyContent:'space-between',flexWrap:'wrap',gap:6,fontSize:11}}>
      <span>Click land to move · WASD / arrows · Drag to orbit · Scroll to zoom</span><span aria-label="Render performance">{stats}</span>
    </div>
  </div>;
}


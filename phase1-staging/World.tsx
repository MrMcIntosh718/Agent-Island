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
    scene.background = new THREE.Color('#75cad7');
    scene.fog = new THREE.Fog('#75cad7', 75, 145);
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
    scene.add(new THREE.HemisphereLight('#fff4ce','#368e91', 2.4));
    const sun = new THREE.DirectionalLight('#fff0c8', 3);
    sun.position.set(-25,45,20);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024,1024);
    Object.assign(sun.shadow.camera,{left:-28,right:28,top:28,bottom:-28,far:100});
    sun.shadow.bias = -.0005;
    scene.add(sun);

    const material = (color: string) => new THREE.MeshStandardMaterial({color,roughness:.85});
    const sand = material('#efd09a'), grass = material('#65a65a'), rock = material('#537562');
    const gold = material('#e8b658'), black = material('#202b35'), wood = material('#94603e');
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(260,260),material('#139cba'));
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
    mesh(box,black,0,1.6,-6,7,3.2,6);
    mesh(new THREE.ConeGeometry(1,1,4),black,0,4.6,-6,5,3,5).rotation.y=Math.PI/4;
    mesh(box,gold,0,3.25,-6,7.15,.16,6.15);
    for (const x of [-2.6,-1.3,1.3,2.6]) mesh(box,gold,x,1.5,-2.9,.22,2.8,.23);
    mesh(box,wood,0,.2,-2.4,2,.4,1.3);
    const cottage = material('#f5dbc4'), roof = material('#b75a42');
    for (const x of [-11,11]) {
      mesh(box,cottage,x,1,-7,3.6,2,3.4);
      mesh(new THREE.ConeGeometry(1,1,4),roof,x,2.7,-7,2.8,1.5,2.8).rotation.y=Math.PI/4;
      mesh(box,wood,x,.65,-5.25,.7,1.3,.1);
    }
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


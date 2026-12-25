import * as T from 'three';

// The ocean plane doubles as the far backdrop for the orthographic camera.
export function lagoon() {
  return new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, day: { value: 1 } },
    vertexShader: `
      varying vec3 world;
      void main(){
        world = (modelMatrix * vec4(position,1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
      }`,
    fragmentShader: `
      varying vec3 world;
      uniform float time, day;
      float hash(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p){
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        vec2 p=world.xz;
        vec2 right=normalize(vec2(viewMatrix[0].x,viewMatrix[2].x));
        float x=dot(p,right), d=dot(p,vec2(right.y,-right.x));
        float h=d-24.;
        float light=exp(-.014*pow(abs(x+18.),2.));
        float r=length(p/vec2(1.112,1.));
        float n=noise(p*1.7+time*.12);
        float w=noise(vec2(x*1.6,d*6.+time*.45)+n*2.);
        float fine=noise(vec2(x*4.,d*15.-time*.65)+w);
        float sparkle=smoothstep(.67,.98,w*.7+fine*.3);
        vec3 water=mix(vec3(.018,.21,.28),vec3(.07,.62,.54),1.-smoothstep(22.,30.,r+n*2.));
        water*=.65+.6*w+.25*fine;
        water=mix(water,vec3(.38,.54,.65),smoothstep(-10.,25.,d)*.85);
        water+=vec3(.98,.57,.25)*light*(.16+smoothstep(-14.,22.,d)*.8);
        water+=vec3(1.,.91,.71)*sparkle*(.46+light*3.);
        float shore=r-.42*n-.15*w-22.55;
        water+=vec3(1.,.92,.75)*(1.-smoothstep(.0,.23,abs(shore-.24*sin(time+n*4.))))*.9;
        float clouds=noise(vec2(x*.23,h*.27))*.7+noise(vec2(x*.45,h*.56))*.3;
        vec3 sky=mix(vec3(1.,.74,.52),vec3(.59,.66,.83),smoothstep(0.,18.,h));
        sky+=light*vec3(.6,.46,.18);
        sky=mix(sky,vec3(.61,.53,.57)+clouds*.22,smoothstep(.52,.74,clouds)*.82);
        float peak=8.*exp(-.064*pow(abs(x+12.),2.))+4.*exp(-.029*pow(abs(x-19.),2.));
        peak+=noise(vec2(x*.4,0.))*1.6+noise(vec2(x*1.5,0.))*.48;
        sky=mix(sky,vec3(.23,.24,.29)+.21*clouds+.16*light+.06*noise(vec2(x*1.7+h*.3,h*.22)),1.-smoothstep(peak-.35,peak+.35,h));
        vec3 col=mix(water,sky,smoothstep(-.15,.25,h));
        gl_FragColor=vec4(col*mix(vec3(.045,.077,.18),vec3(1.),day),1.);
        #include <colorspace_fragment>
      }`,
  });
}

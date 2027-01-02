// RC1's six finishes, evaluated in camera space. The light bands follow the
// enamel as the camera turns, with a cooler rim on the dark journal.
const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
uniform vec2 viewport, center, angles;
uniform float scale, joint, flag, progress;
uniform bool night;
uniform int finish;
uniform vec3 pivot;
uniform vec3 paper, rightEdge, downEdge;
out vec4 tint;

vec3 rx(vec3 p,float a) { return vec3(p.x,mat2(cos(a),sin(a),-sin(a),cos(a))*p.yz); }
vec3 rotate(vec3 p) {
  p.xz=mat2(cos(angles.x),-sin(angles.x),sin(angles.x),cos(angles.x))*p.xz;
  return rx(p,angles.y);
}
float band(float d,float w) { return exp(-d*d/(w*w)); }

vec3 shade(vec3 n,vec3 p) {
  vec3 r=2.*n.z*n-vec3(0,0,1);
  float key=dot(n,vec3(-.51,.76,.4)), fill=dot(n,vec3(.71,.62,-.32));
  float rim=pow(max(0.,1.-abs(n.z)),3.6);
  float sky=smoothstep(-.1,.95,r.y);
  float strip=band(r.y-.62-.085*r.x,.085)*smoothstep(-.5,.2,r.z);
  float windowLight=band(r.y-.6,.37)*smoothstep(-.82,.2,r.z);
  float side=band(r.x+.83,.105)*smoothstep(-.64,.24,r.y);
  float bounce=band(r.y+.63,.235);
  float edge=band(r.z+.73,.075)*smoothstep(-.8,.32,r.y);
  float paint=.60+.255*max(0.,key)+.24*max(0.,fill)+.14*n.y+.11*max(0.,n.z);
  vec3 light=night?vec3(211,223,249):vec3(249,242,234);
  vec3 env=light*(windowLight*.23+strip*.235+sky*.08+side*.11)
    +vec3(239,228,212)*(bounce*.052+rim*.27)+vec3(244,245,255)*edge*.23;
  if(night){paint*=.845;env+=vec3(216,225,245)*(.25*band(r.z+.91,.10)+.1*sky);}
  float v=clamp((p.z+1.35)/2.70,0.,1.);
  if(finish==1) return (vec3(78,16,16)*paint+env*.10)*(.19+.52*v*v*v);
  if(finish==2) return vec3(24,22,22)*paint+env*.27;
  if(finish==3||finish==5){
    float brush=.48+.32*sin(6.*r.y+1.2*r.x+.38)+.09*cos(16.*r.y)+.08*r.x;
    return (vec3(44,44,46)+vec3(156,157,158)*brush+env*.84+vec3(26,6,3)*bounce)*(finish==5?.52:1.);
  }
  float ao=1.;
  if(finish==0 && pivot.y==0.){
    ao=1.045-.15*pow(1.-v,4.)-.05*v-.14*pow(abs(2.*v-1.),12.)-.14*smoothstep(.62,.93,-p.y);
    if(p.x>.79){
      vec3 d=rx(p-vec3(.86,-.30,1.03),-flag);
      ao*=1.-.38*band(d.z,.118)*smoothstep(-.15,0.,d.y)*smoothstep(-2.14,-1.90,-d.y)
            -.35*band(d.z,.2)*band(d.y,.23);
    }
  }
  if(finish==0 && pivot.y<-.8){
    float radius=clamp(max(length(vec2(p.x,max(p.y-.17,0.)))/.81,-p.y/.91),0.,1.);
    ao=(.97-.18*pow(radius,10.)-.07*band(radius-.85,.032))*(1.-.28*band(p.x,.15)*band(p.y-.69,.37));
  }
  return ((finish==4?vec3(249,54,44):vec3(212,32,31))*paint+env*.9+vec3(8,5,6))*ao;
}

void main(){
  vec3 q;
  if(finish<0){
    // Clear the pixels in front of the liner, but keep the nearer door
    // and walls. The real DOM paper shows through this depth-tested window.
    vec2 corner=vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.;
    q=paper+rightEdge*corner.x+downEdge*corner.y;
    float shadeAmount=(.77-.64*smoothstep(.2,1.,corner.y*.5+.5+progress*.8))*(1.-progress);
    tint=vec4(0.,0.,0.,shadeAmount);
  } else {
    vec3 p=rx(position,joint)+pivot;
    q=scale*rotate(p);
    q.xy=center+q.xy*vec2(1,-1);
    tint=vec4(shade(normalize(rotate(rx(normal,joint))),p)/255.,1.);
  }
  gl_Position=vec4((2.*q.xy/viewport-1.)*vec2(1,-1),-q.z/2048.,1.);
}`;

const fragment = `#version 300 es
precision highp float;
in vec4 tint;
out vec4 pixel;
void main(){ pixel=tint; }`;

type Mesh = { primitives: { attributes: { POSITION: number; NORMAL: number }; indices: number; material: number }[] };
type Model = {
  nodes: { mesh?: number; translation: number[] }[];
  meshes: Mesh[];
  accessors: { bufferView: number; count: number; componentType: number }[];
  bufferViews: { byteOffset: number }[];
};

// Only the locked, self-contained RC1 mesh is supported. Positions and normals
// are packed float triples, indices are uint16. motion.json supplies both joints.
export function renderer(gl: WebGL2RenderingContext, bytes: ArrayBuffer, dark: boolean) {
  const header = new DataView(bytes);
  if (header.getUint32(0,true) !== 0x46546c67 || header.getUint32(8,true) !== bytes.byteLength) throw Error();
  const length = header.getUint32(12,true);
  const model: Model = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,length)));
  const binary = new Uint8Array(bytes,28+length);
  const program = gl.createProgram()!;
  for (const [kind, source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error("Mailbox shader unavailable");
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
  const buffer = (target: number) => {
    const handle = gl.createBuffer();
    gl.bindBuffer(target,handle);
    gl.bufferData(target,binary,gl.STATIC_DRAW);
    return handle;
  };
  buffer(gl.ARRAY_BUFFER);
  const indices = buffer(gl.ELEMENT_ARRAY_BUFFER);
  const offset = (index: number, type: number) => {
    const accessor = model.accessors[index];
    if (accessor.componentType !== type) throw Error("Unsupported mailbox mesh");
    return model.bufferViews[accessor.bufferView].byteOffset;
  };
  const draws = model.nodes.flatMap(node => node.mesh === undefined ? [] :
    model.meshes[node.mesh].primitives.map(({attributes,indices: index,material}) => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices);
      [attributes.POSITION,attributes.NORMAL].forEach((id, location) => {
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location,3,gl.FLOAT,false,0,offset(id,gl.FLOAT));
      });
      return { vao, material, pivot: node.translation, joint: node.mesh!, count: model.accessors[index].count,
        start: offset(index,gl.UNSIGNED_SHORT) };
    }));
  const uniform = (key: string) => gl.getUniformLocation(program,key);
  const center = uniform("center"), angles = uniform("angles"), scale = uniform("scale");
  const joint = uniform("joint"), flag = uniform("flag"), pivot = uniform("pivot"), finish = uniform("finish");
  const progress = uniform("progress");
  const paper = ["paper","rightEdge","downEdge"].map(uniform);
  gl.uniform1i(uniform("night"),Number(dark));
  gl.uniform2f(uniform("viewport"),gl.canvas.width,gl.canvas.height);
  return (root: number[], joints: number[], sheet: number[] | null, release: number) => {
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform2f(center,root[0],root[1]);
    gl.uniform2f(angles,root[3],root[4]);
    gl.uniform1f(scale,root[2]);
    gl.uniform1f(flag,joints[1]);
    for (const part of draws) {
      gl.bindVertexArray(part.vao);
      gl.uniform3fv(pivot,part.pivot);
      gl.uniform1i(finish,part.material);
      gl.uniform1f(joint,joints[part.joint-1] ?? 0);
      gl.drawElements(gl.TRIANGLES,part.count,gl.UNSIGNED_SHORT,part.start);
    }
    gl.bindVertexArray(null);
    if (!sheet) return;
    gl.uniform1f(progress,release);
    gl.uniform1i(finish,-1);
    paper.forEach((u,i)=>gl.uniform3fv(u,sheet,i*3,3));
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  };
}

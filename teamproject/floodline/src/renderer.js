
function createRenderer(canvas, ash) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: false });
  if (!gl) throw new Error('This browser could not start WebGL.');
  const weather = ash.getContext('2d');
  const shader = (type, src) => {
    const value = gl.createShader(type);
    gl.shaderSource(value, src);
    gl.compileShader(value);
    if (!gl.getShaderParameter(value, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(value));
    }
    return value;
  };

  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER, `
    attribute vec3 position, normal, rgb;
    attribute float material;
    uniform mat4 view, projection;
    uniform vec3 offset;
    varying vec3 world, surface, tint;
    varying float kind;
    void main() {
      world = position + offset;
      surface = normal;
      tint = rgb;
      kind = material;
      gl_Position = projection * view * vec4(world, 1.);
    }
  `));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `
    precision highp float;
    uniform vec3 eye, player, tramLight;
    uniform float time;
    varying vec3 world, surface, tint;
    varying float kind;

    float noise(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }

    void main() {
      float dist = distance(eye, world);
      vec3 n = normalize(surface);
      float grain = noise(world.xz * 75. + world.y * 48.) - .5;
      vec3 sky = mix(vec3(.105,.171,.221), vec3(.35,.43,.45), clamp((world.y-4.)/32.,0.,1.));
      float fog = 1.-exp(-dist*.013 - dist*dist*.000065);
      float direct = max(0., dot(n, normalize(vec3(-.47,.83,-.23))));
      float ambient = .61 + max(n.y,0.) * .12;
      float tram = exp(-distance(world, tramLight) * .44);
      float street = exp(-abs(world.x - 4.) * .11 - abs(world.z + 15.) * .045);
      float crane = exp(-abs(world.x)*.20-abs(world.z+38.)*.18)*exp(-abs(world.y-8.)*.29);
      vec3 light = vec3(.78,.88,1.)*(ambient+direct*.32) + vec3(.70,.37,.06)*crane*.38
        + vec3(1.,.50,.19)*tram*.59 + vec3(.10,.31,.39)*street*.31;
      vec3 c = tint * light;
      if (kind > .5 && kind < 1.5) {
        c = tint * (1.03 + .05 * sin(time * 3. + world.x));
      } else if (kind > 1.5) {
        vec2 p = world.xz;
        float ripples = sin(p.x*1.75+p.y*.66+time*2.1 + sin(p.y*.75-time))
          + sin(p.y*3.6-p.x*.47-time*3.)*.46
          + sin(p.x*4.2+p.y*2.4+time*4.)*.19;
        float fresnel = pow(1.-abs(normalize(eye-world).y), 3.);
        float reflection = exp(-abs(p.x+3.+ripples*.32)*.10-abs(p.y+16.)*.024);
        float bands = pow(max(0., sin(p.y*11.+ripples*2.)), 5.);
        c = vec3(.035,.105,.14) + fresnel*vec3(.065,.13,.17)
          + vec3(.23,.23,.15)*reflection*bands*.28 + ripples*.013;
      } else {
        float shadow = exp(-dot(world.xz-player.xz-.17,world.xz-player.xz-.17)*4.6);
        c *= 1.-shadow*.48*max(n.y,0.)*exp(-abs(world.y-player.y)*2.8);
        c *= 1. + grain*.10;
      }
      gl_FragColor = vec4(mix(c, sky, min(.96,fog)),1.);
    }
  `));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const attributes = Object.fromEntries(['position','normal','rgb','material'].map(n => [n, gl.getAttribLocation(program,n)]));
  const uniforms = Object.fromEntries(['view','projection','offset','eye','player','time','tramLight'].map(n => [n, gl.getUniformLocation(program,n)]));
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.clearColor(.20,.28,.335,1);

  const colors = {};
  function color(hex) {
    if (!colors[hex]) {
      const c = parseInt(hex, 16);
      colors[hex] = [((c >> 16)&255)/255, ((c >> 8)&255)/255, (c&255)/255];
    }
    return colors[hex];
  }

  // Each face is counterclockwise when viewed from outside.
  const cubeFaces = [
    [[0,1,3,2], [0,0,-1]], [[4,6,7,5], [0,0,1]],
    [[0,4,5,1], [0,-1,0]], [[2,3,7,6], [0,1,0]],
    [[0,2,6,4], [-1,0,0]], [[1,5,7,3], [1,0,0]]
  ];

  function box(mesh, x, y, z, width, height, depth, hex, kind = 0, transform = null) {
    const rgb = color(hex);
    const points = [
      [-1,-1,-1], [1,-1,-1], [-1,1,-1], [1,1,-1],
      [-1,-1,1], [1,-1,1], [-1,1,1], [1,1,1]
    ].map(([a,b,c]) => {
      const point = [x+a*width/2, y+b*height/2, z+c*depth/2];
      return transform ? transform(point) : point;
    });
    for (const [ids, normal] of cubeFaces) {
      const n = transform ? transform(normal, true) : normal;
      for (const i of [0,2,1,0,3,2]) mesh.push(...points[ids[i]], ...n, ...rgb, kind);
    }
  }

  function beveledBox(mesh, x, y, z, width, height, depth, hex, radius, transform) {
    const rgb = color(hex);
    const half = [width/2, height/2, depth/2];
    const inset = half.map(w => w-radius);
    const corners = [
      [-1,-1,-1], [1,-1,-1], [-1,1,-1], [1,1,-1],
      [-1,-1,1], [1,-1,1], [-1,1,1], [1,1,1]
    ];
    for (const [ids, n] of cubeFaces) {
      const [a,b,,d] = ids.map(id=>corners[id]);
      const axisU = a.findIndex((value,index)=>value!==b[index]);
      const axisV = a.findIndex((value,index)=>value!==d[index]);
      const grid = (axis, flip) => [-half[axis],-inset[axis],inset[axis],half[axis]]
        .map(value=>value*flip);
      const us = grid(axisU,b[axisU]);
      const vs = grid(axisV,d[axisV]);
      const face = [];
      for (const v of vs) for (const u of us) {
        const q = a.map((sign,index)=>sign*half[index]);
        q[axisU] = u;
        q[axisV] = v;
        const core = q.map((value,index)=>clamp(value,-inset[index],inset[index]));
        const direction = normalize(q.map((value,index)=>value-core[index]));
        const point = core.map((value,index)=>value+direction[index]*radius+[x,y,z][index]);
        face.push([...transform(point),...transform(direction,true),...rgb,0]);
      }
      for (let j=0;j<3;j++) for (let i=0;i<3;i++) {
        const k=j*4+i;
        for (const at of [k,k+5,k+1,k,k+4,k+5]) mesh.push(...face[at]);
      }
    }
  }

  function layout(mesh) {
    const buffer = gl.createBuffer();
    upload(buffer, mesh, gl.STATIC_DRAW);
    return { buffer, size: mesh.length / 10 };
  }
  function upload(buffer, mesh, mode) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh), mode);
  }
  function draw(batch, x = 0, y = 0, z = 0) {
    gl.bindBuffer(gl.ARRAY_BUFFER, batch.buffer);
    let offset = 0;
    for (const name of ['position','normal','rgb','material']) {
      const size = name === 'material' ? 1 : 3;
      gl.enableVertexAttribArray(attributes[name]);
      gl.vertexAttribPointer(attributes[name], size, gl.FLOAT, false, 40, offset);
      offset += size * 4;
    }
    gl.uniform3f(uniforms.offset, x, y, z);
    gl.drawArrays(gl.TRIANGLES, 0, batch.size);
  }

  let seed = 28371;
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const solid = [];
  const block = (...args) => box(solid, ...args);
  const { platforms, mix, clamp, TRAM, HOIST, waypoint, chapters } = Floodline;

  function building(x, z, w, d, h, tone, detail = true) {
    block(x, (h-1)/2, z, w, h+1, d, tone);
    block(x, h-.10, z, w+.20, .20, d+.19, '778086');
    const floors = Math.floor((h-.15)/2.25);
    const front = Math.max(2,Math.floor(w/1.55));
    for (let row=0; row<floors; row++) {
      const y = .95 + row*2.25;
      if (detail) block(x, y-.72, z, w+.09, .12, d+.09, '54636c');
      for (let i=0; i<front; i++) {
        const xx = x + ((i+.5)/front-.5)*w*.94;
        const lit = random() > .73;
        const shade = lit ? (random() > .50 ? 'bea078' : '75a5ac') : '152833';
        const fw = w/front*.60;
        block(xx,y,z+d/2+.018,fw,.86,.045,shade,Number(lit));
        if (detail) {
          block(xx,y-.39,z+d/2+.05,fw+.10,.07,.12,'61727a');
          block(xx,y,z+d/2+.048,.035,.86,.022,'566d75');
          block(xx,y,z-d/2-.018,fw,.86,.045,shade,Number(lit));
        }
      }
      const side = Math.max(1,Math.floor(d/2));
      for (let i=0; i<side; i++) {
        const zz = z + ((i+.5)/side-.5)*d*.95;
        const lit = random()>.80;
        const shade = lit?'aab19b':'202e3b';
        block(x+w/2+.013,y,zz,.036,.90,d/side*.55,shade,Number(lit));
        block(x-w/2-.013,y,zz,.036,.90,d/side*.55,shade,Number(lit));
      }
    }
    for (let i=0; i<2; i++) {
      block(x+(random()-.5)*w*.55,h+.26,z+(random()-.5)*d*.5,1+.65*random(),.52,1.3,'4c5e69');
    }
    if (h > 19) {
      block(x,h+1.6,z,.052,3.2,.052,'68838c');
      block(x,h+3.23,z,.15,.15,.15,'ff6554',1);
    }
  }

  for (let i=0; i<52; i++) {
    const tier = Math.floor(i/13);
    const zz = 20-(i%13)*10.4+(random()-.5)*3;
    const xx = (tier%2 ? 1 : -1) * (16+Math.floor(tier/2)*18+random()*5.3);
    const w = 4.7+random()*5.1;
    const h = 7+random()*(tier>1?31:20);
    building(xx, zz, w, 5.5+random()*4.4, h,
      ['41515b','596870','596167','6d6c68','4a5866'][i%5], tier<2);
  }
  for (let i=0;i<14;i++) {
    building((i-6.5)*7.8, -128-(i%4)*8, 5.3+random()*3.4, 6+random()*3,
      9+random()*29, '546775', false);
  }

  const cityBatch = layout(solid);
  solid.length = 0;
  const concrete = ['525c63','626d73','66696a','515b60','596971','5d6870','65787a','666c64','5a656a','596971','657075','66777b'];
  const roof = ['5b666b','6e777c','7c7e77','5b656b','555f5d','647068','6b7778','737a6a','5e6c73','69766f','6f7975','72827e'];
  for (let i=0;i<platforms.length;i++) {
    const s = platforms[i];
    const w = s.x2-s.x1, d = s.z2-s.z1;
    const x = (s.x1+s.x2)/2, z = (s.z1+s.z2)/2;
    if (['east','bridge','walkway'].includes(s.id)) {
      block(x,s.top-.15,z,w,.30,d,'63716f');
      for (let at=s.z1+.5; at<s.z2;at+=2.8) {
        for (const edge of [s.x1+.18,s.x2-.18]) {
          block(edge,s.top/2-.3,at,.13,s.top+.6,.13,'4c605e');
          block(edge,s.top+.38,at,.065,.76,.065,'9a9f83');
        }
      }
      block(s.x2-.12,s.top+.77,z,.075,.065,d,'919981');
      block(s.x2-.12,s.top+.4,z,.045,.045,d,'777e6d');
      for(let at=s.z1+.13; at<s.z2;at+=.43) block(x,s.top+.001,at,w-.10,.012,.014,'9c9c7b');
    } else {
      block(x,(s.top-.9)/2,z,w,s.top+.9,d,concrete[i]);
      block(x,s.top-.045,z,w+.05,.09,d+.04,roof[i]);
      for(let at=s.x1+.75;at<s.x2-.5;at+=1.85) {
        block(at,s.top-1.72,s.z2+.027,1.21,1.04,.055,'354851');
        block(at,s.top-2.28,s.z2+.047,1.27,.074,.12,'788080');
      }
      for(let at=s.z1+.5;at<s.z2-.35;at+=2.16) {
        block(s.x1-.026,s.top-1.52,at,.05,1.,1.32,'334951');
        block(s.x2+.026,s.top-1.52,at,.05,1.,1.32,'334951');
      }
      for(let at=s.z1+.29;at<s.z2;at+=1.7) block(x,s.top+.008,at,w-.1,.018,.035,'454f55');
    }
  }

  const stations = [[-5.3,3.1,9.4], [4.5,3.1,10.5], [-5,5.15,-4.4], [5.05,5.15,-3.5], [-6.5,5.35,-19.2], [-5.8,7.2,-31], [5.8,7.2,-30], [6.6,7.2,-55.8], [-4.65,9.2,-72.7]];
  for (const [x,y,z] of stations) {
    block(x,y+.42,z,1.1,.84,1.45,'848d8e');
    block(x,y+.87,z,1.2,.09,1.55,'9a9f96');
    for(let n=-4;n<=4;n++) block(x+n*.09,y+.46,z+.735,.036,.53,.024,'454f50');
    block(x,y+.96,z-.28,.45,.12,.45,'454d51');
  }
  for (const [x,y,z,w] of [[0,5.15,1,5.5], [0,7.2,-25,15.8], [-4.23,5.15,-12,4.1], [-4.4,5.35,-16,6.1], [0,7.2,-38,4.0], [0,7.2,-50,4.0], [-4.4,9.2,-77,6.4], [4.7,8.95,-74,5.2], [0,9.55,-80,13.6]]) {
    block(x,y-.027,z,w,.049,.20,'ceb173',1);
    block(x,y-.20,z+.035,w,.16,.13,'464638');
    for(let at=x-w/2+.12;at<x+w/2-.1;at+=.34) block(at,y-.17,z+.11,.15,.075,.025,'b4a265');
  }

  function signal(x,y,z,tint) {
    block(x+.27,y+.58,z,.084,1.16,.084,'556067');
    block(x+.27,y+1.27,z,.23,.26,.19,'303f47');
    block(x+.27,y+1.29,z+.106,.15,.12,.037,tint,1);
    block(x+.27,y+.05,z,.46,.10,.38,'546368');
  }
  signal(-.7,3.1,1.64,'ffd58b');
  signal(-4.3,5.15,-11.36,'ffc476');
  signal(5.7,5.20,-11.8,'83efdc');
  signal(-3.3,5.35,-24.4,'ffd58b');
  signal(4.1,5.20,-24.4,'9aefe0');

  for (const [x,y,z,tint] of [
    [-2.22,7.2,-37.75,'ffc678'],[2.22,7.2,-37.75,'ffc678'],
    [-2.22,7.2,-50.3,'95eada'],[2.22,7.2,-50.3,'95eada'],
    [4.5,7.23,-72.5,'7ee3d8'],[-4.2,9.2,-76.55,'ffd28c'],
    [4.6,8.95,-79.52,'a2f2dd']
  ]) signal(x,y,z,tint);

  function beam(mesh, a, b, width, tint) {
    const v = b.map((value,i) => value-a[i]);
    const length = Math.hypot(...v);
    const y = v.map(n => n/length);
    const axis = Math.abs(y[0])>.9 ? [0,0,1] : [1,0,0];
    const cross3 = (u,w) => [u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]];
    const right = cross3(y,axis);
    const magnitude = Math.hypot(...right);
    const x = right.map(n=>n/magnitude);
    const z = cross3(x,y);
    const mid = a.map((value,i) => (value+b[i])/2);
    box(mesh,0,0,0,width,length,width,tint,0,
      ([u,v,w],normal) => x.map((n,i) => n*u+y[i]*v+z[i]*w+(normal?0:mid[i])));
  }

  // The orange gantry spans the washout and makes the route readable from the market.
  const craneTint = 'ae7235';
  for (const dock of [-36.4,-51.8]) {
    for (const x of [-3.5,3.5]) {
      block(x,7.30,dock,1.18,.20,1.05,'454f4c');
      block(x,10.35,dock,.29,6.14,.31,craneTint);
      beam(solid,[x,7.45,dock+1.35],[x,9.49,dock],.11,'916748');
      block(x,13.49,dock,.61,.36,.62,'d48a41');
    }
    block(0,13.32,dock,7.55,.27,.34,craneTint);
    block(0,12.83,dock,7.35,.10,.15,'876544');
    for (let x=-3.5;x<3.4;x+=1.0) {
      beam(solid,[x,12.85,dock],[x+1,13.32,dock],.095,'9d733d');
      beam(solid,[x,13.32,dock],[x+1,12.85,dock],.095,'9d733d');
    }
    for (const x of [-2.95,2.95]) {
      block(x,12.99,dock+.22,.42,.17,.26,'f0c282',1);
      block(x,7.25,dock-.48,.54,.06,1.09,'b59460');
    }
  }

  for (const x of [-1.32,1.32]) {
    block(x,13.24,-44.1,.18,.29,16.65,'9b7647');
    block(x,13.50,-44.1,.22,.07,16.72,'d29a50');
  }
  const deck = [];
  const lift = (...parts)=>box(deck,...parts);
  lift(0,HOIST.y-.12,0,HOIST.width,.24,HOIST.depth,'657571');
  lift(0,HOIST.y-.17,0,HOIST.width+.14,.17,HOIST.depth-.25,'bd8a4c');
  for(let z=-1.52;z<=1.6;z+=.28) lift(0,HOIST.y+.012,z,HOIST.width-.15,.023,.032,'a78554');
  for(const side of [-1,1]){
    const x=side*(HOIST.width/2-.14);
    lift(x,HOIST.y+.42,0,.08,.07,HOIST.depth-.15,'bb8f49');
    lift(x,HOIST.y+.89,0,.10,.08,HOIST.depth-.15,'d29a50');
    for(const z of [-1.59,0,1.59]) lift(x,HOIST.y+.46,z,.085,.91,.10,'a58b5d');
    for(const z of [-1.15,1.15]) {
      beam(deck,[x,HOIST.y+.87,z],[side*1.32,13.02,z*.38],.033,'788586');
      lift(x,HOIST.y+.86,z,.18,.14,.22,'f6bf66',1);
    }
    lift(side*1.32,13.02,0,.55,.35,1.05,'776453');
  }
  lift(0,13.0,0,2.75,.14,.54,'7d6a52');
  lift(.95,HOIST.y+.98,1.31,.29,.27,.28,'435052');
  lift(.95,HOIST.y+1.11,1.31,.16,.055,.18,'92e5ce',1);

  const railZ = TRAM.z-2.18;
  const stationBlock = (x,y,z,w,h,d,c,k)=>block(x,TRAM.y+y,railZ+z,w,h,d,c,k);
  for(const x of [-7.8,7.8]){
    for(let z=-4;z<17;z+=2.2) stationBlock(x,.42,z,.065,.84,.065,'718082');
    stationBlock(x,.82,6.5,.073,.06,20.3,'81908d');
    stationBlock(x,.41,6.5,.055,.042,20.3,'52696d');
  }
  for(let x=-35;x<=25;x+=.61) stationBlock(x,-.07,0,.18,.15,3.2,'484c4b');
  stationBlock(-17.4,-.29,0,37,.32,3.45,'4b595b');
  for(const x of [-24,-16,-11,12,19]) stationBlock(x,-3.38,0,.55,6.2,.55,'546469');
  for(const z of [-1.02,1.02]) stationBlock(-5,.02,z,60,.10,.09,'73878d');
  stationBlock(0,.012,1.86,15.8,.035,.14,'ebc085',1);
  stationBlock(0,.025,2.2,2.6,.045,.12,'fff0a6',1);
  for(const x of [-7.25,7.25]){
    stationBlock(x,1.7,4.7,.1,3.4,.1,'556267');
    stationBlock(x-.28*Math.sign(x),3.37,4.7,.67,.12,.48,'657078');
    stationBlock(x-.28*Math.sign(x),3.28,4.7,.49,.044,.30,'dff5ef',1);
  }
  stationBlock(0,3.15,-.7,17.7,.14,2.1,'526267');
  stationBlock(0,3.04,.3,17.8,.14,.10,'627e82');
  for(const x of [-8.7,8.7]) stationBlock(x,1.5,-1.1,.19,3.21,.22,'63777c');

  const tram = [];
  const car = (x,y,z,...rest) => box(tram,x,TRAM.y+y-7.2,z,...rest);
  const tz = railZ;
  car(0,7.70,tz,13.7,.25,2.67,'303a3f');
  car(0,7.89,tz,13.35,.25,2.73,'7b866a');
  car(0,9.46,tz,13.23,.25,2.73,'a7aaa0');
  car(0,9.63,tz,12.75,.13,2.39,'b0b3a9');
  car(0,8.63,tz-1.31,13.18,1.45,.15,'8a938a');
  for (const sign of [-1,1]) {
    car(sign*3.95,8.65,tz+1.32,5.45,1.48,.16,'a3a89e');
    car(sign*3.96,8.08,tz+1.427,5.49,.17,.024,'69795c');
    car(sign*6.62,8.61,tz,.23,1.64,2.73,'84948d');
    car(sign*6.75,8.91,tz,.042,.61,1.75,'243e43');
    car(sign*6.78,8.05,tz+.87,.062,.12,.35,'ffe1a5',1);
    car(sign*6.84,8.05,tz-.87,.062,.12,.35,'ff9776',1);
    for(const dx of [1.9,3.26,4.62,5.98]) {
      car(sign*dx,8.85,tz+1.422,.98,.64,.034,'ac9c73',1);
      car(sign*dx,8.85,tz+1.446,.035,.67,.028,'5c6c68');
    }
  }
  car(0,8.56,tz-1.18,2.52,1.3,.044,'af9a70',1);
  car(0,8.12,tz-.65,1.66,.37,.42,'6e7d65');
  car(0,9.27,tz+.13,2.14,.045,.21,'ffdb9e',1);
  car(0,7.76,tz+1.48,2.31,.05,.37,'a1a08b');
  for(const x of [-1.19,1.19]) car(x,8.6,tz+1.31,.105,1.51,.19,'e5c88a',1);

  const water = [];
  box(water, 0,-.045,-68,310,.09,290,'475d68',2);
  const waterBatch = layout(water);
  const tramBatch = layout(tram);
  const deckBatch = layout(deck);
  const worldBatch = layout(solid);
  function makeDistrict(mission,index) {
    const geometry = [];
    const b = (...args) => box(geometry,...args);
    const accent = index === 1 ? 'd28e4c' : '89d5cf';
    const stone = index === 1 ? '68736c' : '596876';
    const fixtures = [];
    for (const platform of mission.platforms) {
      const { x1,x2,z1,z2,top,id } = platform;
      const w=x2-x1, d=z2-z1, x=(x1+x2)/2, z=(z1+z2)/2;
      const deck = id === 'channel' || id === 'helipad';
      const base = id === 'channel' ? -1 : index === 1 ? -.6 : 1.3;
      b(x,(top+base)/2,z,w,top-base,d,stone);
      b(x,top-.035,z,w+.08,.07,d+.07,deck?'737b77':'66737a');
      b(x,top-.12,z2,w,.05,.11,accent,1);
      for (let at=z1+.55;at<z2;at+=1.45) b(x,top+.006,at,w-.16,.018,.033,'48585f');
      for (const side of [x1+.14,x2-.14]) {
        if (deck) continue;
        for (let at=z1+.85;at<z2-.6;at+=2.65) b(side,top+.39,at,.086,.78,.086,'778687');
        b(side,top+.75,z,.065,.08,d-.8,'728988');
      }
      if (id==='channel') {
        for (let at=z1+1.2;at<z2;at+=2.2) {
          for (const side of [-2.32,2.32]) b(side,top+.07,at,.23,.12,.32,'91cec2',1);
        }
      }
      if (!deck) {
        for (let xx=x1+.82;xx<x2-.42;xx+=1.55) b(xx,top-1.10,z2+.036,.64,.53,.068,'263c44');
      }
    }

    function consoleAt(point, color) {
      b(point.x,point.y+.48,point.z-.22,.56,.96,.40,'445659');
      b(point.x,point.y+.96,point.z-.20,.72,.14,.48,'7d9192');
      b(point.x,point.y+1.04,point.z-.13,.33,.027,.23,color,1);
      b(point.x,point.y+.07,point.z,.95,.042,.75,accent,1);
    }

    if (index === 1) {
      for (const [i,point] of mission.switches.entries()) {
        consoleAt(point,'eca363');
        const direction=Math.sign(point.x);
        const pipeX=direction*7.55;
        b(pipeX,7.68,point.z-2.8,1.75,2.58,3.4,'46595c');
        b(pipeX,8.95,point.z-2.8,1.89,.21,3.55,'7e8b80');
        b(pipeX,.95,point.z-5.0,1.1,1.7,1.1,'596e6d');
        b(pipeX,4.46,point.z-5.0,1.1,7.3,1.1,'596e6d');
        for (let y=1.2;y<7.9;y+=.65) b(pipeX,y,point.z-5.0,1.17,.12,1.17,'8a967f');
        b(pipeX,8.12,point.z-4.0,1.11,1.1,2.65,'627572');
        const light = [];
        box(light,point.x,point.y+1.065,point.z-.13,.33,.035,.23,'97f0c1',1);
        fixtures[i] = layout(light);
      }
      for (const x of [-4.3,4.3]) {
        b(x,6.8,-46.4,.18,4,.18,'697b78');
        b(x,8.75,-46.0,.43,.14,.4,'97ddd0',1);
      }
      b(0,8.45,-67,6.6,.30,1.1,'87928a');
      for (const x of [-3.2,3.2]) b(x,7.55,-67,.24,1.8,.30,'647477');
      b(0,8.72,-66.5,2.67,.18,.16,'9aeee0',1);
    } else {
      for (const x of [-4.72,4.72]) {
        b(x,15.7,-52.0,.17,6.9,.21,'74898a');
        b(x,19.25,-52.0,.25,.25,.25,'ea8e70',1);
        for(let y=13.6;y<18.9;y+=1.28) {
          b(x,y,-52.0,.78,.085,.065,'7f9c9c');
          beam(geometry,[x-.28,y,-52],[x+.28,y+.8,-52],.055,'748989');
        }
      }
      for (const x of [-6.65,6.65]) {
        for (let z=-71;z<-56.9;z+=2.55) b(x,14.15,z,.30,.10,.30,'a4ebd9',1);
      }
      b(-.84,14.15,-66.3,.28,.04,2.30,'d0d6b1',1);
      b(.84,14.15,-66.3,.28,.04,2.30,'d0d6b1',1);
      b(0,14.15,-66.3,1.90,.04,.26,'d0d6b1',1);
      b(0,14.15,-57.6,10.2,.024,.12,'d7ded0',1);
      b(0,14.15,-71.55,10.2,.024,.12,'d7ded0',1);
      consoleAt(mission.beacon,'efb76d');
      b(mission.beacon.x-.75,15.55,mission.beacon.z-.44,.07,2.9,.07,'637d83');
      b(mission.beacon.x-.75,17.03,mission.beacon.z-.44,.19,.17,.19,'f0d17d',1);
    }
    return { batch:layout(geometry), fixtures };
  }

  const districts = chapters.slice(1).map((mission,i) => makeDistrict(mission,i+1));
  const rescue = [];
  const helicopterPart = (...args) => box(rescue,...args);
  helicopterPart(0,1.05,0,2.70,1.50,4.05,'a59b73');
  helicopterPart(0,1.13,2.18,2.21,1.27,.46,'a69b74');
  helicopterPart(0,1.45,2.45,1.92,.61,.09,'456770',1);
  helicopterPart(0,.76,2.46,.60,.13,.11,'fff3bb',1);
  helicopterPart(0,1.36,-3.24,.42,.47,2.83,'879183');
  helicopterPart(0,1.91,-4.60,.22,1.34,.46,'9b9b78');
  helicopterPart(0,1.30,-4.62,1.23,.09,.38,'acaa88');
  helicopterPart(0,2.03,-.28,1.62,.47,2.70,'929b78');
  helicopterPart(0,2.47,-.16,.18,.57,.18,'67797b');
  for (const side of [-1,1]) {
    helicopterPart(side*1.39,1.28,.85,.06,.61,1.37,'557475',1);
    helicopterPart(side*1.39,1.34,-.81,.057,.64,.92,'79988e',1);
    helicopterPart(side*1.02,.21,.20,.15,.20,4.65,'425657');
    helicopterPart(side*1.02,.52,-.85,.15,.59,.19,'485c5b');
    helicopterPart(side*1.02,.52,1.02,.15,.59,.19,'485c5b');
  }
  const rescueBatch = layout(rescue);
  const rotorBatch = { buffer:gl.createBuffer(), size:0 };

  function rotor(seconds) {
    const blades = [];
    const a = seconds*27;
    const c = Math.cos(a), s = Math.sin(a);
    const turn = ([x,y,z]) => [x*c-z*s,y,x*s+z*c];
    box(blades,0,2.79,-.16,8.1,.057,.24,'526a6c',0,turn);
    box(blades,0,2.79,-.16,.24,.057,8.1,'526a6c',0,turn);
    upload(rotorBatch.buffer,blades,gl.DYNAMIC_DRAW);
    rotorBatch.size = blades.length/10;
  }

  const figure = { buffer: gl.createBuffer(), size: 0 };
  const passenger = { buffer: gl.createBuffer(), size: 0 };

  function avatar(p, seconds, batch=figure, isPassenger=false) {
    const points = [];
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    const speed = Math.hypot(p.vx,p.vz);
    const swing = Math.sin(p.stride*Math.PI*2)*Math.min(.75,speed*.11);
    const bob = p.grounded ? Math.abs(swing)*.08 : .085;
    const transform = ([x,y,z]) => [cos*x-sin*z,y,sin*x+cos*z];
    const limb = (x, y, z, wd, ht, dp, hex, angle=0, rounding=0) => {
      const s = Math.sin(angle), c = Math.cos(angle);
      const rotate = ([a,b,zz],n=false) =>
        transform(n ? [a,b*c-zz*s,b*s+zz*c] : [a,y+(b-y)*c-(zz-z)*s,z+(b-y)*s+(zz-z)*c]);
      if (rounding) beveledBox(points,x,y,z,wd,ht,dp,hex,rounding,rotate);
      else box(points,x,y,z,wd,ht,dp,hex,0,rotate);
    };
    const torso = 1.16 + bob + Math.sin(seconds*2.7)*.012;
    limb(0,torso,0,.47,.52,.30,isPassenger?'659892':'e6b93d',0,.054);
    limb(0,torso-.21,0,.46,.12,.32,isPassenger?'426a69':'ba8625');
    limb(0,torso+.243,.056,.37,.10,.24,isPassenger?'4a7876':'be9325');
    limb(0,torso+.319,-.021,.23,.16,.22,'b28363',0,.047);
    limb(0,torso+.439,-.02,.27,.17,.26,'2b352e',0,.057);
    limb(0,torso+.453,-.143,.25,.053,.10,'313731');
    limb(0,torso-.01,.219,.356,.406,.194,'333e35',0,.037);
    limb(0,torso-.09,.318,.302,.229,.044,'4f5b3e');
    limb(0,torso+.071,.319,.25,.032,.024,'b3ab89');
    limb(0,torso-.052,.321,.25,.042,.028,'687459');
    limb(-.17,torso+.084,.151,.053,.30,.026,'878467');
    limb(.17,torso+.084,.151,.053,.30,.026,'878467');
    for (const side of [-1,1]) {
      const s = side*swing;
      const h = p.mantle ? -.16 : 0;
      const foot = p.grounded ? .19+Math.max(0,-s)*.21 : .21+side*.07;
      const kick = p.grounded ? s*.28 : side*.16;
      limb(side*.308,torso-.042-h,-s*.18+h,.146,.304,.16,isPassenger?'527e7e':'c39a35',-s,.034);
      limb(side*.324,torso-.265-h*2,-s*.30+h*2,.126,.24,.15,isPassenger?'66908c':'d9a62b',-s);
      limb(side*.327,torso-.42-h*2,-s*.345+h*2,.11,.10,.123,'926d56',-s);
      limb(side*.149,.667,kick*.48,.20,.38,.212,'303e40',s);
      limb(side*.145,.355+foot*.34,kick,.16,.34,.18,'28363a',s*.82);
      limb(side*.145,foot-.10,kick-.052,.186,.123,.28,'202e2f',s*.6);
      limb(side*.145,foot-.154,kick-.055,.192,.039,.285,'586463',s*.58);
    }
    upload(batch.buffer,points,isPassenger?gl.STATIC_DRAW:gl.DYNAMIC_DRAW);
    batch.size = points.length / 10;
  }

  const normalize = v => {
    const l = Math.hypot(...v);
    return v.map(x=>x/l);
  };
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  function lookAt(eye, at) {
    const z = normalize(eye.map((x,i)=>x-at[i]));
    const x = normalize(cross([0,1,0],z));
    const y = cross(z,x);
    return [x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1];
  }
  function perspective(aspect, fov) {
    const near=.11, far=210, f=1/Math.tan(fov/2);
    return [f/aspect,0,0,0,0,f,0,0,0,0,(near+far)/(near-far),-1,0,0,2*far*near/(near-far),0];
  }

  const drops = Array.from({length:164},()=>[random(),random(),.3+random()*.8,random()]);
  const camera = { x: Floodline.SPAWN.x, y: Floodline.SPAWN.y, z: Floodline.SPAWN.z };
  const objective = { x: 0, y: 0, hidden: true };
  let w,h;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function reset(p) {
    camera.x=p.x;
    camera.y=p.y;
    camera.z=p.z;
  }
  function resize() {
    const pixelRatio = Math.min(window.devicePixelRatio||1,1.65);
    const targetW = Math.round(canvas.clientWidth*pixelRatio);
    const targetH = Math.round(canvas.clientHeight*pixelRatio);
    if (targetW !== w || targetH !== h) {
      w=Math.max(1,targetW);
      h=Math.max(1,targetH);
      canvas.width=ash.width=w;
      canvas.height=ash.height=h;
      gl.viewport(0,0,w,h);
    }
  }
  function rainfall(seconds, danger) {
    weather.clearRect(0,0,w,h);
    if (reduced) return;
    weather.lineWidth=.76;
    for(let group=0;group<3;group++) {
      weather.strokeStyle='rgba(190, 225, 244, '+(.11+group*.058+danger*.027)+')';
      weather.beginPath();
      for (let i=group;i<drops.length;i+=3) {
        const [a,b,scale,phase] = drops[i];
        const x=((a-seconds*.083*scale+100000)%1)*w;
        const y=((b+seconds*(.45+scale*.41))%1)*h;
        const size=(8+phase*16)*scale*Math.max(.65,h/720);
        weather.moveTo(x,y);
        weather.lineTo(x-size*.32,y+size);
      }
      weather.stroke();
    }
  }

  avatar({ yaw: Math.PI, stride: 0, vx: 0, vz: 0, grounded: true },0,passenger,true);

  function render(run, seconds, dt) {
    resize();
    const p=run.player;
    const alpha=1-Math.exp(-dt*11);
    camera.x=mix(camera.x,p.x,alpha);
    camera.y=mix(camera.y,p.y,Math.max(alpha,.02));
    camera.z=mix(camera.z,p.z,alpha);
    const inIntro=run.stage==='ready';
    const advance=run.ending;
    const portrait=w/h<1.08;
    const eye=[camera.x+1.8-advance*.55,camera.y+2.65+advance*.22,camera.z+5.65+advance*.68];
    const at=[camera.x-.5,camera.y+1.40,camera.z-4.9-advance*2.1];
    if (inIntro) {
      eye[0]+=1.3;
      eye[1]+=.35;
      at[0]-=.1;
      at[2]-=2;
    }
    const view=lookAt(eye,at);
    const projection=perspective(w/h,portrait?1.22:1.01);
    const departing=Math.max(0,advance-.52);
    const moving=-((departing/3.48)**2)*29;
    gl.clearColor(...([[.20,.28,.335],[.16,.255,.28],[.23,.285,.33]][run.chapter]),1);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(uniforms.view,false,view);
    gl.uniformMatrix4fv(uniforms.projection,false,projection);
    gl.uniform3fv(uniforms.eye,eye);
    gl.uniform3f(uniforms.player,p.x,p.y,p.z);
    gl.uniform1f(uniforms.time,seconds);
    const mission = run.mission;
    let boarding = null;
    if (run.chapter === 0) {
      gl.uniform3f(uniforms.tramLight,moving,TRAM.y+1.25,TRAM.z-.4);
    } else {
      const light=run.chapter===1 ? mission.gate : mission.beacon;
      gl.uniform3f(uniforms.tramLight,light.x,light.y+1.75,light.z);
    }
    draw(cityBatch);
    draw(run.chapter === 0 ? worldBatch : districts[run.chapter-1].batch);
    draw(waterBatch,0,run.water,0);
    if (run.chapter === 0) {
      draw(deckBatch,0,0,run.hoist.z);
      draw(tramBatch,moving,0,0);
      if (p.z<-65 || run.stage==='won') draw(passenger,moving-.52,TRAM.y+.47,TRAM.z-1.28);
      boarding = { x:.28,y:TRAM.y+.47,z:TRAM.z-1.2 };
    } else if (run.chapter === 1) {
      districts[0].fixtures.forEach((fixture,i) => {
        if (run.state.pumps & (1<<i)) draw(fixture);
      });
      if(p.z<-49) draw(passenger,1.7,mission.exit.y,mission.exit.z-.32);
    } else if (run.state.signal >= mission.signalTime) {
      const approach=clamp(run.state.approach/mission.approachTime,0,1);
      const flight=departing*departing*.37;
      const x=(1-approach)*7+flight*1.09;
      const y=mission.exit.y+(1-approach)**2*14+flight;
      const z=mission.exit.z-(1-approach)*18-flight*1.1;
      draw(rescueBatch,x,y,z-1.65);
      rotor(seconds);
      draw(rotorBatch,x,y,z-1.65);
      draw(passenger,1.86+flight,mission.exit.y+flight,mission.exit.z-1.86-flight);
      boarding = { x:.44,y:mission.exit.y+.52,z:mission.exit.z-1.35 };
    }
    if (!boarding || advance<.52) {
      avatar(p,seconds);
      const t=boarding ? clamp(advance/.52,0,1) : 0;
      draw(figure,mix(p.x,boarding?.x??p.x,t),mix(p.y,boarding?.y??p.y,t),mix(p.z,boarding?.z??p.z,t));
    }
    rainfall(seconds,clamp(run.elapsed/run.duration,0,1));

    const target=waypoint(run);
    objective.name=target.label;
    objective.distance=Math.round(Math.hypot(p.x-target.x,p.z-target.z));
    const pos=[target.x,target.y,target.z];
    const cx=view[0]*pos[0]+view[4]*pos[1]+view[8]*pos[2]+view[12];
    const cy=view[1]*pos[0]+view[5]*pos[1]+view[9]*pos[2]+view[13];
    const cz=view[2]*pos[0]+view[6]*pos[1]+view[10]*pos[2]+view[14];
    objective.behind=cz>=-.1;
    objective.x=objective.behind ? (cx < -.9 ? 17 : cx > .9 ? 83 : 50)
      : clamp((.5+cx*projection[0]/(-cz*2))*100,11,89);
    objective.y=objective.behind ? 73 : clamp((.5-cy*projection[5]/(-cz*2))*100,16,73);
    objective.hidden=run.stage!=='playing';
    return objective;
  }
  return { render,reset };
}

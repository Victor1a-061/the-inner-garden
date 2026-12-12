(() => {
  const vertex = `
    precision highp float;
    attribute vec3 aPosition, aNormal, aColor;
    attribute float aSize, aFlags;
    uniform vec3 uPivotA, uPivotB;
    uniform vec2 uOrbit, uPulse;
    uniform float uTime, uMotion, uPulseAge, uScale;
    varying vec3 vColor;
    varying float vDust, vSpark, vWind, vFade;

    vec3 turn(vec3 p) {
      float cy = cos(uOrbit.x), sy = sin(uOrbit.x);
      float cx = cos(uOrbit.y), sx = sin(uOrbit.y);
      vec3 yaw = vec3(cy*p.x + sy*p.z, p.y, -sy*p.x + cy*p.z);
      return vec3(yaw.x, cx*yaw.y - sx*yaw.z, sx*yaw.y + cx*yaw.z);
    }

    void main() {
      vec3 pivot = mix(uPivotA, uPivotB, step(0.5,mod(aFlags,4.0)));
      vec3 p = aPosition / 8.0 - pivot;
      vec3 n = normalize(aNormal+0.002);
      float dust = step(3.5,aFlags);
      float wind = step(7.5,aFlags);
      float grain = fract(sin(dot(aPosition,vec3(.071,.137,.113))) * 43758.5453);
      float age = fract(grain + uTime*(.19 + grain*.13));
      float travel = age*(.65+.35*age);
      vec3 current = vec3(27.0+grain*49.0,-32.0-grain*35.0,16.0-grain*31.0);
      vec3 eddy = vec3(sin(age*7.8+grain*6.0),sin(age*5.4+grain*11.0),cos(age*5.4+grain*9.0));
      p += wind*uMotion*(travel*(current+n*16.0)+eddy*sin(age*3.1416)*8.7);
      float phase = p.y * .019 + p.z * .021;
      float swaying = sin(uTime*.94 + phase) * uMotion;
      p += vec3(swaying * (1.15 + 3.8*dust), cos(uTime*.77+phase)*uMotion*(0.65+2.2*dust), swaying*1.1);
      vec3 view = turn(p);
      vec3 normal = turn(n);
      float magnification = 1160.0 / (1160.0 - clamp(view.z, -590.0, 590.0));
      vec2 projected = pivot.xy + view.xy * magnification;
      vec2 delta = projected-uPulse;
      float distanceToPulse = length(delta);
      float wave = exp(-pow((distanceToPulse - uPulseAge*345.0)/55.0,2.0));
      projected += delta/max(1.0,distanceToPulse)*wave*uMotion*(1.4+11.0*dust)*exp(-uPulseAge*1.45);

      float facing = abs(dot(normal, normalize(vec3(-.34,-.59,.73))));
      float rim = pow(1.0 - abs(normal.z), 2.4);
      float light = .62 + facing*.50 + rim*.18;
      vColor = mix(aColor*light,aColor*(.96 + .10*swaying),dust);
      vDust = dust;
      vWind = wind;
      vFade = mix(1.0, uMotion*smoothstep(0.0,.20,age)*(1.0-smoothstep(.49,1.0,age)),wind);
      vSpark = step(2.9, aSize / 18.0) * dust;

      gl_PointSize = clamp(aSize / 18.0 * magnification*uScale + (vSpark*2.9 + vWind*3.1)*uScale,1.0,14.0);
      gl_Position = vec4(projected.x/720.0-1.0, 1.0-projected.y/450.0, -view.z/800.0, 1.0);
    }
  `;
  const fragment = `
    precision mediump float;
    varying vec3 vColor;
    varying float vDust, vSpark, vWind, vFade;
    uniform float uDustPass;
    void main() {
      if (abs(vDust-uDustPass) > .5 || vFade < .015) discard;
      vec2 uv = gl_PointCoord*2.0-1.0;
      float r = length(uv);
      if (r>1.0) discard;
      float surface = 1.0-smoothstep(.58,1.0,r);
      if (vDust < .5 && surface < .24) discard;
      float mote = exp(-r*r*5.8)*(1.0-smoothstep(.75,1.0,r));
      float spark = min(1.,exp(-r*r*17.0) + .24*exp(-r*r*3.1));
      vec2 driftDirection = vec2(.74,-.673);
      float along = dot(uv,driftDirection);
      float across = dot(uv,vec2(.673,.74));
      float trail = exp(-abs(across)*13.0) * smoothstep(-.95,.08,along) *
                    (1.0-smoothstep(.03,.60,along));
      float atmospheric = mix(mix(mote,spark,vSpark), .68*mote+.22*trail,vWind);
      float alpha = mix(surface*.84,atmospheric,vDust)*vFade;
      gl_FragColor = vec4(vColor*alpha,alpha);
    }
  `;

  const STRIDE = 14;
  const DEG = Math.PI / 180;
  const boundedPitch = angle => Math.max(-49, Math.min(49, angle));
  const canonicalYaw = angle => ((angle + 180) % 360 + 360) % 360 - 180;

  function createWebGL(canvas) {
    const gl = canvas.getContext("webgl", { alpha:true, premultipliedAlpha:true, antialias:false });
    if (!gl) return null;
    function compile(type, source) {
      const shader=gl.createShader(type);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      return shader;
    }
    const program=gl.createProgram();
    gl.attachShader(program,compile(gl.VERTEX_SHADER,vertex));
    gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fragment));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    const layout = [
      ["aPosition",3,gl.SHORT,false,0], ["aNormal",3,gl.BYTE,true,6],
      ["aColor",3,gl.UNSIGNED_BYTE,true,9], ["aSize",1,gl.UNSIGNED_BYTE,false,12],
      ["aFlags",1,gl.UNSIGNED_BYTE,false,13],
    ];
    for (const [name,length,type,normalized,offset] of layout) {
      const location = gl.getAttribLocation(program,name);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location,length,type,normalized,STRIDE,offset);
    }
    const uniforms = Object.fromEntries(
      ["uPivotA","uPivotB","uOrbit","uPulse","uTime","uPulseAge","uMotion","uScale","uDustPass"]
      .map(name=>[name,gl.getUniformLocation(program,name)])
    );
    gl.enable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.clearColor(0,0,0,0);
    let count = 0;
    return {
      name:"webgl",
      upload(asset) {
        if (!asset) { count=0; return; }
        count=asset.bytes.length/STRIDE;
        gl.bufferData(gl.ARRAY_BUFFER,asset.bytes,gl.STATIC_DRAW);
        gl.uniform3fv(uniforms.uPivotA,asset.pivots[0]);
        gl.uniform3fv(uniforms.uPivotB,asset.pivots[1] || asset.pivots[0]);
      },
      draw(state) {
        gl.viewport(0,0,canvas.width,canvas.height);
        gl.depthMask(true);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniform2f(uniforms.uOrbit,state.yaw,state.pitch);
        gl.uniform2fv(uniforms.uPulse,state.pulse);
        gl.uniform1f(uniforms.uTime,state.time);
        gl.uniform1f(uniforms.uPulseAge,state.pulseAge);
        gl.uniform1f(uniforms.uMotion,state.motion ? 1 : 0);
        gl.uniform1f(uniforms.uScale,state.scale);
        gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform1f(uniforms.uDustPass,0);
        gl.drawArrays(gl.POINTS,0,count);
        gl.depthMask(false);
        gl.blendFunc(gl.ONE,gl.ONE);
        gl.uniform1f(uniforms.uDustPass,1);
        gl.drawArrays(gl.POINTS,0,count);
      },
    };
  }

  function camera(yaw,pitch) {
    const cy=Math.cos(yaw),sy=Math.sin(yaw),cx=Math.cos(pitch),sx=Math.sin(pitch);
    return (x,y,z,pivot) => {
      const xx=cy*x+sy*z, zz=-sy*x+cy*z;
      const yy=cx*y-sx*zz, depth=sx*y+cx*zz;
      const perspective=1160/(1160-Math.max(-590,Math.min(590,depth)));
      return [pivot[0]+xx*perspective,pivot[1]+yy*perspective,depth,perspective];
    };
  }

  function createCanvas2D(canvas) {
    const ctx=canvas.getContext("2d");
    if (!ctx) return null;
    const BIN_COUNT=28;
    const layers=Array.from({length:BIN_COUNT},()=>[]);
    let points=[];
    return {
      name:"canvas",
      upload(asset) {
        if (!asset) { points=[]; return; }
        const view=new DataView(asset.bytes.buffer);
        const count=asset.bytes.length/STRIDE;
        const step=Math.max(1,Math.ceil(count/30000));
        points=[];
        for (let i=0;i<count;i+=step) {
          const p=i*STRIDE;
          const flag=view.getUint8(p+13);
          const pivot=asset.pivots[flag&3] || asset.pivots[0];
          const r=view.getUint8(p+9), g=view.getUint8(p+10), b=view.getUint8(p+11);
          const normal=Array.from({length:3},(_,j)=>view.getInt8(p+6+j)/121);
          const intensity = flag&12 ? .83 : .72 + Math.abs(-.34*normal[0]-.59*normal[1]+.73*normal[2])*.38;
          points.push({
            x:view.getInt16(p,true)/8-pivot[0], y:view.getInt16(p+2,true)/8-pivot[1],
            z:view.getInt16(p+4,true)/8-pivot[2], pivot,
            color:`rgb(${Math.round(r*intensity)},${Math.round(g*intensity)},${Math.round(b*intensity)})`,
            size:view.getUint8(p+12)/18 * (step>1 ? 1.15 : 1),
            dust:Boolean(flag&12), wind:Boolean(flag&8), seed:(i%927)/927, normal,
            sx:0, sy:0, width:0, alpha:0,
          });
        }
      },
      draw({yaw,pitch,pulse,pulseAge,time,motion,scale}) {
        const {width,height}=canvas;
        ctx.clearRect(0,0,width,height);
        const project=camera(yaw,pitch);
        for (const layer of layers) layer.length=0;
        for (const p of points) {
          const wave=motion ? Math.sin(time*.94+p.y*.019+p.z*.021) : 0;
          let x=p.x+wave*(p.dust ? 4.7 : 1.1),y=p.y,z=p.z;
          p.alpha=p.dust ? .72 : .84;
          if (p.wind) {
            if (!motion) continue;
            const age=(p.seed+time*(.19+p.seed*.13))%1;
            const travel=age*(.65+.35*age);
            const eddy=Math.sin(age*Math.PI)*8.7;
            x+=travel*(27+p.seed*49+p.normal[0]*16)+Math.sin(age*7.8+p.seed*6)*eddy;
            y+=travel*(-32-p.seed*35+p.normal[1]*16)+Math.sin(age*5.4+p.seed*11)*eddy;
            z+=travel*(16-p.seed*31+p.normal[2]*16)+Math.cos(age*5.4+p.seed*9)*eddy;
            p.alpha=.65*Math.min(1,age/.2,(1-age)/.51);
          }
          let [screenX,screenY,depth,perspective]=project(x,y,z,p.pivot);
          if (motion && pulseAge<3) {
            const dx=screenX-pulse[0],dy=screenY-pulse[1];
            const d=Math.max(1,Math.hypot(dx,dy));
            const force=Math.exp(-Math.pow((d-pulseAge*345)/55,2)-pulseAge*1.45)*(p.dust ? 12 : 1.4);
            screenX+=dx/d*force;
            screenY+=dy/d*force;
          }
          p.sx=screenX/1440*width;
          p.sy=screenY/900*height;
          p.width=Math.max(.64,p.size*perspective*scale*.89);
          const layer=Math.max(0,Math.min(BIN_COUNT-1,Math.floor((depth+420)/840*BIN_COUNT)));
          layers[layer].push(p);
        }
        for (const layer of layers) {
          for (const p of layer) {
            ctx.globalAlpha=p.alpha;
            ctx.fillStyle=p.color;
            ctx.fillRect(p.sx-p.width/2,p.sy-p.width/2,p.width,p.width);
          }
        }
        ctx.globalAlpha=1;
      },
    };
  }

  function unpack(asset) {
    const binary=atob(asset.data);
    const bytes=Uint8Array.from(binary,character=>character.charCodeAt(0));
    return {bytes,pivots:asset.pivots,tilt:asset.tilt,anchors:Object.entries(asset.anchors || {})};
  }

  window.createGardenParticles=(initialCanvas,assets) => {
    let canvas=initialCanvas;
    let renderer;
    function startFallback() {
      const replacement=canvas.cloneNode(false);
      canvas.replaceWith(replacement);
      canvas=replacement;
      renderer=createCanvas2D(canvas);
    }
    try { renderer=createWebGL(canvas); } catch { startFallback(); }
    if (!renderer) renderer=createCanvas2D(canvas);
    if (!renderer) return {show(){},move(){},leave(){},pulse(){},pause(){},orbit(){},reset(){},track(){},clear(){}};
    const cache=new Map();
    let current;
    let lastFrame=-Infinity, pulseStart=-Infinity, startPhase=performance.now();
    let paused=false, scale=1, tick=0, phase=0;
    let yaw=0,pitch=0,targetYaw=0,targetPitch=0,hoverYaw=0,hoverPitch=0;
    const burst=[720,490];
    const labelSurface = initialCanvas.closest(".garden").querySelector("#scene");
    let onAnchorFrame;
    let frame={left:0,top:0,width:0,height:0};

    function updateAnchors(viewYaw,viewPitch) {
      if (!onAnchorFrame || !current.anchors.length) return;
      const project=camera(viewYaw,viewPitch);
      for (const [name,[x,y,z,group]] of current.anchors) {
        const pivot=current.pivots[group] || current.pivots[0];
        const [px,py]=project(x-pivot[0],y-pivot[1],z-pivot[2],pivot);
        onAnchorFrame(name,frame.left + px/1440*frame.width,frame.top + py/900*frame.height);
      }
    }

    function render(now, track=true) {
      if (!current || !renderer) return;
      const viewYaw=yaw*DEG,viewPitch=(pitch+current.tilt)*DEG;
      renderer.draw({
        yaw:viewYaw,pitch:viewPitch,pulse:burst,scale,
        time:phase+(paused ? 0 : (now-startPhase)/1000),
        pulseAge:Math.min(6,(now-pulseStart)/1000),
        motion:!paused,
      });
      if (track) updateAnchors(viewYaw,viewPitch);
    }
    function measure() {
      const w=canvas.clientWidth,h=canvas.clientHeight;
      const artBounds=canvas.getBoundingClientRect(),sceneBounds=labelSurface.getBoundingClientRect();
      frame={left:artBounds.left-sceneBounds.left,top:artBounds.top-sceneBounds.top,width:w,height:h};
      const ratio=Math.min(devicePixelRatio||1,w>1600 ? 1.5 : 2);
      scale=ratio*Math.max(.64,Math.min(1.3,Math.min(w/1440,h/900)**.60));
      canvas.width=Math.max(1,Math.round(w*ratio));
      canvas.height=Math.max(1,Math.round(h*ratio));
      render(performance.now());
    }
    function animate(now) {
      tick=0;
      const interval=renderer?.name==="webgl" ? 16 : 38;
      if (now-lastFrame>=interval-1) {
        yaw+=(targetYaw+hoverYaw-yaw)*.24;
        pitch+=(targetPitch+hoverPitch-pitch)*.24;
        render(now);
        lastFrame=now;
      }
      queue();
    }
    function queue() {
      if (!tick&&!paused&&!document.hidden) tick=requestAnimationFrame(animate);
    }
    function pause(value) {
      if (value===paused) return;
      paused=value;
      const now=performance.now();
      if (paused) {
        phase+=(now-startPhase)/1000;
        cancelAnimationFrame(tick);
        tick=0;
        yaw=targetYaw; pitch=targetPitch;
        render(now);
      } else {
        startPhase=now;
        queue();
      }
    }
    function show(name, {keepView=false} = {}) {
      const asset=assets[name];
      if (!asset?.data || !renderer) return;
      let entry=cache.get(name);
      if (!entry || entry.source!==asset.data) {
        entry={source:asset.data,points:unpack(asset)};
        cache.set(name,entry);
      }
      if (keepView && current===entry.points) return [canonicalYaw(targetYaw),targetPitch+current.tilt];
      current=entry.points;
      renderer.upload(current);
      if (!keepView) {
        yaw=pitch=targetYaw=targetPitch=hoverYaw=hoverPitch=0;
        pulseStart=-Infinity;
      }
      measure();
      queue();
      return [canonicalYaw(targetYaw),targetPitch+current.tilt];
    }
    function orbit(dx,dy) {
      targetYaw+=dx;
      const tilt=current?.tilt || 0;
      targetPitch=boundedPitch(tilt+targetPitch+dy)-tilt;
      hoverYaw=hoverPitch=0;
      if (paused) {
        yaw=targetYaw;
        pitch=targetPitch;
        render(performance.now());
      } else queue();
      return [canonicalYaw(targetYaw),targetPitch+tilt];
    }
    function reset() {
      return orbit(-canonicalYaw(targetYaw),-targetPitch);
    }
    function coords(x,y) {
      const surface=canvas.getBoundingClientRect();
      return [(x-surface.left)/Math.max(1,surface.width),(y-surface.top)/Math.max(1,surface.height)];
    }
    document.addEventListener("visibilitychange",()=>{
      if (document.hidden) {
        cancelAnimationFrame(tick);
        tick=0;
      } else queue();
    });
    canvas.addEventListener("webglcontextlost",event=>{
      event.preventDefault();
      startFallback();
      if (renderer && current) renderer.upload(current);
      measure();
    });
    if ("ResizeObserver" in window) new ResizeObserver(measure).observe(canvas.parentElement);
    else window.addEventListener("resize",measure);
    return {
      show,pause,orbit,reset,
      clear() {
        if (!current || !renderer) return;
        renderer.upload(null);
        render(performance.now(),false);
        current=undefined;
      },
      track(callback) { onAnchorFrame=callback; },
      move(x,y) {
        if (paused) return;
        const [u,v]=coords(x,y);
        hoverYaw=Math.max(-1,Math.min(1,u*2-1))*4;
        hoverPitch=Math.max(-1,Math.min(1,v*2-1))*2.8;
        queue();
      },
      leave() { hoverYaw=hoverPitch=0; },
      pulse(x,y) {
        if (paused) return;
        if (Number.isFinite(x)) {
          const [u,v]=coords(x,y);
          burst[0]=u*1440;burst[1]=v*900;
        } else { burst[0]=720;burst[1]=490; }
        pulseStart=performance.now();
        queue();
      },
    };
  };
})();

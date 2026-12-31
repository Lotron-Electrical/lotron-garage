// Car edit's angles and its one screen pass. What the reels cut between: low tilted wides from a corner, dead-on fronts and backs,
// a view straight down, and close-ups of the badge, the grille, a headlight, a wheel, the mirror, a tail light and the back edge.
// A..B is the camera from / to, LA..LB what it looks at, as [u, w, y]: u along the car (+ nose), w across it, y up from the floor.
// p is a tall screen, l a wide one: [A, B, LA, LB, lens from, lens to], the lens in vertical degrees. roll in degrees.
export function angles(N,W){return [
 {k:'badge',close:true,roll:0,mid:true,
  p:[[N+.75,.1,.78],[N+.45,0,.72],[N-.2,0,.64],[N-.2,0,.64],38,32],l:[[N+.75,.2,.78],[N+.5,.05,.72],[N-.2,0,.64],[N-.2,0,.64],28,23]},
 {k:'grille',close:true,roll:-9,mid:true,
  p:[[N+.8,-.55,.4],[N+.6,.1,.38],[N-.2,-.15,.46],[N-.2,.05,.46],48,44],l:[[N+.8,-.6,.4],[N+.65,.1,.38],[N-.2,-.15,.46],[N-.2,.05,.46],34,30]},
 {k:'headlight',close:true,roll:14,
  p:[[N+.85,W+.55,.7],[N+.5,W+.25,.68],[N-.3,W-.35,.58],[N-.3,W-.3,.58],46,42],l:[[N+.85,W+.55,.7],[N+.6,W+.3,.68],[N-.3,W-.35,.58],[N-.3,W-.3,.58],32,28]},
 {k:'front wheel',close:true,roll:-10,
  p:[[N+.15,W+1.15,.42],[N-.45,W+.85,.4],[N-.85,W,.38],[N-.9,W,.38],50,46],l:[[N+.15,W+1.15,.42],[N-.45,W+.95,.4],[N-.85,W,.38],[N-.9,W,.38],36,32]},
 {k:'mirror',close:true,roll:8,
  p:[[N-.8,W+.7,1.12],[N-1.05,W+.55,1.08],[.4,W-.05,.95],[.35,W-.05,.95],42,36],l:[[N-.8,W+.7,1.12],[N-1.05,W+.55,1.08],[.4,W-.05,.95],[.35,W-.05,.95],32,27]},
 {k:'rear wheel',close:true,roll:10,
  p:[[-N-.1,W+1.1,.42],[-N+.4,W+.85,.4],[-N+.7,W,.4],[-N+.7,W,.4],52,50],l:[[-N-.1,W+1.1,.42],[-N+.4,W+.95,.4],[-N+.7,W,.4],[-N+.7,W,.4],36,33]},
 {k:'tail light',close:true,roll:-14,
  p:[[-N-.85,W+.5,.95],[-N-.5,W+.25,.9],[-N+.3,W-.3,.8],[-N+.3,W-.3,.8],46,42],l:[[-N-.85,W+.5,.95],[-N-.6,W+.3,.9],[-N+.3,W-.3,.8],[-N+.3,W-.3,.8],32,28]},
 {k:'back edge',close:true,roll:0,mid:true,
  p:[[-N-1.15,.45,.85],[-N-.85,-.3,.8],[-N,0,.76],[-N,0,.76],50,46],l:[[-N-1.15,.45,.85],[-N-.9,-.3,.8],[-N,0,.76],[-N,0,.76],36,32]},
 {k:'low front corner',roll:14,
  p:[[N+1.7,W+1.5,.42],[N+1.1,W+1,.4],[N-.8,.15,.8],[N-.8,.15,.8],80,72],l:[[N+1.5,W+1.4,.42],[N+1,W+1,.4],[.6,0,.72],[.6,0,.72],52,48]},
 {k:'dead on front',roll:0,mid:true,
  p:[[N+1.9,0,.5],[N+1.2,0,.55],[0,0,.95],[0,0,.95],80,74],l:[[N+1.7,0,.5],[N+1.1,0,.55],[0,0,.8],[0,0,.8],50,46]},
 {k:'low back corner',roll:-14,
  p:[[-N-1.5,W+1.5,.45],[-N-1,W+1,.42],[-N+.8,.15,.85],[-N+.8,.15,.85],80,72],l:[[-N-1.4,W+1.4,.45],[-N-.9,W+1,.42],[-.6,0,.78],[-.6,0,.78],52,48]},
 {k:'along the side',roll:0,
  p:[[N+.4,W+1.5,.7],[-N+.6,W+1.5,.7],[N-1,0,.7],[-N+1.2,0,.7],64,60],l:[[1,W+2,.6],[-1,W+2,.6],[.5,0,.7],[-.5,0,.7],52,48]},
 {k:'high front corner',roll:-8,
  p:[[N+1.4,W+1.3,2.3],[N+1,W+.7,2.2],[-.1,0,.6],[-.1,0,.6],72,66],l:[[N+1.2,W+1.2,2],[N+.8,W+.8,1.9],[0,0,.6],[0,0,.6],50,46]},
 {k:'straight down',roll:0,mid:true,down:true,
  p:[[.9,.02,2.68],[-.7,.02,2.6],[.9,0,0],[-.7,0,0],84,78],l:[[.6,.02,2.68],[-.4,.02,2.6],[.6,0,0],[-.4,0,0],84,78]},
 {k:'dead on back',roll:0,mid:true,
  p:[[-N-1.8,0,.6],[-N-1.1,0,.65],[0,0,1],[0,0,1],80,74],l:[[-N-1.6,0,.6],[-N-1,0,.65],[0,0,.8],[0,0,.8],46,42]}]}

// blur (outward from the middle, or along dir for a whip), a colour split, then white and black. Off unless one of them is on
export const editShader={
 uniforms:()=>({tDiffuse:{value:null},zoom:{value:0},whip:{value:0},split:{value:0},flash:{value:0},dark:{value:0},ang:{value:0}}),
 vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
 fragmentShader:`varying vec2 vUv;uniform sampler2D tDiffuse;uniform float zoom,whip,split,flash,dark,ang;
void main(){vec2 d=vUv-.5,v=d*zoom+vec2(cos(ang),sin(ang))*whip;float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 vec3 c=vec3(0.);for(int i=0;i<8;i++)c+=texture2D(tDiffuse,vUv-v*((float(i)+j)/8.-.5)).rgb;c*=.125;
 if(split>.0005){c.r=mix(c.r,texture2D(tDiffuse,vUv-d*split).r,.7);c.b=mix(c.b,texture2D(tDiffuse,vUv+d*split).b,.7);}
 c=(c*(1.+4.*flash)+flash*flash)*(1.-dark);gl_FragColor=vec4(c,1.);}`};

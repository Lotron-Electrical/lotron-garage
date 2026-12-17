// A song's own look, read from its music only (Lloyd 2026-12-17: "the other songs can't look like dream dog either").
// The figure engine (gestures.mjs) draws with one set of named inks and one set of outlines. Without this every song was
// drawn in the same colours and the same round outlines. Here the music bends both, by rule, never by recognising a song:
//  - colour: the key's place on the circle of fifths turns every ink round the colour wheel (a minor key is read from its
//    relative major, so C major and A minor share a place). Related keys sit side by side on the wheel, distant keys far apart.
//  - tempo: a quarter of a fifth-step per 20 BPM away from 120 turns it a little further, so two songs in one key still differ.
//  - outline: how hard the song drives sets the outline's metric: a soft song draws round loops, a driving one squarer,
//    harder corners (a superellipse between |x|+|y|-like and a circle-and-beyond).
//  - orientation and kite outline: see lookOf below (mirror from key place + tempo; outline from minor/major + drive).
//  - brightness: a bright mix (lots of top end) draws in paler, lighter inks; a dark one keeps them deep and saturated.
const {abs,min,max,round,pow}=Math;
function hsv([r,g,b]){const mx=max(r,g,b),mn=min(r,g,b),d=mx-mn;let h=0;
 if(d){if(mx===r)h=((g-b)/d+6)%6;else if(mx===g)h=(b-r)/d+2;else h=(r-g)/d+4}return [h/6,mx?d/mx:0,mx]}
function rgb([h,s,v]){h=((h%1)+1)%1*6;const i=Math.floor(h),f=h-i,p=v*(1-s),q=v*(1-s*f),t=v*(1-s*(1-f));
 return [[v,t,p],[q,v,p],[p,v,t],[p,q,v],[t,p,v],[v,p,q]][i%6]}
export function lookOf(song,base){
 const m=song&&song.mood||{};
 const key=Number.isFinite(m.key)?m.key:0, minor=!!m.minor;
 const fifths=((key*7+(minor?-3:0))%12+12)%12;                 // place on the circle of fifths, relative major for minor keys
 const bpm=Number.isFinite(m.bpm)?m.bpm:(song&&song.bpm)||120;
 const turn=(fifths+.25*(bpm-120)/20)/12;                        // turns of the colour wheel
 const drive=Number.isFinite(m.drive)?min(1,max(0,m.drive)):.6;
 const bright=Number.isFinite(m.bright)?min(1,max(0,m.bright)):.5;
 const p=1.2+2*(1-drive);                                        // outline metric exponent: 1.2 (hard) .. 3.2 (round)
 const pale=max(0,bright-.6)*1.2;                                // 0 .. .48 of the way to a pastel ink
 const palette={};
 for(const [name,c] of Object.entries(base)){const [h,s,v]=hsv(c);palette[name]=rgb([h+turn,s*(1-pale),v]).map(x=>x+(1-x)*pale*.35)}
 // orientation: the drawing stands as drawn or mirrored top to bottom, from the key's place and the tempo together (a turn
 // or a diagonal would shrink the landscape figures on the 44 x 34 panel; a mirror keeps their size)
 const flip=(fifths+round(bpm/10))%2?-1:1;
 // the kite's outline: minor keys draw pointed (diamond to concave star), major keys rounder (circle to square)
 const q=(minor?.75:1.6)+1.6*(1-drive);
 // wave: how many bends a travelling line makes across the panel: bright, fast songs bend tighter, slow dark ones longer
 const wave=min(1.5,max(.5,.55+.5*bright+.4*(bpm-120)/60));
 // bow: a gate's bars bow outward ( ) in a major key and inward ) ( in a minor one
 const bow=minor?-1:1;
 return {palette,turn,p,q,pale,fifths,flip,wave,bow};
}
// the outline metric: |x|^p+|y|^p to the 1/p (p = 2 is the plain distance)
export function metric(p){if(abs(p-2)<1e-6)return (x,y)=>Math.sqrt(x*x+y*y);
 return (x,y)=>pow(pow(abs(x),p)+pow(abs(y),p),1/p)}

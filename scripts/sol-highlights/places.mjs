// Where the Sun stands over a world on a date, near enough to place a camera (JPL approximate planet elements, ecliptic J2000;
// IAU poles and spins). The app works out its own places when a postcard opens: these only choose where to look from.
const T={mercury:[0.38709927,0.20563593,7.00497902,252.2503235,77.45779628,48.33076593,3.7e-7,1.906e-5,-0.00594749,149472.67411175,0.16047689,-0.12534081],
venus:[0.72333566,0.00677672,3.39467605,181.9790995,131.60246718,76.67984255,3.9e-6,-4.107e-5,-7.889e-4,58517.81538729,0.00268329,-0.27769418],
earth:[1.00000261,0.01671123,-1.531e-5,100.46457166,102.93768193,0,5.62e-6,-4.392e-5,-0.01294668,35999.37244981,0.32327364,0],
mars:[1.52371034,0.0933941,1.84969142,-4.55343205,-23.94362959,49.55953891,1.847e-5,7.882e-5,-0.00813131,19140.30268499,0.44441088,-0.29257343],
jupiter:[5.202887,0.04838624,1.30439695,34.39644051,14.72847983,100.47390909,-1.1607e-4,-1.3253e-4,-0.00183714,3034.74612775,0.21252668,0.20469106],
saturn:[9.53667594,0.05386179,2.48599187,49.95424423,92.59887831,113.66242448,-0.0012506,-5.0991e-4,0.00193609,1222.49362201,-0.41897216,-0.28867794],
uranus:[19.18916464,0.04725744,0.77263783,313.23810451,170.9542763,74.01692503,-0.00196176,-4.397e-5,-0.00242939,428.48202785,0.40805281,0.04240589],
neptune:[30.06992276,0.00859048,1.77004347,-55.12002969,44.96476227,131.78422574,2.6291e-4,5.105e-5,3.5372e-4,218.45945325,-0.32241464,-0.00508664],
pluto:[39.48211675,0.2488273,17.14001206,238.92903833,224.06891629,110.30393684,-3.1596e-4,5.17e-5,4.818e-5,145.20780515,-0.04062942,-0.01183482]};
const D=Math.PI/180;
export const secs=(iso)=>Math.round((Date.parse(iso)-Date.UTC(2000,0,1,12))/1000)+69;
export function helio(name,at_s){const t=at_s/86400/36525,e0=T[name];const [a,e,I,L,w,N]=[0,1,2,3,4,5].map(i=>e0[i]+e0[i+6]*t);
let M=((L-w)%360)*D,E=M;for(let i=0;i<20;i++)E=E-(E-e*Math.sin(E)-M)/(1-e*Math.cos(E));
const x=a*(Math.cos(E)-e),y=a*Math.sqrt(1-e*e)*Math.sin(E),o=(w-N)*D,n=N*D,i=I*D;
const co=Math.cos(o),so=Math.sin(o),cn=Math.cos(n),sn=Math.sin(n),ci=Math.cos(i),si=Math.sin(i);
return [(co*cn-so*sn*ci)*x+(-so*cn-co*sn*ci)*y,(co*sn+so*cn*ci)*x+(-so*sn+co*cn*ci)*y,so*si*x+co*si*y];}
export const unit=v=>{const n=Math.hypot(...v);return v.map(x=>x/n)};
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const add=(a,b,k=1)=>a.map((x,i)=>x+k*b[i]);
export const sunFrom=(n,s)=>unit(helio(n,s).map(x=>-x));
/** A direction `phase` degrees round from the sun (positive: toward the pole's left), raised `lift` toward the pole. */
export function from(sun,pole,phase,lift=0){const s=unit(add(sun,pole,-pole.reduce((q,p,i)=>q+p*sun[i],0)));const l=cross(pole,s);const p=phase*D,k=lift*D;
return unit([0,1,2].map(i=>Math.cos(k)*(Math.cos(p)*s[i]+Math.sin(p)*l[i])+Math.sin(k)*pole[i]));}
const SPIN={mercury:[281.01,61.45,329.5469,6.1385025],mars:[317.68143,52.8865,176.63,350.89198226],jupiter:[268.057,64.495,284.95,870.536],venus:[272.76,67.16,160.2,-1.4813688],earth:[0,90,190.147,360.9856235]};
const ec=v=>{const e=23.43928*D;return[v[0],Math.cos(e)*v[1]+Math.sin(e)*v[2],-Math.sin(e)*v[1]+Math.cos(e)*v[2]]};
export function axes(b,s){const [ra,de,w0,wd]=SPIN[b],d=s/86400,W=((w0+wd*d)%360)*D,a=ra*D,c=de*D;const z=[Math.cos(c)*Math.cos(a),Math.cos(c)*Math.sin(a),Math.sin(c)];const q=[-Math.sin(a),Math.cos(a),0],r=cross(z,q);const x=q.map((v,i)=>Math.cos(W)*v+Math.sin(W)*r[i]);return[ec(x),ec(z)];}
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
/** Where the sun is overhead: east longitude and latitude, degrees. */
export function sub(b,s){const [x,z]=axes(b,s),y=cross(z,x),u=sunFrom(b,s);return{lon:Math.atan2(dot(u,y),dot(u,x))/D,lat:Math.asin(dot(u,z))/D};}
/** The next second after s when the sun stands `h` degrees past noon over an east longitude. */
export function whenHour(b,s,lon,h,step=300){const g=t=>{let q=sub(b,t).lon;return((lon-q-h+540)%360+360)%360-180};let p=g(s);for(let t=s+step;;t+=step){const n=g(t);if(p*n<=0&&Math.abs(p)<90&&Math.abs(n)<90)return Math.round(t-step*Math.abs(n)/(Math.abs(p)+Math.abs(n)));p=n;}}
/** Round by east, the way to face from a place to see the Sun: degrees from north, and how high it stands. */
export function sunAt(b,s,lat,lon){const q=sub(b,s),la=lat*D,ls=q.lat*D,h=(q.lon-lon)*D;
return{heading:((Math.atan2(Math.sin(h)*Math.cos(ls),Math.cos(la)*Math.sin(ls)-Math.sin(la)*Math.cos(ls)*Math.cos(h))/D)+360)%360,height:Math.asin(Math.sin(la)*Math.sin(ls)+Math.cos(la)*Math.cos(ls)*Math.cos(h))/D};}
/** Straight above a place: from the world's middle, with north up. */
export function above(b,s,lat,lon){const [x,z]=axes(b,s),y=cross(z,x),c=Math.cos(lat*D);return{eye_dir:unit([0,1,2].map(i=>c*Math.cos(lon*D)*x[i]+c*Math.sin(lon*D)*y[i]+Math.sin(lat*D)*z[i])),up:z};}
/** From the Moon toward the Earth (Meeus's largest terms, good to a third of a degree). */
export function earthFromMoon(s){const T=s/86400/36525,sn=x=>Math.sin(x*D);
const L=218.316+481267.881*T,M=134.963+477198.868*T,F=93.272+483202.018*T,E=297.85+445267.111*T,S=357.529+35999.05*T;
const lon=(L+6.289*sn(M)-1.274*sn(M-2*E)+0.658*sn(2*E)-0.186*sn(S)-0.214*sn(2*M)-0.114*sn(2*F)-1.397*T)*D,lat=(5.128*sn(F)+0.281*sn(M+F)-0.278*sn(F-M)-0.173*sn(F-2*E))*D;
return[-Math.cos(lat)*Math.cos(lon),-Math.cos(lat)*Math.sin(lon),-Math.sin(lat)];}

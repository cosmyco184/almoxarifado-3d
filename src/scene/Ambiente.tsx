import type {Projeto} from '../store'
type V=[number,number,number]

export function Viga({de,ate,e=.055}:{de:V;ate:V;e?:number}){
 const d=ate.map((v,i)=>v-de[i]),len=Math.hypot(...d)
 return <mesh position={de.map((v,i)=>v+d[i]/2) as V} onUpdate={m=>m.lookAt(...ate)}>
  <boxGeometry args={[e,e,len]}/><meshLambertMaterial color="#6e5540"/>
 </mesh>
}

function PisoComVao({l,c,vl,vc}:{l:number;c:number;vl:number;vc:number}){
 const esp=.12, faixaZ=(c-vc)/2, faixaX=(l-vl)/2
 const MeshPiso=({x,z,w,d,color}:{x:number;z:number;w:number;d:number;color:string})=>
  w>0&&d>0?<mesh position={[x,-esp/2,z]}><boxGeometry args={[w,esp,d]}/><meshLambertMaterial color={color}/></mesh>:null
 const sx1=-6.5,sx2=-4.3,sz1=2.75,sz2=5.15
 const left=-l/2,right=l/2
 return <>
  <MeshPiso x={0} z={-(vc/2+faixaZ/2)} w={l} d={faixaZ} color="#a58a68"/>
  <MeshPiso x={(sx2+right)/2} z={vc/2+faixaZ/2} w={right-sx2} d={faixaZ} color="#97795a"/>
  <MeshPiso x={(left+sx1)/2} z={vc/2+faixaZ/2} w={sx1-left} d={faixaZ} color="#97795a"/>
  <MeshPiso x={(sx1+sx2)/2} z={(vc/2+sz1)/2} w={sx2-sx1} d={sz1-vc/2} color="#97795a"/>
  <MeshPiso x={(sx1+sx2)/2} z={(sz2+c/2)/2} w={sx2-sx1} d={c/2-sz2} color="#97795a"/>
  <MeshPiso x={-(vl/2+faixaX/2)} z={0} w={faixaX} d={vc} color="#ad9373"/>
  <MeshPiso x={vl/2+faixaX/2} z={0} w={faixaX} d={vc} color="#a58a68"/>
 </>
}
function BarrasLaterais({x,c}:{x:number;c:number}){
 return <>
  <Viga de={[x,.08,-c/2]} ate={[x,1.1,-c/2]}/>
  <Viga de={[x,.08,c/2]} ate={[x,1.1,c/2]}/>
  <Viga de={[x,.55,-c/2]} ate={[x,.55,c/2]}/>
  {Array.from({length:11},(_,i)=>{
   const z=-c/2+i*c/10
   return <Viga key={i} de={[x,.08,z]} ate={[x,1.1,z]}/>
  })}
 </>
}

function Trilho({x1,x2,z}:{x1:number;x2:number;z:number}){
 const comp=x2-x1,n=Math.max(2,Math.floor(comp/.45))
 return <>
  <Viga de={[x1,.55,z]} ate={[x2,.55,z]}/>
  <Viga de={[x1,.08,z]} ate={[x2,.08,z]}/>
  {Array.from({length:n+1},(_,i)=>{
   const x=x1+i*comp/n
   return <Viga key={i} de={[x,.08,z]} ate={[x,1.1,z]}/>
  })}
 </>
}

function GuardaVao({l,c,gap}:{l:number;c:number;gap:number}){
 return <>
  <BarrasLaterais x={-l/2} c={c}/>
  <BarrasLaterais x={l/2} c={c}/>
  <Trilho x1={-l/2} x2={l/2} z={c/2}/>
  {/* Interrupção de 1,5 m no lado voltado à prateleira */}
  <Trilho x1={-l/2} x2={-gap/2} z={-c/2}/>
  <Trilho x1={gap/2} x2={l/2} z={-c/2}/>
 </>
}

export default function Ambiente({piso:{l,c,parede:h,cumeeira:t},telhado}:{piso:Projeto['piso'];telhado:boolean}){
 const vl=7.65,vc=4.5,tes=Math.ceil(c/2.5),ang=Math.atan2(t-h,l/2)
 return <group>
  <PisoComVao l={l} c={c} vl={vl} vc={vc}/>
  {/* Paredes perimetrais ficam invisíveis para manter a navegação livre.
      O guarda-corpo abaixo protege somente o vão central. */}
  <GuardaVao l={vl} c={vc} gap={1.5}/>
  {telhado&&<>
   {Array.from({length:tes+1},(_,i)=>{const z=-c/2+i*c/tes;return <group key={i}>
    <Viga de={[-l/2,h,z]} ate={[l/2,h,z]}/>
    <Viga de={[0,h,z]} ate={[0,t,z]}/>
    <Viga de={[-l/2,h,z]} ate={[0,t,z]}/>
    <Viga de={[l/2,h,z]} ate={[0,t,z]}/>
   </group>})}
   <Viga de={[0,t,-c/2]} ate={[0,t,c/2]}/>
   {[-1,1].map(s=><group key={s} position={[s*l/4,(h+t)/2+.1,0]} rotation={[0,0,-s*ang]}>
    <mesh><boxGeometry args={[Math.hypot(l/2,t-h),.03,c]}/><meshLambertMaterial color="#5d5a54" transparent opacity={.55}/></mesh>
   </group>)}
  </>}
 </group>
}

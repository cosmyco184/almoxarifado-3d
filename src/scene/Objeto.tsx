import {useState} from 'react'
import {TransformControls} from '@react-three/drei'
import type {Group} from 'three'
import {colunas,type Obj} from '../store'
import Sacaria,{Pallet} from './Sacaria'
type V=[number,number,number]
const Caixa=({p,s,c}:{p:V;s:V;c:string})=><mesh position={p}><boxGeometry args={s}/><meshLambertMaterial color={c}/></mesh>
function Forma({o}:{o:Obj}){
 const {l,a,p}=o
 if(o.tipo==='parede')return <Caixa p={[0,a/2,0]} s={[l,a,p]} c="#dedbd2"/>
 if(o.tipo==='guarda'){const n=Math.max(1,Math.round(l/1.2));return <>
  {Array.from({length:n+1},(_,i)=><Caixa key={i} p={[-l/2+i*l/n,a/2,0]} s={[.05,a,p]} c="#6e3f35"/>)}
  {[.35,.65,1].map(f=><Caixa key={f} p={[0,a*f,0]} s={[l,.04,.04]} c="#6e3f35"/>)}</>}
 if(o.tipo==='estante'){const col=colunas(o);return <>
  {Array.from({length:col+1},(_,i)=>[-1,1].map(s=><Caixa key={`${i}${s}`} p={[-l/2+i*l/col,a/2,s*p/2]} s={[.07,a,.07]} c="#6b4226"/>))}
  {Array.from({length:o.niveis},(_,n)=>{const y=.15+n*(a-.15)/o.niveis;return <group key={n}>
   <Caixa p={[0,y,0]} s={[l,.04,p]} c="#b58a4f"/><Caixa p={[0,y+.07,p/2]} s={[l,.12,.03]} c="#c49a5c"/>
   {Array.from({length:col*3},(_,i)=><mesh key={i} position={[-l/2+(i+.5)*l/(col*3),y+.12,0]} rotation={[Math.PI/2,0,(i%3-1)*.5]}>
    <cylinderGeometry args={[.08,.08,p*.6,6]}/><meshLambertMaterial color="#c9cbbd"/></mesh>)}</group>})}</>}
 if(o.tipo==='escada'){
  const n=8,prof=p/n,esp=.09
  return <>
   {Array.from({length:n},(_,i)=>{
    const topo=-((n-i)/n)*a
    const z=-p/2+(i+.5)*prof
    return <Caixa key={i} p={[0,topo-esp/2,z]} s={[l,esp,prof+.015]} c="#987451"/>
   })}
   {[-1,1].map(side=><group key={side} position={[side*(l/2-.07),0,0]}>
    <mesh position={[0,-a/2,0]} rotation={[Math.atan2(-a,p),0,0]}>
     <boxGeometry args={[.12,Math.hypot(a,p),.12]}/><meshLambertMaterial color="#65472f"/>
    </mesh>
   </group>)}
  </>
 }
 if(o.tipo==='caixas'){
  // Caixas de mercadorias empilhadas em fileiras; cada caixa é uma unidade visual.
  const bw=.62,bh=.48,bd=.52,gap=.035
  const nx=Math.max(1,Math.floor((l+gap)/(bw+gap)))
  const nz=Math.max(1,Math.floor((p+gap)/(bd+gap)))
  const ny=Math.max(1,Math.floor((a+gap)/(bh+gap)))
  const tons=['#b98b55','#c69a62','#ad7d49','#d0a36b']
  return <>{Array.from({length:nx*nz*ny},(_,i)=>{
   const ix=i%nx,iz=Math.floor(i/nx)%nz,iy=Math.floor(i/(nx*nz))
   const x=-l/2+(ix+.5)*l/nx,z=-p/2+(iz+.5)*p/nz,y=iy*(a/ny)+(a/ny)/2
   return <group key={i} position={[x,y,z]}>
    <Caixa p={[0,0,0]} s={[l/nx-gap,a/ny-gap,p/nz-gap]} c={tons[(ix+iz+iy)%tons.length]}/>
    <Caixa p={[0,a/ny*.18,0]} s={[.045,a/ny*.36,p/nz*.92]} c="#d8bd91"/>
    <Caixa p={[0,a/ny*.505,0]} s={[l/nx*.32,.012,p/nz*.94]} c="#e0c99f"/>
   </group>
  })}</>
 }
 if(o.tipo==='sacaria')return <Sacaria o={o}/>
 if(o.tipo==='pallet')return <Pallet l={l} p={p}/>
 const n=Math.max(1,Math.round(a/.35))
 return <>{Array.from({length:n},(_,i)=><group key={i} position={[0,(i+.5)*a/n,0]} rotation={[0,i*.8,0]}>
  <mesh><cylinderGeometry args={[l*.35,l*.35,a/n*.92,8]}/><meshLambertMaterial color="#555b5c"/></mesh>
  <mesh rotation={[0,0,Math.PI/2]}><cylinderGeometry args={[.08,.08,l,6]}/><meshLambertMaterial color="#444a4b"/></mesh></group>)}</>
}
export type Modo='translate'|'rotate'|'scale'
export default function Objeto({o,sel,editar,modo,snap,onSel,onChange,interativo=true}:{o:Obj;sel:boolean;editar:boolean;modo:Modo;snap:boolean;onSel:()=>void;onChange:(o:Obj)=>void;interativo?:boolean}){
 const [g,setG]=useState<Group|null>(null)
 return <>
  <group ref={setG} position={[o.x,0,o.z]} rotation={[0,o.rot,0]} onClick={interativo ? e=>{e.stopPropagation();onSel()} : undefined}>
   <Forma o={o}/>
   {sel&&<mesh position={[0,o.a/2,0]} raycast={()=>null}><boxGeometry args={[o.l+.08,o.a+.08,o.p+.08]}/><meshBasicMaterial color="#2f7df6" wireframe/></mesh>}
  </group>
  {interativo&&sel&&editar&&g&&<TransformControls object={g} mode={modo}
   showX={modo!=='rotate'} showZ={modo!=='rotate'} showY={modo!=='translate'}
   translationSnap={snap?.25:null} rotationSnap={snap?Math.PI/12:null} scaleSnap={snap?.1:null}
   onMouseUp={()=>{const s=g.scale,d=(v:number,k:number)=>Math.max(.05,+(v*Math.abs(k)).toFixed(2))
    const r=Math.atan2(2*g.quaternion.y*g.quaternion.w,1-2*g.quaternion.y**2)
    onChange({...o,x:g.position.x,z:g.position.z,rot:r,l:d(o.l,s.x),a:d(o.a,s.y),p:d(o.p,s.z)});s.set(1,1,1)}}/>}
 </>
}

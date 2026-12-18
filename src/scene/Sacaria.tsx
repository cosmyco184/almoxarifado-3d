import { useLayoutEffect, useMemo, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import { InstancedMesh, Object3D, SphereGeometry, Vector3 } from 'three'
import type { Material, Obj } from '../store'

const SC = .62, SL = .4, SA = .15, ESTRADO = .14
export const MATERIAIS: Record<Material, { nome: string; cor: string; faixa: string }> = {
  cimento: { nome: 'Cimento', cor: '#a9a59b', faixa: '#7c2d2d' },
  argamassa: { nome: 'Argamassa', cor: '#c9b48f', faixa: '#4b5563' },
  conexoes: { nome: 'Conexões (CAP etc.)', cor: '#e8e7e2', faixa: '#2456a6' },
  outro: { nome: 'Outro material', cor: '#9aa7b0', faixa: '#475569' },
}

// Um saco é uma esfera "achatada nos cantos": fica arredondada sem parecer caixa
const geo = new SphereGeometry(1, 12, 8)
const v = new Vector3(), pa = geo.attributes.position
for (let i = 0; i < pa.count; i++) {
  v.fromBufferAttribute(pa, i)
  const f = (n: number, e: number) => Math.sign(n) * Math.abs(n) ** e
  pa.setXYZ(i, f(v.x, .5), f(v.y, .8), f(v.z, .5))
}
geo.computeVertexNormals()

function posicoes(o: Obj) {
  const porCamada = Math.max(1, Math.floor(o.l / SC)) * Math.max(1, Math.floor(o.p / SL))
  const total = Math.min(300, o.sacos ?? porCamada * Math.max(1, Math.round(o.a / SA)))
  const lista: { x: number; y: number; z: number; r: number }[] = []
  for (let c = 0; lista.length < total; c++) {
    const gira = !!o.amarrado && c % 2 === 1
    const w = gira ? SL : SC, d = gira ? SC : SL
    const nx = Math.max(1, Math.floor(o.l / w)), nz = Math.max(1, Math.floor(o.p / d))
    for (let i = 0; i < nx * nz && lista.length < total; i++) lista.push({
      x: (i % nx - (nx - 1) / 2) * w, z: (Math.floor(i / nx) - (nz - 1) / 2) * d,
      y: (o.pallet ? ESTRADO : 0) + (c + .5) * SA * .92,
      r: (gira ? Math.PI / 2 : 0) + ((i * 7 + c * 3) % 5 - 2) * .025,
    })
  }
  return { lista, camadas: lista.length ? Math.ceil((lista[lista.length - 1].y - (o.pallet ? ESTRADO : 0)) / (SA * .92)) : 1 }
}
export const alturaSacaria = (o: Obj) => +((o.pallet ? ESTRADO : 0) + posicoes(o).camadas * SA * .92).toFixed(3)

export function Pallet({ l, p }: { l: number; p: number }) {
  return <>{[-.42, 0, .42].map(k => <mesh key={k} position={[0, .045, k * p]}><boxGeometry args={[l, .09, p * .13]} /><meshLambertMaterial color="#8a6a45" /></mesh>)}
    {[-.4, -.2, 0, .2, .4].map(k => <mesh key={k} position={[k * l, .115, 0]}><boxGeometry args={[l * .15, .05, p]} /><meshLambertMaterial color="#b08d60" /></mesh>)}</>
}

export default function Sacaria({ o }: { o: Obj }) {
  const corpos = useRef<InstancedMesh>(null), faixas = useRef<InstancedMesh>(null)
  const invalidate = useThree(s => s.invalidate)
  const lista = useMemo(() => posicoes(o).lista, [o.l, o.p, o.a, o.sacos, o.amarrado, o.pallet])
  const m = MATERIAIS[o.material ?? 'conexoes']
  useLayoutEffect(() => {
    const d = new Object3D()
    lista.forEach((s, i) => {
      d.position.set(s.x, s.y, s.z); d.rotation.set(0, s.r, 0); d.scale.set(SC * .49, SA * .52, SL * .48); d.updateMatrix()
      corpos.current!.setMatrixAt(i, d.matrix)
      d.position.y += SA * .52; d.scale.set(.09, .008, SL * .7); d.updateMatrix()
      faixas.current!.setMatrixAt(i, d.matrix)
    })
    for (const r of [corpos.current!, faixas.current!]) { r.instanceMatrix.needsUpdate = true; r.computeBoundingSphere() }
    invalidate()
  }, [lista, invalidate])
  return <>
    {o.pallet && <Pallet l={o.l} p={o.p} />}
    <instancedMesh key={`c${lista.length}`} ref={corpos} args={[geo, undefined, lista.length]}><meshLambertMaterial color={m.cor} /></instancedMesh>
    <instancedMesh key={`f${lista.length}`} ref={faixas} args={[undefined, undefined, lista.length]}><boxGeometry /><meshLambertMaterial color={m.faixa} /></instancedMesh>
  </>
}

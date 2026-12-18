import { Html } from '@react-three/drei'
import { colunas, noChao, type Obj } from '../store'

export type Posicao = { objectId: string; divisao: number; nivel: number }

// Mesma conta usada para desenhar a estante em Objeto.tsx
const alturaNivel = (o: Obj) => (o.a - .15) / o.niveis

export default function Atribuicao({ o, pos, onDivisao }: { o: Obj; pos: Posicao | null; onDivisao: (divisao: number) => void }) {
  const col = colunas(o), w = o.l / col, h = alturaNivel(o)
  const ativa = pos?.objectId === o.id ? pos : null
  const x = (d: number) => -o.l / 2 + (d - .5) * w
  if (noChao(o)) return <group position={[o.x, o.a / 2, o.z]} rotation={[0, o.rot, 0]}>
    <mesh onClick={e => { e.stopPropagation(); if (e.delta <= 5) onDivisao(1) }}>
      <boxGeometry args={[o.l + .1, o.a + .1, o.p + .1]} />
      <meshBasicMaterial color="#2563eb" transparent opacity={ativa ? .5 : .12} depthWrite={false} />
    </mesh>
  </group>
  return <group position={[o.x, 0, o.z]} rotation={[0, o.rot, 0]}>
    {/* volume invisível que recebe o clique */}
    <mesh position={[0, o.a / 2, 0]} onClick={e => {
      e.stopPropagation()
      if (e.delta > 5) return // foi giro de câmera, não clique
      const local = e.object.worldToLocal(e.point.clone())
      onDivisao(Math.min(col, Math.max(1, Math.floor((local.x + o.l / 2) / w) + 1)))
    }}>
      <boxGeometry args={[o.l + .1, o.a + .1, o.p + .1]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
    {Array.from({ length: col }, (_, i) => <Html key={i} position={[x(i + 1), o.a + .2, 0]} center style={{ pointerEvents: 'none' }}>
      <span className={`rounded px-1.5 text-xs font-bold ${ativa?.divisao === i + 1 ? 'bg-blue-600 text-white' : 'bg-white text-slate-700'}`}>{i + 1}</span>
    </Html>)}
    {ativa && <mesh raycast={() => null} position={[x(ativa.divisao), ativa.nivel ? .15 + (ativa.nivel - .5) * h : o.a / 2, 0]}>
      <boxGeometry args={[w - .04, ativa.nivel ? h - .03 : o.a, o.p + .14]} />
      <meshBasicMaterial color="#2563eb" transparent opacity={.55} depthWrite={false} />
    </mesh>}
  </group>
}

import { useState, type FormEvent } from 'react'
import { Html } from '@react-three/drei'
import { BoxGeometry } from 'three'
import { supabase } from '../lib/supabase'
import { colunas, noChao, type Obj } from '../store'

export type Achado = { id: string; code: string; description: string; brand: string | null }
export type Endereco = { object_id: string; shelf_number: number; level_number: number }

// Centro (no mundo) de uma divisão/nível, usando a mesma geometria do desenho
export function centro(o: Obj, divisao: number, nivel: number): [number, number, number] {
  const x = -o.l / 2 + (divisao - .5) * o.l / colunas(o)
  return [o.x + x * Math.cos(o.rot), .15 + (nivel - .5) * (o.a - .15) / o.niveis, o.z - x * Math.sin(o.rot)]
}

export function Destaque({ o, e }: { o: Obj; e: Endereco }) {
  const chao = noChao(o)
  const tam: [number, number, number] = chao ? [o.l + .12, o.a + .12, o.p + .12] : [o.l / colunas(o) - .04, (o.a - .15) / o.niveis - .03, o.p + .14]
  return <group position={chao ? [o.x, o.a / 2, o.z] : centro(o, e.shelf_number, e.level_number)} rotation={[0, o.rot, 0]}>
    <mesh raycast={() => null}><boxGeometry args={tam} /><meshBasicMaterial color="#ffd400" transparent opacity={chao ? .3 : .6} depthWrite={false} /></mesh>
    <lineSegments raycast={() => null} renderOrder={2}><edgesGeometry args={[new BoxGeometry(...tam)]} /><lineBasicMaterial color="#dc2626" depthTest={false} /></lineSegments>
    <Html position={[0, tam[1] / 2 + .25, 0]} center style={{ pointerEvents: 'none' }}>
      <span className="whitespace-nowrap rounded bg-blue-700 px-2 py-1 text-xs font-bold text-white shadow">{chao ? o.nome : `Divisão ${e.shelf_number} • Nível ${e.level_number}`}</span>
    </Html>
  </group>
}

export default function Localizador({ pronto, onEncontrar, onLimpar }: {
  pronto: boolean
  onEncontrar: (p: Achado, e: Endereco | null) => Promise<string>
  onLimpar: () => void
}) {
  const [texto, setTexto] = useState('')
  const [lista, setLista] = useState<Achado[]>([])
  const [msg, setMsg] = useState('')
  const [ocupado, setOcupado] = useState(false)

  async function escolher(p: Achado) {
    if (!supabase) return
    setOcupado(true); setLista([])
    const { data, error } = await supabase.from('product_locations').select('object_id, shelf_number, level_number').eq('product_id', p.id).maybeSingle()
    if (error) setMsg('Erro ao consultar a localização: ' + error.message)
    else {
      const texto = await onEncontrar(p, data as Endereco | null)
      const s = await supabase.from('stock_balances').select('quantity').eq('product_id', p.id)
      const saldo = s.error ? 'não foi possível consultar' : !s.data.length ? 'sem saldo registrado' : s.data.reduce((t, x) => t + Number(x.quantity), 0).toLocaleString('pt-BR')
      setMsg(`${texto}\nEstoque no sistema: ${saldo}`)
    }
    setOcupado(false)
  }

  async function buscar(ev: FormEvent) {
    ev.preventDefault()
    const t = texto.trim()
    if (!supabase || !t) return
    setOcupado(true); setLista([]); setMsg(''); onLimpar()
    const base = () => supabase!.from('products').select('id, code, description, brand').eq('active', true)
    // código exato tem prioridade
    let r = await base().eq('code', t)
    if (!r.error && !r.data?.length) {
      const v = `"%${t.replace(/[\\"]/g, '\\$&')}%"`
      r = await base().or(`code.ilike.${v},description.ilike.${v},brand.ilike.${v}`).order('description').limit(20)
    }
    setOcupado(false)
    if (r.error) setMsg('Erro na pesquisa: ' + r.error.message)
    else if (!r.data.length) setMsg(`Nenhum produto encontrado para "${t}".`)
    else if (r.data.length === 1) await escolher(r.data[0] as Achado)
    else { setLista(r.data as Achado[]); setMsg(r.data.length === 20 ? 'Mostrando os 20 primeiros. Digite mais para refinar.' : 'Escolha o produto:') }
  }

  return <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
    <form onSubmit={buscar} className="flex flex-wrap gap-2">
      <input aria-label="Pesquisar produto" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500" placeholder="Código, nome, descrição ou marca" value={texto} onChange={e => setTexto(e.target.value)} />
      <button disabled={!pronto || ocupado} className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-bold text-white disabled:opacity-50">{ocupado ? 'Procurando...' : 'ENCONTRAR'}</button>
    </form>
    {msg && <p aria-live="polite" className="mt-2 whitespace-pre-line text-sm font-semibold text-slate-700">{msg}</p>}
    {lista.map(p => <button key={p.id} onClick={() => void escolher(p)} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-left text-sm hover:bg-blue-50"><b>{p.code}</b> — {p.description}{p.brand ? ` (${p.brand})` : ''}</button>)}
  </section>
}

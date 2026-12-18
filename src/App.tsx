import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Vector3 } from 'three'
import Localizador, { Destaque, centro, type Achado, type Endereco } from './scene/Localizador'
import { OrbitControls, Grid } from '@react-three/drei'
import Ambiente from './scene/Ambiente'
import Objeto, { type Modo } from './scene/Objeto'
import { MATERIAIS, alturaSacaria } from './scene/Sacaria'
import { Html } from '@react-three/drei'
import Atribuicao, { type Posicao } from './scene/Atribuicao'
import { carregar, salvar, inicial, novo, type Obj, type Tipo, type Projeto, colunas, noChao, type Material } from './store'
import { isSupabaseConfigured, supabase } from './lib/supabase'
import ImportProducts from './ImportProducts'
import StockUpdate from './StockUpdate'
import StockHistory from './StockHistory'
import StockReport from './StockReport'

type Page = 'dashboard' | 'products' | 'scene' | 'movements' | 'locations' | 'team' | 'import' | 'audit' | 'stock-update' | 'stock-history' | 'stock-report'
type AuditRecord = {
  id: string
  product_id: string
  product_code: string
  product_description: string
  administrador: string | null
  deleted_at: string
}
type Product = {
  id: string
  code: string
  description: string
  category: string | null
  diameter_mm: number | null
  brand: string | null
  manufacturer_code?: string | null
  unit: string
  storage_type: string | null
  pieces_per_package: number | null
  active: boolean
  notes: string | null
  created_by?: string | null
  created_at?: string
  updated_at?: string | null
}
type ProductLocation = {
  id: string
  product_id: string
  object_id: string
  shelf_number: number
  level_number: number
}
type Location = {
  id: string
  code: string
  name: string
  location_type: string | null
  description: string | null
  active: boolean
  created_at?: string
}
type Balance = { id: string; product_id: string; location_id: string; quantity: number; update_at?: string }
type Movement = {
  id: string
  product_id: string
  movement_type: string
  quantity: number
  from_location_id: string | null
  to_location_id: string | null
  destination_description: string | null
  note: string | null
  created_by: string | null
  created_at: string
}
type Profile = { id: string; full_name: string | null; role: string; active: boolean }
type ProductDraft = {
  code: string
  description: string
  category: string
  diameter_mm: string
  brand: string
  unit: string
  storage: string
  pieces_per_package: string
  active: boolean
  notes: string
}

const EMPTY_PRODUCT: ProductDraft = {
  code: '', description: '', category: '', diameter_mm: '', brand: '', unit: 'UN',
storage: '', pieces_per_package: '', active: true, notes: '',}
const inputClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100'
const labelClass = 'mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500'

type Foco = { alvo: [number, number, number]; pos: [number, number, number] }

function Camera({ topo, foco }: { topo: boolean; foco: Foco | null }) {
  const camera = useThree(s => s.camera)
  const invalidate = useThree(s => s.invalidate)
  const controles = useRef<any>(null)
  const destino = useRef<{ alvo: Vector3; pos: Vector3 } | null>(null)
  useEffect(() => {
    destino.current = null
    camera.position.set(...(topo ? [0, 18, 0.01] : [-6, 5.5, 10]) as [number, number, number])
    camera.lookAt(0, 0, 0)
    controles.current?.target.set(0, 0, 0)
    controles.current?.update()
    invalidate()
  }, [topo, camera, invalidate])
  useEffect(() => {
    destino.current = foco && { alvo: new Vector3(...foco.alvo), pos: new Vector3(...foco.pos) }
    invalidate()
  }, [foco, invalidate])
  useFrame((_, delta) => {
    const d = destino.current, c = controles.current
    if (!d || !c) return
    const k = 1 - Math.exp(-5 * Math.min(delta, .1))
    camera.position.lerp(d.pos, k)
    c.target.lerp(d.alvo, k)
    c.update()
    if (camera.position.distanceTo(d.pos) < .02) destino.current = null
    else invalidate()
  })
  return <OrbitControls ref={controles} key={String(topo)} makeDefault enableRotate={!topo} onStart={() => { destino.current = null }} />
}

function Num({ r, v, set, passo = 0.1, min }: { r: string; v: number; set: (n: number) => void; passo?: number; min?: number }) {
  return <label className="flex items-center justify-between gap-2 text-xs font-medium text-slate-600">
    {r}
    <input type="number" step={passo} min={min} value={Number.isFinite(v) ? +v.toFixed(2) : 0} className="w-24 rounded border border-slate-300 px-2 py-1 text-sm text-slate-800"
      onChange={e => { const n = e.target.valueAsNumber; if (Number.isFinite(n) && (min === undefined || n >= min)) set(n) }} />
  </label>
}

function Button({ children, onClick, kind = 'light', disabled = false, type = 'button' }: {
  children: ReactNode; onClick?: () => void; kind?: 'light' | 'primary' | 'danger' | 'ghost'; disabled?: boolean; type?: 'button' | 'submit'
}) {
  const styles = {
    light: 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50',
    primary: 'bg-blue-600 text-white hover:bg-blue-700',
    danger: 'bg-red-50 text-red-700 border border-red-100 hover:bg-red-100',
    ghost: 'bg-transparent text-slate-600 hover:bg-slate-100',
  }
  return <button type={type} onClick={onClick} disabled={disabled} className={`inline-flex items-center justify-center rounded-lg px-3 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${styles[kind]}`}>{children}</button>
}


function StatCard({ title, value, detail, icon }: { title: string; value: string | number; detail: string; icon: string }) {
  return (
    <div className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-lg">
      <div className="relative flex items-center justify-between">
        <span className="text-sm font-semibold text-slate-500">{title}</span>
        <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-xl text-blue-700">
          {icon}
        </span>
      </div>
      <div className="relative mt-5 text-3xl font-extrabold tracking-tight text-slate-900">
        {value}
      </div>
      <div className="relative mt-2 flex items-center gap-2">
        <span className="h-1.5 w-1.5 rounded-full bg-red-600" />
        <p className="text-xs font-medium text-slate-500">{detail}</p>
      </div>
      <div className="absolute bottom-0 left-0 h-1 w-0 bg-red-600 transition-all duration-300 group-hover:w-full" />
    </div>
  )
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-5 py-10 text-center">
    <div className="text-sm font-semibold text-slate-700">{title}</div>
    <p className="mt-1 text-sm text-slate-500">{detail}</p>
  </div>
}

  function ScenePage({
  products,
  productLocations,
  setProductLocations,
  userId,
  profile,
  onLocationsUpdated,
}: {
  products: Product[]
  productLocations: ProductLocation[]
  setProductLocations: React.Dispatch<React.SetStateAction<ProductLocation[]>>
  userId: string
  profile: Profile | null
  onLocationsUpdated: () => void
}) {
    const [proj, setProj] = useState<Projeto>(() => carregar())
    const [layoutLoading, setLayoutLoading] = useState(true)
    useEffect(() => { void carregarLayout() }, [userId])

    async function carregarLayout(): Promise<Projeto | null> {
      if (!supabase) return null
      setLayoutLoading(true); setErroLayout('')
      const { data, error } = await supabase.from('warehouse_layout').select('layout, updated_at').eq('id', 'main')
        .abortSignal(AbortSignal.timeout(15000)).maybeSingle()
      setLayoutLoading(false)
      if (error) {
        setErroLayout(error.code === '42501' ? 'O banco não deu permissão para ler o layout (tabela warehouse_layout). Rode o arquivo supabase/permissoes_localizacao.sql e tente novamente.' : 'Erro ao carregar o layout: ' + error.message)
        return null
      }
      if (!data?.layout) { setVersao(null); setMsg('Ainda não existe um layout compartilhado.'); return null }
      const layout = data.layout as Projeto
      try {
        const local = localStorage.getItem('almox-v8')
        if (local && !localStorage.getItem('almox-v8-backup')) localStorage.setItem('almox-v8-backup', local)
      } catch {}
      setProj(layout); salvar(layout); setPublicado(JSON.stringify(layout)); setVersao(data.updated_at)
      setMsg('Layout compartilhado carregado.')
      return layout
    }
    const [id, setId] = useState('')
    const [versao, setVersao] = useState<string | null>(null)
    const [erroLayout, setErroLayout] = useState('')
    const [foco, setFoco] = useState<Foco | null>(null)
    const [achado, setAchado] = useState<{ p: Achado; e: Endereco } | null>(null)
    const [publicando, setPublicando] = useState(false)
    const isAdmin = profile?.role === 'admin' && profile.active
    const [editar, setEditar] = useState(false)
    const [modo, setModo] = useState<Modo>('translate')
    const [snap, setSnap] = useState(true)
    const [topo, setTopo] = useState(false)
    const [telhado, setTelhado] = useState(false)
    const [msg, setMsg] = useState('')
    const o = proj.objetos.find(x => x.id === id)
    const [publicado, setPublicado] = useState('')
    const [atribuindo, setAtribuindo] = useState(false)
    const [produtoId, setProdutoId] = useState('')
    const [busca, setBusca] = useState('')
    const [pos, setPos] = useState<Posicao | null>(null)
    const [gravando, setGravando] = useState(false)
    const [sincronizandoLocais, setSincronizandoLocais] = useState(false)
    const [aviso, setAviso] = useState('')
    const normal = (json: string) => json && JSON.stringify(JSON.parse(json), (k, v) => typeof v !== 'number' ? v : k === 'rot' ? [Math.cos(v).toFixed(4), Math.sin(v).toFixed(4)] : +v.toFixed(4))
    const alterado = normal(JSON.stringify(proj)) !== normal(publicado)
    // Uma posição salva precisa continuar existindo e significando o mesmo lugar
    const quebraVinculos = (novoProj: Projeto) => productLocations.some(v => {
      const antes = proj.objetos.find(x => x.id === v.object_id)
      const depois = novoProj.objetos.find(x => x.id === v.object_id)
      return !!antes && (!depois || antes.tipo === 'estante') && (!depois || depois.niveis !== antes.niveis || colunas(depois) !== colunas(antes))
    })
    const nomeDe = (objectId: string) => proj.objetos.find(x => x.id === objectId)?.nome ?? 'objeto não encontrado no layout'
    const atual = productLocations.find(v => v.product_id === produtoId)
    const produto = products.find(p => p.id === produtoId)
    const termo = busca.trim().toLocaleLowerCase()
    const achados = products.filter(p => p.active !== false && (p.id === produtoId || `${p.code} ${p.description} ${p.brand ?? ''}`.toLocaleLowerCase().includes(termo)))
    const estante = proj.objetos.find(x => x.id === pos?.objectId)

    async function salvarPosicao() {
      if (!supabase || !isAdmin || !produto || !pos || !pos.nivel || !estante || alterado) return
      if (pos.divisao > colunas(estante) || pos.nivel > estante.niveis) return
      if (!window.confirm(`${atual ? 'Mudar' : 'Salvar'} a posição de ${produto.code} - ${produto.description} para ${estante.nome}${noChao(estante) ? ' (no chão)' : `, divisão ${pos.divisao}, nível ${pos.nivel}`}?`)) return
      setGravando(true)
      const { data, error } = await supabase.from('product_locations').upsert(
        { product_id: produto.id, object_id: pos.objectId, shelf_number: pos.divisao, level_number: pos.nivel, updated_at: new Date().toISOString() },
        { onConflict: 'product_id' },
      ).select().single()
      setGravando(false)
      if (error) { const detalhe = [error.message, error.details, error.hint, error.code ? `código ${error.code}` : ''].filter(Boolean).join(' • '); setAviso('Falha ao salvar localização: ' + detalhe); return }
      setProductLocations(l => [...l.filter(v => v.product_id !== produto.id), data as ProductLocation])
      setAviso('Localização salva.')
      setPos(null)
    }
    async function removerPosicao() {
      if (!supabase || !isAdmin || !produto || !atual || gravando) return

      if (!window.confirm(
        `Remover ${produto.code} - ${produto.description} da localização ${nomeDe(atual.object_id)}? O produto e seu saldo serão preservados.`
      )) return

      setGravando(true)
      setAviso('')

      const { error } = await supabase
        .from('product_locations')
        .delete()
        .eq('product_id', produto.id)

      setGravando(false)

      if (error) {
        setAviso('Falha ao remover localização: ' + error.message)
        return
      }

      setProductLocations(l => l.filter(v => v.product_id !== produto.id))
      setPos(null)
      setAviso('Localização removida. Produto e saldo preservados.')
    }
    // Gera endereços operacionais a partir das posições reais do layout 3D publicado.
    async function sincronizarLocais() {
      if (!supabase || !isAdmin || !versao || alterado || layoutLoading || sincronizandoLocais) return
      const registros: Array<{ code: string; name: string; location_type: string; description: string; scene_object_id: string; active: boolean }> = []
      for (const objeto of proj.objetos) {
        if (objeto.tipo === 'estante') {
          for (let divisao = 1; divisao <= colunas(objeto); divisao++) {
            for (let nivel = 1; nivel <= objeto.niveis; nivel++) {
              const prefixo = objeto.id.replace(/-/g, '').slice(0, 8).toUpperCase()
              registros.push({
                code: `LOC-${prefixo}-D${String(divisao).padStart(2, '0')}-N${String(nivel).padStart(2, '0')}`,
                name: `${objeto.nome} • Divisão ${divisao} • Nível ${nivel}`,
                location_type: 'prateleira',
                description: `Endereço gerado pelo layout 3D. Divisão ${divisao} de ${colunas(objeto)}; nível ${nivel} de ${objeto.niveis}.`,
                scene_object_id: `${objeto.id}|div:${divisao}|nivel:${nivel}`,
                active: true,
              })
            }
          }
        } else if (noChao(objeto)) {
          const prefixo = objeto.id.replace(/-/g, '').slice(0, 8).toUpperCase()
          const tipo = objeto.tipo === 'sacaria' ? 'fileira_sacaria' : objeto.tipo === 'caixas' ? 'area_caixas' : 'outro'
          registros.push({
            code: `LOC-${prefixo}-CHAO`,
            name: objeto.nome,
            location_type: tipo,
            description: 'Área de armazenamento no chão, vinculada ao objeto do layout 3D.',
            scene_object_id: `${objeto.id}|chao`,
            active: true,
          })
        }
      }
      if (!registros.length) { setMsg('O layout não possui estantes, sacarias, caixas ou pallets cadastráveis.'); return }
      const confirmado = window.confirm(`Serão criados ou atualizados ${registros.length} endereços com base no layout 3D publicado. Nenhum saldo ou histórico será alterado. Continuar?`)
      if (!confirmado) return
      setSincronizandoLocais(true)
      const { error } = await supabase.from('locations').upsert(registros, { onConflict: 'code' })
      setSincronizandoLocais(false)
      if (error) { setMsg('Não foi possível gerar os locais: ' + error.message); return }
      setMsg(`${registros.length} endereços do layout foram criados/atualizados com sucesso.`)
      onLocationsUpdated()
    }

    const limpar = () => { setAchado(null); setFoco(null) }
    async function encontrar(p: Achado, e: Endereco | null) {
      const titulo = `${p.code} — ${p.description}`
      limpar()
      if (!e) return `${titulo}\nEste produto ainda não tem localização cadastrada.`
      // busca o layout mais recente, sem descartar alterações ainda não salvas
      const layout = versao && alterado ? proj : await carregarLayout()
      if (!layout) return `${titulo}\nNão há layout publicado disponível para mostrar a posição.`
      const o = layout.objetos.find(x => x.id === e.object_id)
      if (o && noChao(o)) {
        const d = Math.max(3.2, Math.max(o.l, o.p) * 1.4), lado = o.z > 0 ? -1 : 1
        setTopo(false); setEditar(false); setAtribuindo(false); setId(''); setPos(null)
        setAchado({ p, e })
        setFoco({ alvo: [o.x, o.a / 2, o.z], pos: [o.x + (o.x > 0 ? -d : d) * .7, o.a + d * .7, o.z + lado * d * .7] })
        return `${titulo}\nNo chão: ${o.nome}`
      }
      if (!o || o.tipo !== 'estante' || e.shelf_number < 1 || e.shelf_number > colunas(o) || e.level_number < 1 || e.level_number > o.niveis)
        return `${titulo}\nA posição salva não existe mais no layout. Peça ao administrador para atribuir novamente.`
      const alvo = centro(o, e.shelf_number, e.level_number)
      // olha pelo lado da estante voltado para o meio do galpão
      let dx = Math.sin(o.rot), dz = Math.cos(o.rot)
      if (dx * alvo[0] + dz * alvo[2] > 0) { dx = -dx; dz = -dz }
      setTopo(false); setEditar(false); setAtribuindo(false); setId(''); setPos(null)
      setAchado({ p, e })
      setFoco({ alvo, pos: [alvo[0] + dx * 4, alvo[1] + .5, alvo[2] + dz * 4] })
      return `${titulo}\n${o.nome} • divisão ${e.shelf_number} de ${colunas(o)} • nível ${e.level_number}`
    }

    const muda = (n: Obj) => {
      if (n.tipo === 'sacaria' && n.sacos != null) n = { ...n, a: alturaSacaria(n) }
      if (quebraVinculos({ ...proj, objetos: proj.objetos.map(x => x.id === n.id ? n : x) })) { setMsg('Há produtos nesta estante: não é possível mudar divisões ou níveis.'); return }
      setProj(p => ({ ...p, objetos: p.objetos.map(x => x.id === n.id ? n : x) }))
      setMsg('Alterações não salvas')
    }
    async function publicar() {
      if (!supabase || !isAdmin) return
      let temLocal = false
      try { temLocal = !!localStorage.getItem('almox-v8') } catch {}
      const aviso = versao ? 'Salvar este layout para todos os funcionários?'
        : temLocal ? 'Publicar este layout como o oficial para todos?'
        : 'ATENÇÃO: este navegador não tem layout salvo. Será publicado o layout inicial. Continuar?'
      if (!window.confirm(aviso)) return
      setPublicando(true)
      const agora = new Date().toISOString()
      const dados = { layout: proj, updated_at: agora, updated_by: userId }
      // insert falha se já existir um layout; update só grava se ninguém salvou depois de nós
      const { data, error } = versao
        ? await supabase.from('warehouse_layout').update(dados).eq('id', 'main').eq('updated_at', versao).select('updated_at')
        : await supabase.from('warehouse_layout').insert({ id: 'main', ...dados }).select('updated_at')
      setPublicando(false)
      if (error) { setMsg('Não foi possível salvar: ' + error.message); return }
      if (!data?.length) { setMsg('Outra pessoa alterou o layout. Baixe um backup e recarregue a página.'); return }
      setVersao(data[0].updated_at)
      setPublicado(JSON.stringify(proj))
      salvar(proj)
      setMsg('Layout salvo para todos.')
    }
    function baixarBackup() {
      const url = URL.createObjectURL(new Blob([JSON.stringify(proj, null, 2)], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = 'layout-almoxarifado-backup.json'
      link.click()
      URL.revokeObjectURL(url)
    }
    async function importarBackup(arquivo?: File) {
      if (!arquivo) return
      try {
        const lido = JSON.parse(await arquivo.text()) as Projeto
        if (!lido.piso || !Array.isArray(lido.objetos)) throw new Error()
        if (quebraVinculos(lido)) { setMsg('Este backup perderia posições de produtos já salvas.'); return }
        setProj(lido); setId('')
        setMsg('Backup aberto. Confira e salve.')
      } catch { setMsg('Este arquivo não é um backup de layout.') }
    }
    const add = (t: Tipo, nome: string, l: number, a: number, p: number, extra: Partial<Obj> = {}) => {
      const n: Obj = { ...novo(t, nome, 0, 0, l, a, p), ...extra }
      if (n.tipo === 'sacaria') n.a = alturaSacaria(n)
      setProj(s => ({ ...s, objetos: [...s.objetos, n] }))
      setId(n.id)
      setMsg('Alterações não salvas')
    }
  return <div className="space-y-3">
    <Localizador pronto={!layoutLoading} onEncontrar={encontrar} onLimpar={limpar} />
    {erroLayout && <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"><span className="flex-1">{erroLayout}</span><Button onClick={() => void carregarLayout()}>Tentar novamente</Button></div>}
    <div className="grid min-h-[680px] grid-cols-1 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 xl:grid-cols-[290px_minmax(0,1fr)]">
    <aside className="max-h-[420px] space-y-3 overflow-auto border-b border-slate-200 bg-white p-4 xl:max-h-none xl:border-b-0 xl:border-r">
      <div>
        <h2 className="font-bold text-slate-900">Editor do ambiente 3D</h2>
        <p className="mt-1 text-xs text-slate-500">{versao ? 'Layout compartilhado com todos os funcionários.' : 'Layout ainda não publicado para a equipe.'}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {isAdmin && <Button kind={editar ? 'primary' : 'light'} onClick={() => { limpar(); setEditar(!editar); setAtribuindo(false); setPos(null) }}>{editar ? 'Concluir edição' : 'Editar layout'}</Button>}
        <Button kind={topo ? 'primary' : 'light'} onClick={() => setTopo(!topo)}>Vista superior</Button>
        <Button kind={telhado ? 'primary' : 'light'} onClick={() => setTelhado(!telhado)}>Telhado</Button>
        {isAdmin && <Button kind="primary" disabled={layoutLoading || !!erroLayout || publicando} onClick={() => void publicar()}>{publicando ? 'Salvando...' : versao ? 'Salvar para todos' : 'Publicar layout'}</Button>}
        <Button disabled={layoutLoading} onClick={baixarBackup}>Baixar backup</Button>
        {isAdmin && <label className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700">Abrir backup<input type="file" accept=".json" className="hidden" onChange={e => { void importarBackup(e.target.files?.[0]); e.target.value = '' }} /></label>}
      </div>
      <p aria-live="polite" className="text-xs text-slate-500">{msg}</p>
      <select className={inputClass} value={id} onChange={e => setId(e.target.value)}>
        <option value="">Selecione um objeto</option>
        {proj.objetos.filter(x => x.tipo !== 'escada').map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}
      </select>
      {isAdmin && <Button kind={atribuindo ? 'primary' : 'light'} disabled={!versao || alterado || layoutLoading} onClick={() => { limpar(); setAtribuindo(!atribuindo); setEditar(false); setId(''); setPos(null); setAviso('') }}>{atribuindo ? 'Sair da atribuição' : 'ATRIBUIR LOCALIZAÇÃO'}</Button>}
      {isAdmin && <Button kind="primary" disabled={!versao || alterado || layoutLoading || sincronizandoLocais} onClick={() => void sincronizarLocais()}>{sincronizandoLocais ? 'Gerando endereços...' : 'GERAR LOCAIS DO LAYOUT 3D'}</Button>}
      {isAdmin && (!versao || alterado) && <p className="text-xs text-amber-700">Para atribuir ou gerar locais, {versao ? 'salve o layout para todos' : 'publique o layout'} primeiro.</p>}
      {atribuindo && <div className="space-y-2 rounded-xl border-2 border-blue-500 bg-blue-50 p-3 text-sm">
        <b>1. Escolha o produto</b>

        <input className={inputClass} placeholder="Código, descrição ou marca" value={busca} onChange={e => setBusca(e.target.value)} />
        <select className={inputClass} value={produtoId} onChange={e => { setProdutoId(e.target.value); setPos(null); setAviso('') }}>
          <option value="">{achados.length} produto(s)</option>
          {achados.map(p => <option key={p.id} value={p.id}>{p.code} - {p.description}</option>)}
        </select>
        {atual && <p className="text-xs">Posição atual: {nomeDe(atual.object_id)}{proj.objetos.some(x => x.id === atual.object_id && noChao(x)) ? ' (no chão)' : `, divisão ${atual.shelf_number}, nível ${atual.level_number}`}.</p>}
        {atual && produto && <Button
  kind="light"
  disabled={gravando || alterado}
  onClick={() => void removerPosicao()}
>
  {gravando ? 'Removendo...' : 'Remover associação'}
</Button>}
        {produto && <p><b>2.</b> Clique na divisão de uma estante, ou em uma sacaria, pallet ou caixas.</p>}
        {produto && pos && estante && <>
          {!noChao(estante) && <><b>3. Escolha o nível</b> <span className="text-xs">(1 é o de baixo)</span>
          <div className="flex flex-wrap gap-1">{Array.from({ length: estante.niveis }, (_, i) => <Button key={i} kind={pos.nivel === i + 1 ? 'primary' : 'light'} onClick={() => setPos({ ...pos, nivel: i + 1 })}>{i + 1}</Button>)}</div></>}
          <p className="text-xs">{produto.code} → {estante.nome}{noChao(estante) ? ' (no chão)' : `, divisão ${pos.divisao} de ${colunas(estante)}${pos.nivel ? `, nível ${pos.nivel}` : ''}`}</p>
          <Button kind="primary" disabled={!pos.nivel || gravando} onClick={() => void salvarPosicao()}>{gravando ? 'Salvando...' : 'Confirmar e salvar'}</Button>
        </>}
        <p aria-live="polite" className="text-xs font-semibold">{aviso}</p>
      </div>}
      {editar && <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
        {([['translate', 'Mover'], ['rotate', 'Girar'], ['scale', 'Redimensionar']] as const).map(([m, nome]) => <Button key={m} kind={modo === m ? 'primary' : 'light'} onClick={() => setModo(m)}>{nome}</Button>)}
        <Button kind={snap ? 'primary' : 'light'} onClick={() => setSnap(!snap)}>Encaixe</Button>
        <Button onClick={() => add('estante', 'Nova estante', 2, 2, 0.7)}>+ Estante</Button>
        <Button onClick={() => add('sacaria', 'Nova sacaria pequena', 0.62, 0.43, 0.8, { sacos: 6, material: 'conexoes', pallet: false })}>+ Sacaria pequena</Button>
<Button onClick={() => add('sacaria', 'Nova sacaria média', 1.3, 0.43, 0.85, { sacos: 12, material: 'conexoes', pallet: false })}>+ Sacaria média</Button>        <Button onClick={() => add('sacaria', 'Nova sacaria grande', 2.5, 0.43, 1.6, { sacos: 48, material: 'conexoes', pallet: false })}>+ Sacaria grande</Button>
        <Button onClick={() => add('pallet', 'Novo pallet', 1.2, 0.14, 1)}>+ Pallet</Button>
        {!versao && <Button kind="danger" onClick={() => { if (window.confirm('Voltar ao layout inicial?')) { setProj(inicial()); setId(''); setMsg('Layout inicial restaurado. Salve para manter.'); } }}>Restaurar layout</Button>}
      </div>}
      {o && <div className="space-y-3 border-t border-slate-100 pt-3">
        <input className={inputClass} disabled={!editar} value={o.nome} onChange={e => muda({ ...o, nome: e.target.value })} />
        <p className="break-all text-[10px] text-slate-400">{o.id}</p>
        <fieldset disabled={!editar} className="space-y-2">
          <Num r="Largura (m)" v={o.l} min={0.05} set={l => muda({ ...o, l })} />
          <Num r="Altura (m)" v={o.a} min={0.05} set={a => muda({ ...o, a })} />
          <Num r="Profundidade (m)" v={o.p} min={0.05} set={p => muda({ ...o, p })} />
          <Num r="Posição X" v={o.x} set={x => muda({ ...o, x })} />
          <Num r="Posição Z" v={o.z} set={z => muda({ ...o, z })} />
          <Num r="Rotação (°)" v={o.rot * 180 / Math.PI} passo={15} set={g => muda({ ...o, rot: g * Math.PI / 180 })} />
          {o.tipo === 'sacaria' && <>
            <Num r="Sacos desenhados (visual)" v={o.sacos ?? 12} passo={1} min={1} set={n => muda({ ...o, sacos: Math.min(300, Math.round(n)) })} />
            <select aria-label="Material" className={inputClass} value={o.material ?? 'conexoes'} onChange={e => muda({ ...o, sacos: o.sacos ?? 12, material: e.target.value as Material })}>{Object.entries(MATERIAIS).map(([k, m]) => <option key={k} value={k}>{m.nome}</option>)}</select>
            <label className="flex gap-2 text-xs"><input type="checkbox" checked={!!o.amarrado} onChange={e => muda({ ...o, sacos: o.sacos ?? 12, amarrado: e.target.checked })} />Camadas cruzadas (amarradas)</label>
            <label className="flex gap-2 text-xs"><input type="checkbox" checked={!!o.pallet} onChange={e => muda({ ...o, sacos: o.sacos ?? 12, pallet: e.target.checked })} />Sobre pallet</label>
          </>}
          {o.tipo === 'estante' && <Num r="Divisões (lado a lado)" v={colunas(o)} passo={1} min={1} set={n => muda({ ...o, divisoes: Math.min(30, Math.round(n)) })} />}
          {o.tipo === 'estante' && <Num r="Níveis (altura)" v={o.niveis} passo={1} min={1} set={n => muda({ ...o, niveis: Math.min(12, Math.round(n)) })} />}
          <Button kind="danger" onClick={() => { if (productLocations.some(v => v.object_id === o.id)) { setMsg('Este objeto tem produtos vinculados e não pode ser removido.'); return } setProj(s => ({ ...s, objetos: s.objetos.filter(x => x.id !== o.id) })); setId(''); setMsg('Alterações não salvas'); }}>Remover objeto</Button>
        </fieldset>
      </div>}
      {editar && <div className="space-y-2 border-t border-slate-100 pt-3">
        <b className="text-sm">Dimensões do ambiente</b>
        {([['l', 'Largura'], ['c', 'Comprimento'], ['parede', 'Altura lateral'], ['cumeeira', 'Cumeeira']] as const).map(([k, nome]) => <Num key={k} r={nome} v={proj.piso[k]} min={1} set={v => { setProj(s => ({ ...s, piso: { ...s.piso, [k]: v } })); setMsg('Alterações não salvas') }} />)}
      </div>}
    </aside>
    <main className="min-h-[520px] bg-slate-300">
      <Canvas frameloop="demand" dpr={1} gl={{ antialias: false, powerPreference: 'low-power' }} camera={{ fov: 50 }}>
        <Camera topo={topo} foco={foco} />
        <hemisphereLight args={['#ffffff', '#776655', 1.6]} />
        <directionalLight position={[3, 8, 5]} intensity={1.2} />
        <Ambiente piso={proj.piso} telhado={telhado && !topo} />
        {editar && <Grid position={[0, 0.01, 0]} args={[proj.piso.l, proj.piso.c]} cellSize={0.25} sectionSize={1} />}
        {proj.objetos.map(x => <Objeto key={x.id} o={x} sel={x.tipo !== 'escada' && x.id === id} editar={editar && x.tipo !== 'escada'} interativo={x.tipo !== 'escada'} modo={modo} snap={snap} onSel={() => setId(x.id)} onChange={muda} />)}
        {atribuindo && produto && proj.objetos.filter(x => x.tipo === 'estante' || noChao(x)).map(x => <Atribuicao key={x.id} o={x} pos={pos} onDivisao={divisao => { setPos(p => ({ objectId: x.id, divisao, nivel: noChao(x) ? 1 : p?.objectId === x.id ? p.nivel : 0 })); setAviso('') }} />)}
        {achado && proj.objetos.filter(x => x.id === achado.e.object_id).map(x => <Destaque key={x.id} o={x} e={achado.e} />)}
        {o && noChao(o) && !atribuindo && <Html position={[o.x, o.a + .35, o.z]} center style={{ pointerEvents: 'none' }}>
          <div className="w-52 rounded-lg border border-slate-200 bg-white p-2 text-xs shadow"><b>{o.nome}</b>
            {productLocations.filter(v => v.object_id === o.id).map(v => { const p = products.find(x => x.id === v.product_id); return p ? <div key={v.id}>{p.code} - {p.description}</div> : null })}
            {!productLocations.some(v => v.object_id === o.id) && <div className="text-slate-500">Nenhum produto atribuído</div>}
          </div>
        </Html>}
      </Canvas>
    </main>
  </div>
  </div>
}

export default function App() {
  const [page, setPage] = useState<Page>('dashboard')
  const [session, setSession] = useState<any>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authError, setAuthError] = useState('')
  const [signingIn, setSigningIn] = useState(false)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [products, setProducts] = useState<Product[]>([])
  const [productLocations, setProductLocations] = useState<ProductLocation[]>([])
  const [locations, setLocations] = useState<Location[]>([])
  const [balances, setBalances] = useState<Balance[]>([])
  const [movements, setMovements] = useState<Movement[]>([])
  const [movementSearch, setMovementSearch] = useState('')
  const [movementTypeFilter, setMovementTypeFilter] = useState('all')
  const [movementDateFrom, setMovementDateFrom] = useState('')
  const [movementDateTo, setMovementDateTo] = useState('')
  const [movementProfiles, setMovementProfiles] = useState<{ id: string; full_name: string | null }[]>([])
  const [operationType, setOperationType] = useState<'entrada' | 'retirada' | 'ajuste'>('entrada')
  const [operationProductId, setOperationProductId] = useState('')
  const [operationQuantity, setOperationQuantity] = useState('')
  const [operationFromId, setOperationFromId] = useState('')
  const [operationToId, setOperationToId] = useState('')
  const [operationNote, setOperationNote] = useState('')
  const [savingMovement, setSavingMovement] = useState(false)
  const [movementFormMessage, setMovementFormMessage] = useState('')
  const [movementFormError, setMovementFormError] = useState(false)
  const [dataLoading, setDataLoading] = useState(false)
  const [dataError, setDataError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [auditRecords, setAuditRecords] = useState<AuditRecord[]>([])
const [auditLoading, setAuditLoading] = useState(false)
const [auditError, setAuditError] = useState('')
const [auditSearch, setAuditSearch] = useState('')
const [auditAdminFilter, setAuditAdminFilter] = useState('all')
const [auditDateFrom, setAuditDateFrom] = useState('')
const [auditDateTo, setAuditDateTo] = useState('')
  const [productSearch, setProductSearch] = useState('')
  const [productStatusFilter, setProductStatusFilter] = useState<'all' | 'active' | 'inactive'>('all')
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)
  const [showProductForm, setShowProductForm] = useState(false)
  const [editingProduct, setEditingProduct] = useState<string | null>(null)
  const [productDraft, setProductDraft] = useState<ProductDraft>(EMPTY_PRODUCT)
  const [savingProduct, setSavingProduct] = useState(false)
  const [deletingProduct, setDeletingProduct] = useState(false)
  const [productMessage, setProductMessage] = useState('')

  useEffect(() => {
    if (!supabase) { setAuthLoading(false); return }
    let mounted = true
    supabase.auth.getSession().then(({ data }) => {
      if (mounted) { setSession(data.session); setAuthLoading(false) }
    }).catch(() => { if (mounted) setAuthLoading(false) })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      setAuthLoading(false)
    })
    return () => { mounted = false; subscription.unsubscribe() }
  }, [])

  useEffect(() => {
    if (!supabase || !session?.user?.id) {
      setProfile(null)
setProducts([])
setProductLocations([])
setLocations([])
setBalances([])
setMovements([])
      setDataLoading(false)
      return
    }
    const db = supabase
if (!db) return

let active = true
const load = async () => {
      setDataLoading(true)
      setDataError('')
      const [p, l, b, m, me, pl, mp] = await Promise.all([
        db.from('products').select('*').order('description', { ascending: true }),
        db.from('locations').select('*').order('name', { ascending: true }),
        db.from('stock_balances').select('*'),
        db.from('stock_movements').select('*').order('created_at', { ascending: false }),
        db.from('profiles').select('*').eq('id', session.user.id).maybeSingle(),
        db.from('product_locations').select('*'),
        db.from('profiles').select('id, full_name'),
      ])
      if (!active) return
      setProducts((p.data ?? []) as Product[])
      setProductLocations((pl.data ?? []) as ProductLocation[])
      setLocations((l.data ?? []) as Location[])
      setBalances((b.data ?? []) as Balance[])
      setMovements((m.data ?? []) as Movement[])
      setMovementProfiles((mp.data ?? []) as { id: string; full_name: string | null }[])
      setProfile((me.data ?? null) as Profile | null)
const errors = [p.error, l.error, b.error, m.error, me.error, pl.error, mp.error].filter(Boolean).map(e => e!.message)
      if (errors.length) setDataError(errors.join(' • '))
      setDataLoading(false)
    }
    void load()
    return () => { active = false }
  }, [session, refreshKey])

  const isAdmin = profile?.role === 'admin' && profile.active
  useEffect(() => {
  const db = supabase

  if (!db || !isAdmin || page !== 'audit') {
    setAuditRecords([])
    setAuditError('')
    setAuditLoading(false)
    return
  }

  let active = true

  const loadAudit = async () => {
    setAuditLoading(true)
    setAuditError('')

    const { data, error } = await db
      .from('vw_auditoria_exclusoes')
      .select('*')
      .order('deleted_at', { ascending: false })
      .limit(500)

    if (!active) return

    if (error) {
      setAuditError(error.message)
    } else {
      setAuditRecords((data ?? []) as AuditRecord[])
    }

    setAuditLoading(false)
  }

  void loadAudit()

  return () => {
    active = false
  }
}, [isAdmin, page, refreshKey])
  const activeProducts = products.filter(p => p.active !== false)
  const locatedProductIds = new Set(productLocations.map(location => location.product_id))
  const locatedActiveProducts = activeProducts.filter(product => locatedProductIds.has(product.id)).length
  const unlocatedActiveProducts = activeProducts.length - locatedActiveProducts
  const locationCoverage = activeProducts.length ? Math.round(locatedActiveProducts / activeProducts.length * 100) : 0
  const recentProducts = [...products].sort((a, b) =>
    new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime()
  ).slice(0, 7)
  const totalPieces = balances.reduce((sum, item) => sum + Number(item.quantity || 0), 0)
  const filteredProducts = products.filter(p => {
    const term = productSearch.trim().toLocaleLowerCase()
    const matchesSearch = !term || `${p.code} ${p.description} ${p.brand ?? ''} ${p.manufacturer_code ?? ''} ${p.category ?? ''} ${p.unit ?? ''} ${p.storage_type ?? ''} ${p.notes ?? ''}`.toLocaleLowerCase().includes(term)
    const matchesStatus = productStatusFilter === 'all' || (productStatusFilter === 'active' ? p.active !== false : p.active === false)
    return matchesSearch && matchesStatus
  }).sort((a, b) => a.description.localeCompare(b.description, 'pt-BR'))
  const locatedCount = products.filter(p => productLocations.some(location => location.product_id === p.id)).length
  const activeCount = products.filter(p => p.active !== false).length
  const inactiveCount = products.length - activeCount
  const quantityForProduct = (productId: string) => balances.filter(item => item.product_id === productId).reduce((sum, item) => sum + Number(item.quantity || 0), 0)
  const filteredMovements = movements.filter(m => {
    const product = products.find(p => p.id === m.product_id)
    const term = movementSearch.trim().toLocaleLowerCase()
    const responsible = movementProfiles.find(p => p.id === m.created_by)?.full_name ?? ''
    const haystack = `${product?.code ?? ''} ${product?.description ?? ''} ${m.note ?? ''} ${m.destination_description ?? ''} ${responsible}`.toLocaleLowerCase()
    const date = new Date(m.created_at)
    const day = Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10)
    return (!term || haystack.includes(term)) && (movementTypeFilter === 'all' || m.movement_type === movementTypeFilter) && (!movementDateFrom || day >= movementDateFrom) && (!movementDateTo || day <= movementDateTo)
  })
  const movementCount = movements.length
  const incomingCount = movements.filter(m => m.movement_type === 'entrada').length
  const outgoingCount = movements.filter(m => m.movement_type === 'retirada').length

  async function handleRegisterMovement(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!supabase || !isAdmin) return
    setMovementFormMessage('')
    setMovementFormError(false)

    const quantity = Number(operationQuantity.replace(',', '.'))
    if (!operationProductId || !Number.isFinite(quantity) || quantity === 0) {
      setMovementFormMessage('Selecione um produto e informe uma quantidade válida.')
      setMovementFormError(true)
      return
    }
    if (operationType !== 'ajuste' && quantity < 0) {
      setMovementFormMessage('Use quantidade positiva. Apenas ajuste aceita valor negativo.')
      setMovementFormError(true)
      return
    }

    const fromId = operationType === 'retirada' || (operationType === 'ajuste' && quantity < 0) ? operationFromId : null
    const toId = operationType === 'entrada' || (operationType === 'ajuste' && quantity > 0) ? operationToId : null

    if ((operationType === 'retirada' || (operationType === 'ajuste' && quantity < 0)) && !operationFromId) {
      setMovementFormMessage('Selecione o local de origem.')
      setMovementFormError(true)
      return
    }
    if ((operationType === 'entrada' || (operationType === 'ajuste' && quantity > 0)) && !operationToId) {
      setMovementFormMessage('Selecione o local de destino.')
      setMovementFormError(true)
      return
    }
    setSavingMovement(true)
    const { error } = await supabase.rpc('registrar_movimentacao_estoque', {
      p_product_id: operationProductId,
      p_movement_type: operationType,
      p_quantity: quantity,
      p_from_location_id: fromId,
      p_to_location_id: toId,
      p_note: operationNote.trim() || null,
    })
    setSavingMovement(false)
    if (error) {
      setMovementFormMessage(`Não foi possível registrar: ${error.message}`)
      setMovementFormError(true)
      return
    }

    setMovementFormMessage('Movimentação registrada e saldo atualizado com sucesso.')
    setMovementFormError(false)
    setOperationQuantity('')
    setOperationNote('')
    setOperationFromId('')
    setOperationToId('')
    setRefreshKey(v => v + 1)
  }

  async function handleLogin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!supabase) return
    setSigningIn(true); setAuthError('')
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) setAuthError(error.message)
    setSigningIn(false)
  }

  async function handleLogout() {
    if (!supabase) return
    const { error } = await supabase.auth.signOut()
    if (error) setAuthError(error.message)
    setPage('dashboard')
  }

  function startNewProduct() {
    setEditingProduct(null)
    setProductDraft(EMPTY_PRODUCT)
    setProductMessage('')
    setShowProductForm(true)
  }

  function startEditProduct(product: Product) {
    setEditingProduct(product.id)
    setProductDraft({
      code: product.code ?? '', description: product.description ?? '', category: product.category ?? '',
      diameter_mm: product.diameter_mm == null ? '' : String(product.diameter_mm), brand: product.brand ?? '',
      unit: product.unit ?? 'UN', storage: product.storage_type ?? '',
pieces_per_package: product.pieces_per_package == null ? '' : String(product.pieces_per_package),      active: product.active !== false, notes: product.notes ?? '',
    })
    setProductMessage('')
    setShowProductForm(true)
  }


  
async function deleteProductPermanently() {
  if (!supabase || !isAdmin || !editingProduct || deletingProduct) return

  const product = products.find(item => item.id === editingProduct)

  if (!product) {
    setProductMessage('Não foi possível localizar o produto.')
    return
  }

  const typedCode = window.prompt(
    `Para inativar ${product.description}, digite o código ${product.code}:`
  )

  if (typedCode === null) return

  if (typedCode.trim() !== product.code) {
    setProductMessage('Código incorreto. O produto não foi inativado.')
    return
  }

  if (!window.confirm(
    `CONFIRMAR INATIVAÇÃO?\n\n${product.code} - ${product.description}\n\nO produto deixará de ser ativo, mas seus históricos e movimentações serão preservados e a ação será registrada na auditoria.`
  )) return

  setDeletingProduct(true)
  setProductMessage('')

  const { error } = await supabase.rpc('inativar_produto_seguro', {
    p_product_id: editingProduct,
  })

  setDeletingProduct(false)

  if (error) {
    setProductMessage(`Não foi possível inativar: ${error.message}`)
    return
  }

  setShowProductForm(false)
  setEditingProduct(null)
  setSelectedProduct(null)
  setProductMessage('')
  setRefreshKey(value => value + 1)
}



  async function saveProduct(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!supabase) return
    if (!productDraft.code.trim() || !productDraft.description.trim()) {
setProductMessage('Preencha o código e a descrição do produto.')
      return
    }

    const diameter = productDraft.diameter_mm.trim() ? Number(productDraft.diameter_mm) : null
    const piecesPackage = productDraft.pieces_per_package.trim() ? Number(productDraft.pieces_per_package) : null
    const storageType = productDraft.storage.trim().toLowerCase()
    const allowedStorageTypes = ['sacaria', 'caixa', 'prateleira', 'outro']

    if (!allowedStorageTypes.includes(storageType)) {
      setProductMessage('Selecione um tipo de armazenamento: sacaria, caixa, prateleira ou outro.')
      return
    }
    if (
      (diameter !== null && (!Number.isInteger(diameter) || diameter < 0)) ||
      (piecesPackage !== null && (!Number.isInteger(piecesPackage) || piecesPackage < 1))
    ) {
      setProductMessage('Confira o diâmetro e a quantidade de peças por embalagem.')
      return
    }
    setSavingProduct(true); setProductMessage('')
    const payload = {
      code: productDraft.code.trim(),
      description: productDraft.description.trim(),
      category: productDraft.category.trim() || null,
      diameter_mm: diameter,
      brand: productDraft.brand.trim() || null,
      unit: productDraft.unit.trim() || 'UN',
      storage_type: storageType,
      pieces_per_package: piecesPackage,
      active: productDraft.active,
      notes: productDraft.notes.trim() || null,
      updated_at: new Date().toISOString(),
    }
    let error: { message: string } | null = null
    if (editingProduct) {
      const result = await supabase.from('products').update(payload).eq('id', editingProduct)
      error = result.error
    } else {
      const result = await supabase.from('products').insert({ ...payload, created_by: session?.user?.id ?? null })
      error = result.error
    }
    setSavingProduct(false)
    if (error) {
      setProductMessage(`Não foi possível salvar: ${error.message}`)
      return
    }
    setShowProductForm(false)
    setProductMessage('')
    setRefreshKey(v => v + 1)
  }

  if (!isSupabaseConfigured || !supabase) {
    return <div className="flex min-h-screen items-center justify-center bg-slate-100 p-5">
      <div className="w-full max-w-lg rounded-2xl border border-amber-200 bg-white p-7 shadow-lg">
        <h1 className="text-xl font-bold text-slate-900">Configuração do Supabase</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">O site não encontrou as variáveis do arquivo <b>.env.local</b>. Confira se ele está na mesma pasta do <b>package.json</b> e se contém <b>VITE_SUPABASE_URL</b> e <b>VITE_SUPABASE_ANON_KEY</b>.</p>
        <p className="mt-3 text-xs text-slate-500">Depois de alterar o arquivo, pare e inicie novamente o servidor com <code>npm run dev</code>.</p>
      </div>
    </div>
  }

  if (authLoading) return <div className="flex min-h-screen items-center justify-center bg-slate-100 text-sm text-slate-500">Conferindo sessão...</div>

  if (!session) return <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
    <div className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl">
      <div className="bg-slate-950 px-8 py-8 text-white">
        <div className="text-xs font-bold uppercase tracking-[0.25em] text-blue-300">Comarco • Almoxarifado</div>
        <h1 className="mt-3 text-2xl font-bold">Acesso ao sistema</h1>
        <p className="mt-2 text-sm text-slate-300">Entre com seu usuário para consultar e gerenciar o estoque.</p>
      </div>
      <form onSubmit={handleLogin} className="space-y-4 p-8">
        <label className="block"><span className={labelClass}>E-mail</span><input className={inputClass} type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} placeholder="seuemail@empresa.com" /></label>
        <label className="block"><span className={labelClass}>Senha</span><input className={inputClass} type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} placeholder="Sua senha" /></label>
        {authError && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{authError}</p>}
        <Button kind="primary" type="submit" disabled={signingIn}>{signingIn ? 'Entrando...' : 'Entrar'}</Button>
        <p className="text-xs leading-5 text-slate-500">O cadastro de funcionários será criado pelo administrador. Não existe cadastro público nesta tela.</p>
      </form>
    </div>
  </div>

 const pageTitles: Record<Page, string> = {
  dashboard: 'Visão geral',
  products: 'Produtos',
  scene: 'Estoque 3D',
  movements: 'Movimentações',
  locations: 'Locais de armazenamento',
  team: 'Funcionários e permissões',
  import: 'Importação de produtos',
  audit: 'Auditoria de exclusões',
  'stock-update': 'Atualização de Estoque',
  'stock-history': 'Histórico de Estoque',
  'stock-report': 'Relatório Geral de Estoque',
}
  const nav: { id: Page; label: string; icon: string }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: '▦' },
    { id: 'products', label: 'Produtos', icon: '▤' },
    { id: 'scene', label: 'Estoque 3D', icon: '◇' },
    { id: 'movements', label: 'Movimentações', icon: '⇄' },
    { id: 'locations', label: 'Locais', icon: '⌖' },
    { id: 'team', label: 'Funcionários', icon: '♙' },
    { id: 'audit', label: 'Auditoria', icon: '◷' },
    { id: 'import', label: 'Importar produtos', icon: '⇧' },
    { id: 'stock-update', label: 'Atualização de Estoque', icon: '⇅' },
    { id: 'stock-history', label: 'Histórico de Estoque', icon: '◷' },
    { id: 'stock-report', label: 'Relatório Geral de Estoque', icon: '▥' },
  ]
  const userLabel = profile?.full_name || session.user.email || 'Usuário'

  return <div className="min-h-screen bg-slate-100 text-slate-800 lg:flex">
    
<aside className="flex w-full flex-col border-r border-white/5 bg-[#17212F] text-white lg:fixed lg:inset-y-0 lg:w-64 lg:shadow-2xl">
 <div className="relative overflow-hidden border-b border-white/10 bg-gradient-to-br from-[#1c2d42] to-[#17212F] px-6 py-8">
    <div className="absolute -right-8 -top-10 h-28 w-28 rounded-full border-[14px] border-white/5" />
    <div className="relative flex items-center gap-3">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/80 bg-white text-xl font-black text-[#174A7E] shadow-xl shadow-black/20">
        C
      </div>
      <div>
        <div className="text-[10px] font-extrabold uppercase tracking-[0.3em] text-blue-300">COMARCO</div>
        <div className="mt-0.5 text-xl font-extrabold tracking-tight text-white">Almoxarifado</div>
        <div className="mt-0.5 text-[11px] text-slate-400">Gestão inteligente de estoque</div>
      </div>
    </div>
    <div className="mt-6 h-1 w-14 rounded-full bg-[#C62828]" />
  </div>

  <div className="px-5 pb-2 pt-6 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">
    Menu principal
  </div>

  <nav className="flex gap-1 overflow-x-auto px-3 pb-4 lg:flex-1 lg:flex-col">
    
{nav.filter(item => isAdmin || (item.id !== 'import' && item.id !== 'audit' && item.id !== 'stock-update' && item.id !== 'stock-history' && item.id !== 'stock-report')).map(item => <button  onClick={() => setPage(item.id)}
  className={`group relative flex shrink-0 items-center gap-3 rounded-xl px-4 py-3.5 text-left text-sm font-semibold transition-all duration-200 lg:w-full ${
    page === item.id
      ? 'bg-gradient-to-r from-[#174A7E] to-[#205C91] text-white shadow-lg shadow-black/25 ring-1 ring-white/10'
      : 'text-slate-300 hover:bg-white/[0.08] hover:text-white hover:translate-x-1'
  }`}
>
  {page === item.id && (
    <span className="absolute bottom-2 left-0 top-2 w-1 rounded-r-full bg-[#E05252] shadow-[0_0_10px_rgba(224,82,82,0.5)]" />
  )}

  <span className={`flex h-8 w-8 items-center justify-center rounded-lg text-lg transition ${
    page === item.id
      ? 'bg-white/15 text-white shadow-inner'
      : 'bg-white/[0.03] text-slate-400 group-hover:bg-white/10 group-hover:text-white'
  }`}>
    {item.icon}
  </span>

  <span>{item.label}</span>

  {page === item.id && (
    <span className="ml-auto h-1.5 w-1.5 rounded-full bg-white" />
  )}
</button>)}

  </nav>

  <div className="hidden border-t border-white/10 bg-black/10 p-4 lg:block">
    <div className="flex items-center gap-3 rounded-xl bg-white/[0.05] p-3">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#174A7E] text-sm font-bold text-white">
        {userLabel.slice(0, 1).toUpperCase()}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-white">{userLabel}</div>
        <div className="mt-1 text-[11px] capitalize text-slate-400">{profile?.role ?? 'Funcionário'}</div>
      </div>
    </div>
    <button
      onClick={handleLogout}
      className="mt-3 flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-xs font-semibold text-slate-400 transition hover:bg-red-500/10 hover:text-red-300"
    >
      <span className="text-base">↪</span>
      Sair da conta
    </button>
    <div className="mt-4 text-center text-[9px] tracking-wider text-slate-600">
      COMARCO • SISTEMA DE ALMOXARIFADO
    </div>
  </div>
</aside>


    <main className="min-w-0 flex-1 lg:ml-64">
      
<header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 px-5 py-4 backdrop-blur-xl sm:px-8">
  <div className="flex flex-wrap items-center justify-between gap-4">
    <div className="min-w-0">
      <div className="mb-1 flex items-center gap-2 text-[11px] font-medium text-slate-400">
        <span>Comarco</span>
        <span>/</span>
        <span className="text-[#174A7E]">Almoxarifado</span>
        <span>/</span>
        <span className="text-slate-500">{pageTitles[page]}</span>
      </div>
      <h1 className="text-xl font-bold tracking-tight text-[#17212F] sm:text-2xl">
        {pageTitles[page]}
      </h1>
      <p className="mt-1 text-xs text-slate-500">
        Plataforma de gestão e controle de estoque
      </p>
    </div>

    <div className="flex items-center gap-3">
      <div className="hidden items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 sm:flex">
        <span className="h-2 w-2 rounded-full bg-emerald-500" />
        <span className="text-xs font-semibold text-slate-600">Sistema operacional</span>
      </div>

      <button
        onClick={() => setRefreshKey(v => v + 1)}
        className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 shadow-sm transition hover:border-[#174A7E] hover:bg-blue-50 hover:text-[#174A7E]"
      >
        <span className="text-base">↻</span>
        Atualizar
      </button>

      <div className="hidden h-9 w-px bg-slate-200 sm:block" />

      <div className="hidden items-center gap-2 sm:flex">
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#174A7E] text-sm font-bold text-white">
          {userLabel.slice(0, 1).toUpperCase()}
        </div>
        <div className="max-w-36">
          <p className="truncate text-xs font-bold text-slate-800">{userLabel}</p>
          <p className="text-[10px] text-slate-400">{profile?.role ?? 'Funcionário'}</p>
        </div>
      </div>

      <button
        onClick={handleLogout}
        className="rounded-xl px-3 py-2 text-xs font-semibold text-slate-500 transition hover:bg-red-50 hover:text-red-600 lg:hidden"
      >
        Sair
      </button>
    </div>
  </div>
</header>


      <div className="space-y-6 p-4 sm:p-7">
        {dataError && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><b>Alguns dados não puderam ser carregados.</b><p className="mt-1 break-words text-xs">{dataError}</p><p className="mt-1 text-xs">Pode ser necessário revisar as permissões (RLS) no Supabase.</p></div>}
        {dataLoading && <div className="rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue-700">Carregando informações do banco...</div>}

        

{page === 'dashboard' && <>
  <div className="space-y-7">

    {/* CABEÇALHO EXECUTIVO */}
    <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#102C49] via-[#174A7E] to-[#23649B] p-7 text-white shadow-xl md:p-9">
      
      <div className="relative z-10 flex flex-wrap items-end justify-between gap-6">
        <div>
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-blue-100">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            Central de gestão
          </div>
          <h2 className="text-3xl font-bold tracking-tight md:text-4xl">
            Visão geral
          </h2>
          <p className="mt-3 max-w-xl text-sm leading-6 text-blue-100">
            Acompanhe a operação do almoxarifado, consulte os indicadores e acesse rapidamente as principais funções do sistema.
          </p>
          <p className="mt-5 text-xs font-medium text-blue-200">
            COMARCO · GESTÃO DE ESTOQUE
          </p>
        </div>
        <button
          onClick={() => setPage('products')}
          className="rounded-xl bg-white px-5 py-3 text-sm font-bold text-[#174A7E] shadow-lg transition hover:-translate-y-0.5 hover:bg-blue-50"
        >
          + Cadastrar produto
        </button>
      </div>
    </section>

    {/* INDICADORES */}
    <section>
      <div className="mb-4 flex items-end justify-between">
        <div>
          <h3 className="text-lg font-bold text-[#17212F]">Indicadores operacionais</h3>
          <p className="mt-1 text-xs text-slate-500">Resumo dos dados cadastrados no sistema</p>
        </div>
        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Dados atuais</span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Produtos cadastrados</span>
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-xl text-[#174A7E]">▤</span>
          </div>
          <p className="mt-5 text-3xl font-bold tracking-tight text-[#17212F]">{products.length.toLocaleString('pt-BR')}</p>
          <p className="mt-2 text-xs text-slate-500">{activeProducts.length} produtos ativos</p>
          <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-[#174A7E]" style={{ width: `${products.length ? Math.min(activeProducts.length / products.length * 100, 100) : 0}%` }} />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Peças registradas</span>
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-xl text-emerald-700">▦</span>
          </div>
          <p className="mt-5 text-3xl font-bold tracking-tight text-[#17212F]">{totalPieces.toLocaleString('pt-BR')}</p>
          <p className="mt-2 text-xs text-slate-500">Quantidade total nos saldos</p>
          <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full w-full rounded-full bg-emerald-600" />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Produtos com localização 3D</span>
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-50 text-xl text-violet-700">⌖</span>
          </div>
          <p className="mt-5 text-3xl font-bold tracking-tight text-[#17212F]">{locatedActiveProducts.toLocaleString('pt-BR')}</p>
          <p className="mt-2 text-xs text-slate-500">{locationCoverage}% dos produtos ativos endereçados</p>
          <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-violet-600 transition-all" style={{ width: `${locationCoverage}%` }} />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Produtos sem localização</span>
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-50 text-xl text-orange-700">!</span>
          </div>
          <p className="mt-5 text-3xl font-bold tracking-tight text-[#17212F]">{unlocatedActiveProducts.toLocaleString('pt-BR')}</p>
          <p className="mt-2 text-xs text-slate-500">Produtos ativos sem endereço no galpão 3D</p>
          <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-orange-500 transition-all" style={{ width: `${activeProducts.length ? 100 - locationCoverage : 0}%` }} />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Locais cadastrados</span>
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-xl text-amber-700">⌖</span>
          </div>
          <p className="mt-5 text-3xl font-bold tracking-tight text-[#17212F]">{locations.length.toLocaleString('pt-BR')}</p>
          <p className="mt-2 text-xs text-slate-500">{locations.filter(x => x.active !== false).length} locais ativos</p>
          <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-amber-500" style={{ width: `${locations.length ? Math.min(locations.filter(x => x.active !== false).length / locations.length * 100, 100) : 0}%` }} />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Movimentações</span>
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-red-50 text-xl text-[#C62828]">⇄</span>
          </div>
          <p className="mt-5 text-3xl font-bold tracking-tight text-[#17212F]">{movements.length.toLocaleString('pt-BR')}</p>
          <p className="mt-2 text-xs text-slate-500">Registros disponíveis</p>
          <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full w-full rounded-full bg-[#C62828]" />
          </div>
        </div>
      </div>
    </section>

    {/* ÁREA ANALÍTICA */}
    <section className="grid gap-5 xl:grid-cols-[1.3fr_0.7fr]">

      {/* CATÁLOGO */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-5">
          <div>
            <h3 className="font-bold text-[#17212F]">Catálogo de produtos</h3>
            <p className="mt-1 text-xs text-slate-500">Produtos registrados no almoxarifado</p>
          </div>
          <button onClick={() => setPage('products')} className="rounded-lg bg-blue-50 px-4 py-2.5 text-xs font-bold text-[#174A7E] transition hover:bg-blue-100">
            Acessar catálogo →
          </button>
        </div>

        {products.length === 0 ? (
          <div className="p-6">
            <EmptyState title="Catálogo vazio" detail="Cadastre produtos para começar a acompanhar o estoque." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-sm">
              <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-6 py-4">Código</th>
                  <th className="px-6 py-4">Produto</th>
                  <th className="px-6 py-4">Marca</th>
                  <th className="px-6 py-4">Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentProducts.map(p => (
                  <tr key={p.id} className="transition hover:bg-blue-50/40">
                    <td className="px-6 py-4 font-bold text-[#174A7E]">{p.code}</td>
                    <td className="px-6 py-4 font-medium text-slate-700">{p.description}</td>
                    <td className="px-6 py-4 text-slate-500">{p.brand || '—'}</td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-bold ${p.active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${p.active ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                        {p.active ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* DISTRIBUIÇÃO */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-6">
          <h3 className="font-bold text-[#17212F]">Situação do catálogo</h3>
          <p className="mt-1 text-xs text-slate-500">Distribuição entre produtos ativos e inativos</p>
        </div>

        <div className="flex items-center justify-center py-5">
          <div className="relative flex h-44 w-44 items-center justify-center rounded-full"
            style={{
              background: `conic-gradient(#174A7E 0% ${products.length ? activeProducts.length / products.length * 100 : 0}%, #E2E8F0 ${products.length ? activeProducts.length / products.length * 100 : 0}% 100%)`
            }}>
            <div className="flex h-32 w-32 flex-col items-center justify-center rounded-full bg-white shadow-inner">
              <span className="text-3xl font-bold text-[#17212F]">{products.length ? Math.round(activeProducts.length / products.length * 100) : 0}%</span>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Ativos</span>
            </div>
          </div>
        </div>

        <div className="mt-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
              <span className="h-3 w-3 rounded-sm bg-[#174A7E]" />
              Produtos ativos
            </div>
            <strong className="text-sm text-[#17212F]">{activeProducts.length}</strong>
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
              <span className="h-3 w-3 rounded-sm bg-slate-200" />
              Produtos inativos
            </div>
            <strong className="text-sm text-[#17212F]">{products.length - activeProducts.length}</strong>
          </div>
        </div>
      </div>
    </section>

    {/* MOVIMENTAÇÕES */}
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-5">
        <div>
          <h3 className="font-bold text-[#17212F]">Atividade recente</h3>
          <p className="mt-1 text-xs text-slate-500">Últimas movimentações registradas</p>
        </div>
        <button onClick={() => setPage('movements')} className="rounded-lg bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-200">
          Ver movimentações →
        </button>
      </div>

      {movements.length === 0 ? (
        <div className="p-6">
          <EmptyState title="Nenhuma atividade registrada" detail="Quando houver movimentações, elas serão exibidas nesta área." />
        </div>
      ) : (
        <div className="grid gap-0 divide-y divide-slate-100 md:grid-cols-2 md:divide-y-0 md:divide-x">
          {movements.slice(0, 6).map(m => (
            <div key={m.id} className="flex items-center gap-4 px-6 py-5 transition hover:bg-slate-50">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-lg font-bold text-[#174A7E]">⇄</div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-slate-800">{m.movement_type || 'Movimentação'}</p>
                <p className="mt-1 text-xs text-slate-400">{new Date(m.created_at).toLocaleString('pt-BR')}</p>
              </div>
              <div className="text-right">
                <p className="text-sm font-bold text-[#17212F]">{((m.movement_type === 'ajuste' && m.from_location_id ? -1 : 1) * Number(m.quantity)).toLocaleString('pt-BR')}</p>
                <p className="text-[10px] text-slate-400">unidades</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>

    {/* ACESSO RÁPIDO */}
    <section>
      <div className="mb-4">
        <h3 className="text-lg font-bold text-[#17212F]">Acesso rápido</h3>
        <p className="mt-1 text-xs text-slate-500">Atalhos para as principais áreas do sistema</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[
          { title: 'Produtos', detail: 'Consultar e cadastrar itens', icon: '▤', page: 'products' as Page, color: 'bg-blue-50 text-[#174A7E]' },
          { title: 'Ambiente 3D', detail: 'Visualizar organização física', icon: '◇', page: 'scene' as Page, color: 'bg-violet-50 text-violet-700' },
          { title: 'Movimentações', detail: 'Consultar histórico de estoque', icon: '⇄', page: 'movements' as Page, color: 'bg-emerald-50 text-emerald-700' },
        ].map(item => (
          <button key={item.title} onClick={() => setPage(item.page)} className="group flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:-translate-y-1 hover:border-blue-200 hover:shadow-lg">
            <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-xl ${item.color}`}>{item.icon}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-[#17212F]">{item.title}</span>
              <span className="mt-1 block text-xs text-slate-500">{item.detail}</span>
            </span>
            <span className="text-lg text-slate-300 transition group-hover:translate-x-1 group-hover:text-[#174A7E]">→</span>
          </button>
        ))}
      </div>
    </section>

  </div>
</>}



        {page === 'import' && (isAdmin ? <ImportProducts existingProducts={products} onImported={() => setRefreshKey(v => v + 1)} onBack={() => setPage('products')} /> : <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">Apenas a conta administradora pode importar produtos.</div>)}

        {page === 'stock-update' && (isAdmin ? <StockUpdate onBack={() => setPage('products')} /> : <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">Apenas a conta administradora pode atualizar o estoque oficial.</div>)}
        {page === 'stock-history' && (isAdmin ? <StockHistory onBack={() => setPage('products')} /> : <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">Apenas a conta administradora pode consultar o histórico.</div>)}
        {page === 'stock-report' && (isAdmin ? <StockReport onBack={() => setPage('products')} /> : <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">Apenas a conta administradora pode consultar o relatório.</div>)}

        {page === 'products' && <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div><h2 className="text-2xl font-bold text-slate-900">Catálogo de produtos</h2><p className="mt-1 text-sm text-slate-500">Consulte, pesquise e gerencie os itens cadastrados no almoxarifado.</p></div>
            {isAdmin && <Button kind="primary" onClick={startNewProduct}>+ Novo produto</Button>}
          </div>

          <section className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total de produtos</p><p className="mt-2 text-2xl font-bold text-slate-900">{products.length}</p><p className="mt-1 text-xs text-slate-500">Itens cadastrados no catálogo</p></div>
            <div className="rounded-xl border border-emerald-100 bg-white p-4 shadow-sm"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Produtos ativos</p><p className="mt-2 text-2xl font-bold text-emerald-700">{activeCount}</p><p className="mt-1 text-xs text-slate-500">Disponíveis para operação</p></div>
            <div className="rounded-xl border border-violet-100 bg-white p-4 shadow-sm"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Com localização 3D</p><p className="mt-2 text-2xl font-bold text-violet-700">{locatedCount}</p><p className="mt-1 text-xs text-slate-500">Produtos com endereço no galpão</p></div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative w-full max-w-xl">
                <input className={`${inputClass} pl-10`} value={productSearch} onChange={e => setProductSearch(e.target.value)} placeholder="Buscar por código, descrição, marca, categoria ou unidade..."/>
                <span className="pointer-events-none absolute left-3 top-2.5 text-slate-400">⌕</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select className={`${inputClass} w-auto min-w-[165px]`} value={productStatusFilter} onChange={e => setProductStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}>
                  <option value="all">Todos os status</option><option value="active">Somente ativos</option><option value="inactive">Somente inativos</option>
                </select>
                <span className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-600">{filteredProducts.length} de {products.length} produto(s)</span>
              </div>
            </div>
            {filteredProducts.length === 0 ? <EmptyState title="Nenhum produto encontrado" detail={productSearch || productStatusFilter !== 'all' ? 'Altere a pesquisa ou o filtro de status.' : 'Use Novo produto para cadastrar o primeiro item.'} /> : <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500"><tr>
                  <th className="px-3 py-3">Código</th><th className="px-3 py-3">Descrição do produto</th><th className="px-3 py-3">Categoria / marca</th><th className="px-3 py-3">Saldo</th><th className="px-3 py-3">Localização 3D</th><th className="px-3 py-3">Status</th><th className="px-3 py-3 text-right">Ações</th>
                </tr></thead>
                <tbody className="divide-y divide-slate-100">{filteredProducts.map(p => {
                  const productLocation = productLocations.find(location => location.product_id === p.id)
                  return <tr key={p.id} className="transition hover:bg-blue-50/40">
                    <td className="whitespace-nowrap px-3 py-3 font-bold text-[#174A7E]">{p.code}</td>
                    <td className="max-w-[300px] px-3 py-3"><p className="font-semibold text-slate-800">{p.description}</p><p className="mt-0.5 text-xs text-slate-400">{p.unit || 'UN'}{p.diameter_mm ? ` • ${p.diameter_mm} mm` : ''}</p></td>
                    <td className="px-3 py-3"><p className="text-slate-700">{p.category || 'Sem categoria'}</p><p className="mt-0.5 text-xs text-slate-400">{p.brand || 'Marca não informada'}</p></td>
<td className="whitespace-nowrap px-3 py-3">
  <p className="font-semibold text-slate-700">
    {quantityForProduct(p.id).toLocaleString('pt-BR')} {p.unit || 'UN'}
  </p>
  {p.pieces_per_package && p.pieces_per_package > 0 && (
    <p className="mt-1 text-xs font-medium text-emerald-700">
      {Math.floor(quantityForProduct(p.id) / p.pieces_per_package).toLocaleString('pt-BR')} embalagens
      {quantityForProduct(p.id) % p.pieces_per_package > 0 &&
        ` + ${(quantityForProduct(p.id) % p.pieces_per_package).toLocaleString('pt-BR')} ${p.unit || 'UN'}`}
    </p>
  )}
</td>                    <td className="px-3 py-3">{productLocation ? <span className="inline-flex rounded-full bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700">Div. {productLocation.shelf_number} • Nível {productLocation.level_number}</span> : <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">Não endereçado</span>}</td>
                    <td className="px-3 py-3"><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${p.active !== false ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{p.active !== false ? 'Ativo' : 'Inativo'}</span></td>
                    <td className="whitespace-nowrap px-3 py-3 text-right"><div className="flex justify-end gap-2"><Button onClick={() => setSelectedProduct(p)}>Detalhes</Button>{isAdmin && <Button onClick={() => startEditProduct(p)}>Editar</Button>}</div></td>
                  </tr>
                })}</tbody>
              </table>
            </div>}
            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-t border-slate-100 pt-3 text-xs text-slate-500"><span>{activeCount} ativo(s)</span><span>{inactiveCount} inativo(s)</span><span>{products.length - locatedCount} sem localização 3D</span></div>
          </section>

          {selectedProduct && (() => {
            const location = productLocations.find(item => item.product_id === selectedProduct.id)
            return <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4" onClick={() => setSelectedProduct(null)}>
              <div className="my-5 w-full max-w-2xl rounded-2xl bg-white p-5 shadow-2xl sm:p-7" onClick={e => e.stopPropagation()}>
                <div className="mb-5 flex items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-[#174A7E]">Ficha do produto</p><h3 className="mt-1 text-xl font-bold text-slate-900">{selectedProduct.description}</h3><p className="mt-1 text-sm text-slate-500">Código: {selectedProduct.code}</p></div><button type="button" onClick={() => setSelectedProduct(null)} className="rounded-lg px-3 py-2 text-slate-400 hover:bg-slate-100">✕</button></div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    ['Categoria', selectedProduct.category || 'Não informada'], ['Marca', selectedProduct.brand || 'Não informada'], ['Código do fabricante', selectedProduct.manufacturer_code || 'Não informado'],
                    ['Unidade', selectedProduct.unit || 'UN'], ['Diâmetro', selectedProduct.diameter_mm ? `${selectedProduct.diameter_mm} mm` : 'Não informado'],
['Tipo de armazenamento', selectedProduct.storage_type || 'Não informado'],
['Unidades por embalagem', selectedProduct.pieces_per_package ? `${selectedProduct.pieces_per_package} ${selectedProduct.unit || 'UN'}` : 'Não configurado'],
['Embalagens completas', selectedProduct.pieces_per_package
  ? `${Math.floor(quantityForProduct(selectedProduct.id) / selectedProduct.pieces_per_package)} embalagens`
  : 'Sem conversão configurada'],                    ['Saldo registrado', `${quantityForProduct(selectedProduct.id).toLocaleString('pt-BR')} ${selectedProduct.unit || 'UN'}`],
                    ['Situação', selectedProduct.active !== false ? 'Ativo' : 'Inativo'],
                    ['Localização 3D', location ? `Divisão ${location.shelf_number} • Nível ${location.level_number}` : 'Ainda não endereçado'],
                  ].map(([label, value]) => <div key={label} className="rounded-xl border border-slate-100 bg-slate-50 p-3"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</p><p className="mt-1 text-sm font-semibold text-slate-800">{value}</p></div>)}
                </div>
                {selectedProduct.notes && <div className="mt-3 rounded-xl border border-slate-100 p-3"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Observações</p><p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{selectedProduct.notes}</p></div>}
                <div className="mt-5 flex justify-end gap-2"><Button onClick={() => setSelectedProduct(null)}>Fechar</Button>{isAdmin && <Button kind="primary" onClick={() => { const product = selectedProduct; setSelectedProduct(null); startEditProduct(product) }}>Editar produto</Button>}</div>
              </div>
            </div>
          })()}
          {showProductForm && <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4">
            <form onSubmit={saveProduct} className="my-5 max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7">
              <div className="mb-5 flex items-start justify-between gap-3"><div><h3 className="text-xl font-bold text-slate-900">{editingProduct ? 'Editar produto' : 'Cadastrar produto'}</h3><p className="mt-1 text-xs text-slate-500">Os dados serão gravados na tabela products do Supabase.</p></div><button type="button" onClick={() => setShowProductForm(false)} className="rounded-lg px-3 py-2 text-slate-400 hover:bg-slate-100">✕</button></div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label><span className={labelClass}>Código *</span><input className={inputClass} required value={productDraft.code} onChange={e => setProductDraft(s => ({ ...s, code: e.target.value }))} placeholder="Ex.: 2270" /></label>
                <label><span className={labelClass}>Descrição *</span><input className={inputClass} required value={productDraft.description} onChange={e => setProductDraft(s => ({ ...s, description: e.target.value }))} placeholder="Ex.: CAP ESG 50MM TIGRE" /></label>
                <label><span className={labelClass}>Categoria</span><input className={inputClass} value={productDraft.category} onChange={e => setProductDraft(s => ({ ...s, category: e.target.value }))} placeholder="Ex.: Conexão esgoto" /></label>
                <label><span className={labelClass}>Diâmetro (mm)</span><input className={inputClass} type="number" min="0" step="1" value={productDraft.diameter_mm} onChange={e => setProductDraft(s => ({ ...s, diameter_mm: e.target.value }))} placeholder="Ex.: 50" /></label>
                <label><span className={labelClass}>Marca</span><input className={inputClass} value={productDraft.brand} onChange={e => setProductDraft(s => ({ ...s, brand: e.target.value }))} placeholder="Ex.: Tigre" /></label>
                <label><span className={labelClass}>Unidade</span><input className={inputClass} value={productDraft.unit} onChange={e => setProductDraft(s => ({ ...s, unit: e.target.value }))} placeholder="UN" /></label>
<label>
  <span className={labelClass}>Unidades por embalagem</span>
  <input
    className={inputClass}
    type="number"
    min="1"
    step="1"
    value={productDraft.pieces_per_package}
    onChange={e => setProductDraft(s => ({ ...s, pieces_per_package: e.target.value }))}
    placeholder="Ex.: 25"
  />
  <span className="mt-1 block text-[11px] text-slate-500">
    Deixe vazio se o produto não tiver conversão por embalagem.
  </span>
</label>                <label><span className={labelClass}>Tipo de armazenamento *</span><select className={inputClass} required value={productDraft.storage} onChange={e => setProductDraft(s => ({ ...s, storage: e.target.value }))}><option value="" disabled>Selecione o tipo</option><option value="sacaria">Sacaria</option><option value="caixa">Caixa</option><option value="prateleira">Prateleira</option><option value="outro">Outro</option></select><span className="mt-1 block text-[11px] text-slate-500">Escolha o tipo. A localização física específica será cadastrada separadamente.</span></label>
                <label className="flex items-center gap-2 self-end rounded-lg bg-slate-50 px-3 py-3"><input type="checkbox" checked={productDraft.active} onChange={e => setProductDraft(s => ({ ...s, active: e.target.checked }))} /><span className="text-sm font-medium text-slate-700">Produto ativo</span></label>
                <label className="sm:col-span-2"><span className={labelClass}>Observações</span><textarea className={inputClass} rows={3} value={productDraft.notes} onChange={e => setProductDraft(s => ({ ...s, notes: e.target.value }))} placeholder="Informações adicionais sobre o produto..." /></label>
              </div>
              {productMessage && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{productMessage}</p>}
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                {editingProduct && isAdmin ? <Button kind="danger" type="button" disabled={savingProduct || deletingProduct} onClick={deleteProductPermanently}>{deletingProduct ? 'Excluindo...' : ' Inativar produto'}</Button> : <span />}
                <div className="flex flex-wrap justify-end gap-2"><Button type="button" onClick={() => setShowProductForm(false)}>Cancelar</Button><Button kind="primary" type="submit" disabled={savingProduct || deletingProduct}>{savingProduct ? 'Salvando...' : 'Salvar produto'}</Button></div>
              </div>
            </form>
          </div>}
        </>}

        {page === 'scene' && <>
  <div>
    <h2 className="text-2xl font-bold text-slate-900">Visualização do almoxarifado</h2>
    <p className="mt-1 text-sm text-slate-500">Modelo 3D preservado. Pesquise um produto para ver onde ele está.</p>
  </div>
  <ScenePage
    products={products}
    productLocations={productLocations}
    setProductLocations={setProductLocations}
    userId={session.user.id}
    profile={profile}
    onLocationsUpdated={() => setRefreshKey(v => v + 1)}
  />
</>}

        {page === 'movements' && <>
          {isAdmin && <section className="rounded-2xl border border-blue-200 bg-white p-5 shadow-sm">
            <div className="mb-4">
              <h2 className="text-lg font-bold text-slate-900">Registrar movimentação</h2>
              <p className="mt-1 text-sm text-slate-500">A operação atualiza o saldo e registra automaticamente o histórico.</p>
            </div>
            <form onSubmit={handleRegisterMovement} className="space-y-4">
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                <label><span className={labelClass}>Tipo de operação</span><select className={inputClass} value={operationType} onChange={e => { setOperationType(e.target.value as typeof operationType); setMovementFormMessage('') }}>
                  <option value="entrada">Entrada</option><option value="retirada">Retirada</option><option value="ajuste">Ajuste de saldo</option>
                </select></label>
                <label className="xl:col-span-2"><span className={labelClass}>Produto</span><select required className={inputClass} value={operationProductId} onChange={e => setOperationProductId(e.target.value)}><option value="">Selecione um produto</option>{activeProducts.map(p => <option key={p.id} value={p.id}>{p.code} — {p.description}</option>)}</select></label>
                <label><span className={labelClass}>{operationType === 'ajuste' ? 'Diferença (+ ou -)' : 'Quantidade'}</span><input required type="number" step="0.01" className={inputClass} value={operationQuantity} onChange={e => setOperationQuantity(e.target.value)} placeholder={operationType === 'ajuste' ? 'Ex.: 5 ou -3' : 'Ex.: 10'} /></label>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {(operationType === 'retirada' || (operationType === 'ajuste' && Number(operationQuantity.replace(',', '.')) < 0)) && <label><span className={labelClass}>Local de origem</span><select required className={inputClass} value={operationFromId} onChange={e => setOperationFromId(e.target.value)}><option value="">Selecione a origem</option>{locations.filter(l => l.active).map(l => <option key={l.id} value={l.id}>{l.code} — {l.name}</option>)}</select></label>}
                {(operationType === 'entrada' || (operationType === 'ajuste' && Number(operationQuantity.replace(',', '.')) > 0)) && <label><span className={labelClass}>Local de destino</span><select required className={inputClass} value={operationToId} onChange={e => setOperationToId(e.target.value)}><option value="">Selecione o destino</option>{locations.filter(l => l.active).map(l => <option key={l.id} value={l.id}>{l.code} — {l.name}</option>)}</select></label>}
              </div>
              <label className="block"><span className={labelClass}>Observação (opcional)</span><input className={inputClass} value={operationNote} onChange={e => setOperationNote(e.target.value)} maxLength={500} placeholder="Informe um motivo ou detalhe da movimentação" /></label>
              {movementFormMessage && <p className={`rounded-lg p-3 text-sm ${movementFormError ? 'border border-red-200 bg-red-50 text-red-700' : 'border border-emerald-200 bg-emerald-50 text-emerald-800'}`}>{movementFormMessage}</p>}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-500">Somente a conta administradora pode registrar operações.</p>
                <Button kind="primary" type="submit" disabled={savingMovement}>{savingMovement ? 'Registrando...' : 'Registrar movimentação'}</Button>
              </div>
            </form>
          </section>}
          {!isAdmin && <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">Apenas consulta: sua conta não possui permissão para registrar movimentações.</div>}
          <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-2xl font-bold text-slate-900">Histórico de movimentações</h2><p className="mt-1 text-sm text-slate-500">Consulte entradas, retiradas e ajustes registrados no estoque.</p></div><div className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-800">Consulta de histórico • Somente leitura</div></div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[{ label: 'Registros encontrados', value: movementCount, hint: 'Histórico carregado', color: 'text-slate-900' }, { label: 'Entradas', value: incomingCount, hint: 'Recebimentos registrados', color: 'text-emerald-700' }, { label: 'Retiradas', value: outgoingCount, hint: 'Saídas registradas', color: 'text-rose-700' }].map(item => <div key={item.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-semibold text-slate-500">{item.label}</p><p className={`mt-2 text-3xl font-bold ${item.color}`}>{item.value.toLocaleString('pt-BR')}</p><p className="mt-1 text-xs text-slate-400">{item.hint}</p></div>)}
          </div>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              <div className="xl:col-span-2"><label className={labelClass}>Pesquisar no histórico</label><input className={inputClass} value={movementSearch} onChange={e => setMovementSearch(e.target.value)} placeholder="Código, produto, responsável ou observação" /></div>
              <div><label className={labelClass}>Tipo de movimentação</label><select className={inputClass} value={movementTypeFilter} onChange={e => setMovementTypeFilter(e.target.value)}><option value="all">Todos os tipos</option><option value="entrada">Entrada</option><option value="retirada">Retirada</option><option value="ajuste">Ajuste</option></select></div>
              <div className="grid grid-cols-2 gap-2"><div><label className={labelClass}>De</label><input type="date" className={inputClass} value={movementDateFrom} onChange={e => setMovementDateFrom(e.target.value)} /></div><div><label className={labelClass}>Até</label><input type="date" className={inputClass} value={movementDateTo} onChange={e => setMovementDateTo(e.target.value)} /></div></div>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-slate-500">Exibindo <strong>{filteredMovements.length}</strong> de <strong>{movements.length}</strong> registros.</p><button onClick={() => { setMovementSearch(''); setMovementTypeFilter('all'); setMovementDateFrom(''); setMovementDateTo('') }} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50">Limpar filtros</button></div>
          </section>
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            {filteredMovements.length === 0 ? <div className="p-6"><EmptyState title={movements.length ? 'Nenhum resultado para esses filtros' : 'Nenhuma movimentação registrada'} detail={movements.length ? 'Tente alterar a pesquisa, o tipo ou o período selecionado.' : 'Quando houver entradas, retiradas ou ajustes, elas aparecerão aqui.'} /></div> : <div className="overflow-x-auto"><table className="w-full min-w-[1050px] text-left text-sm"><thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">Data e hora</th><th className="px-4 py-3">Tipo</th><th className="px-4 py-3">Produto</th><th className="px-4 py-3">Quantidade</th><th className="px-4 py-3">Origem / destino</th><th className="px-4 py-3">Responsável</th><th className="px-4 py-3">Observação</th></tr></thead><tbody className="divide-y divide-slate-100">{filteredMovements.map(m => { const product = products.find(p => p.id === m.product_id); const from = locations.find(l => l.id === m.from_location_id); const to = locations.find(l => l.id === m.to_location_id); const responsible = movementProfiles.find(p => p.id === m.created_by)?.full_name; const kind = ({ entrada: 'Entrada', retirada: 'Retirada', ajuste: 'Ajuste' } as Record<string, string>)[m.movement_type] ?? m.movement_type; return <tr key={m.id} className="hover:bg-slate-50/70"><td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">{new Date(m.created_at).toLocaleString('pt-BR')}</td><td className="px-4 py-3"><span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold ${m.movement_type === 'entrada' ? 'bg-emerald-50 text-emerald-700' : m.movement_type === 'retirada' ? 'bg-rose-50 text-rose-700' : 'bg-blue-50 text-blue-700'}`}>{kind}</span></td><td className="px-4 py-3"><p className="font-semibold text-slate-800">{product?.description ?? 'Produto não encontrado'}</p><p className="font-mono text-[11px] text-slate-400">{product?.code ?? m.product_id.slice(0, 8)}</p></td><td className="px-4 py-3 font-semibold tabular-nums">{Number(m.quantity).toLocaleString('pt-BR')}</td><td className="px-4 py-3 text-xs text-slate-600">{from?.name ?? m.destination_description ?? '—'}{to ? ` → ${to.name}` : ''}</td><td className="px-4 py-3 text-xs text-slate-600">{responsible || (m.created_by ? `ID ${m.created_by.slice(0, 8)}` : 'Não identificado')}</td><td className="max-w-[220px] px-4 py-3 text-xs text-slate-500">{m.note || m.destination_description || '—'}</td></tr> })}</tbody></table></div>}
          </section>
        </>}

        {page === 'locations' && <>
          <div><h2 className="text-2xl font-bold text-slate-900">Locais de armazenamento</h2><p className="mt-1 text-sm text-slate-500">Locais cadastrados para organizar os saldos do estoque.</p></div>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            {locations.length === 0 ? <EmptyState title="Nenhum local cadastrado" detail="Os endereços de armazenamento aparecerão aqui quando forem cadastrados." /> : <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm"><thead className="text-[10px] uppercase tracking-wide text-slate-400"><tr><th className="px-3 py-3">Código</th><th className="px-3 py-3">Nome</th><th className="px-3 py-3">Tipo</th><th className="px-3 py-3">Descrição</th><th className="px-3 py-3">Status</th></tr></thead><tbody className="divide-y divide-slate-100">{locations.map(l => <tr key={l.id}><td className="px-3 py-3 font-semibold">{l.code}</td><td className="px-3 py-3">{l.name}</td><td className="px-3 py-3">{l.location_type || '—'}</td><td className="px-3 py-3 text-slate-500">{l.description || '—'}</td><td className="px-3 py-3">{l.active ? 'Ativo' : 'Inativo'}</td></tr>)}</tbody></table></div>}
          </section>
        </>}

        {page === 'team' && <>
          <div><h2 className="text-2xl font-bold text-slate-900">Funcionários e permissões</h2><p className="mt-1 text-sm text-slate-500">Acesso individual por conta. A gestão de cargos será configurada antes de liberar o sistema para a equipe.</p></div>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="font-bold text-slate-900">Sua conta</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2"><div className="rounded-xl bg-slate-50 p-4"><div className={labelClass}>Nome</div><div className="text-sm font-semibold">{profile?.full_name || 'Nome não cadastrado'}</div></div><div className="rounded-xl bg-slate-50 p-4"><div className={labelClass}>Perfil de acesso</div><div className="text-sm font-semibold">{profile?.role || 'Perfil não encontrado'}</div></div><div className="rounded-xl bg-slate-50 p-4"><div className={labelClass}>E-mail</div><div className="break-all text-sm font-semibold">{session.user.email}</div></div><div className="rounded-xl bg-slate-50 p-4"><div className={labelClass}>Status</div><div className="text-sm font-semibold">{profile?.active === false ? 'Inativo' : 'Conta autenticada'}</div></div></div>
            <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">Não adicione funcionários por esta tela ainda. Primeiro vamos definir com segurança quem pode cadastrar produtos, alterar saldos e administrar contas.</p>
          </section>
        </>}
        
        {page === 'audit' && isAdmin && <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold text-slate-900">Auditoria de exclusões</h2>
              <p className="mt-1 text-sm text-slate-500">Histórico permanente dos produtos excluídos do sistema.</p>
            </div>
            <button
              onClick={() => setRefreshKey(v => v + 1)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Atualizar registros
            </button>
          </div>

          {auditError && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            Erro ao carregar auditoria: {auditError}
          </div>}

          <section className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold text-slate-500">Exclusões carregadas</p>
              <p className="mt-2 text-3xl font-bold text-slate-900">{auditRecords.length}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold text-slate-500">Exclusões hoje</p>
              <p className="mt-2 text-3xl font-bold text-rose-700">
                {auditRecords.filter(r => new Date(r.deleted_at).toDateString() === new Date().toDateString()).length}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold text-slate-500">Administradores envolvidos</p>
              <p className="mt-2 text-3xl font-bold text-blue-700">
                {new Set(auditRecords.map(r => r.administrador).filter(Boolean)).size}
              </p>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              <div className="xl:col-span-2">
                <label className={labelClass}>Pesquisar produto</label>
                <input
                  className={inputClass}
                  value={auditSearch}
                  onChange={e => setAuditSearch(e.target.value)}
                  placeholder="Código ou descrição do produto"
                />
              </div>
              <div>
                <label className={labelClass}>Administrador</label>
                <select className={inputClass} value={auditAdminFilter} onChange={e => setAuditAdminFilter(e.target.value)}>
                  <option value="all">Todos</option>
                  {[...new Set(auditRecords.map(r => r.administrador).filter((v): v is string => Boolean(v)))].map(name =>
                    <option key={name} value={name}>{name}</option>
                  )}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelClass}>De</label>
                  <input type="date" className={inputClass} value={auditDateFrom} onChange={e => setAuditDateFrom(e.target.value)} />
                </div>
                <div>
                  <label className={labelClass}>Até</label>
                  <input type="date" className={inputClass} value={auditDateTo} onChange={e => setAuditDateTo(e.target.value)} />
                </div>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500">
                Exibindo {auditRecords.filter(r => {
                  const search = auditSearch.toLowerCase()
                  const date = new Date(r.deleted_at)
                  return (
                    (!search || r.product_code.toLowerCase().includes(search) || r.product_description.toLowerCase().includes(search)) &&
                    (auditAdminFilter === 'all' || r.administrador === auditAdminFilter) &&
                    (!auditDateFrom || date >= new Date(`${auditDateFrom}T00:00:00`)) &&
                    (!auditDateTo || date <= new Date(`${auditDateTo}T23:59:59`))
                  )
                }).length} registros filtrados.
              </p>
              <button
                onClick={() => {
                  setAuditSearch('')
                  setAuditAdminFilter('all')
                  setAuditDateFrom('')
                  setAuditDateTo('')
                }}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Limpar filtros
              </button>
            </div>
          </section>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            {auditLoading ? <div className="p-8 text-center text-sm text-slate-500">Carregando auditoria...</div> :
              auditRecords.length === 0 ? <div className="p-8 text-center text-sm text-slate-500">
                Nenhuma exclusão registrada.
              </div> :
              <div className="overflow-x-auto">
                <table className="w-full min-w-[750px] text-left text-sm">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Data e hora</th>
                      <th className="px-4 py-3">Código</th>
                      <th className="px-4 py-3">Descrição do produto</th>
                      <th className="px-4 py-3">Administrador</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {auditRecords.filter(r => {
                      const search = auditSearch.toLowerCase()
                      const date = new Date(r.deleted_at)
                      return (
                        (!search || r.product_code.toLowerCase().includes(search) || r.product_description.toLowerCase().includes(search)) &&
                        (auditAdminFilter === 'all' || r.administrador === auditAdminFilter) &&
                        (!auditDateFrom || date >= new Date(`${auditDateFrom}T00:00:00`)) &&
                        (!auditDateTo || date <= new Date(`${auditDateTo}T23:59:59`))
                      )
                    }).map(r => <tr key={r.id} className="hover:bg-slate-50">
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">{new Date(r.deleted_at).toLocaleString('pt-BR')}</td>
                      <td className="px-4 py-3 font-mono font-semibold text-slate-800">{r.product_code}</td>
                      <td className="px-4 py-3 text-slate-700">{r.product_description}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{r.administrador || 'Não identificado'}</td>
                    </tr>)}
                  </tbody>
                </table>
              </div>
            }
          </section>
        </>}

      </div>
      <footer className="px-7 pb-6 text-center text-[10px] text-slate-400">Almoxarifado • Sistema interno</footer>
    </main>
  </div>
}

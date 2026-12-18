
import { useEffect, useMemo, useState } from 'react'
import { supabase } from './lib/supabase'

type UpdateRecord = {
  id: string
  criado_em: string
  usuario_nome: string | null
  total_analisados: number
  aumentos: number
  reducoes: number
  sem_alteracao: number
  primeira_carga: number
  nao_encontrados: number
  duplicados: number
}

type UpdateItem = {
  id: string
  codigo: string
  descricao: string | null
  localizacao: string
  quantidade_anterior: number | string | null
  quantidade_nova: number | string | null
  diferenca: number | string | null
  situacao: string
}

type SnapshotItem = {
  id: string
  product_id: string | null
  codigo: string
  descricao: string | null
  localizacao: string | null
  quantidade_nova: number | string | null
  situacao: string
}

type ComparisonItem = {
  id: string
  codigo: string
  descricao: string | null
  saldoA: number
  saldoB: number
  diferenca: number
  situacao: string
}

type SnapshotTotal = {
  codigo: string
  descricao: string | null
  saldo: number
}

const fmt = (value: unknown) =>
  Number(value ?? 0).toLocaleString('pt-BR', {
    maximumFractionDigits: 6,
  })

const fmtDate = (value: string) =>
  new Date(value).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

const labels: Record<string, string> = {
  aumentou: 'Aumentou',
  diminuiu: 'Diminuiu',
  primeira_carga: 'Primeiro registro',
  nao_encontrado: 'Não cadastrado',
  duplicado: 'Duplicado',
  adicionado: 'Adicionado',
  removido: 'Removido',
}

export default function StockHistory({ onBack }: { onBack: () => void }) {
  const [updates, setUpdates] = useState<UpdateRecord[]>([])
  const [selected, setSelected] = useState<UpdateRecord | null>(null)
  const [items, setItems] = useState<UpdateItem[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [dataInicial, setDataInicial] = useState('')
  const [dataFinal, setDataFinal] = useState('')
  const [detailLoading, setDetailLoading] = useState(false)
  const [error, setError] = useState('')

  const [comparisonA, setComparisonA] = useState('')
  const [comparisonB, setComparisonB] = useState('')
  const [comparisonItems, setComparisonItems] = useState<ComparisonItem[]>([])
  const [compareLoading, setCompareLoading] = useState(false)
  const [comparisonError, setComparisonError] = useState('')
  const [comparisonDone, setComparisonDone] = useState(false)

  useEffect(() => {
    let active = true

    async function loadHistory() {
      if (!supabase) {
        setError('Supabase não está configurado.')
        setLoading(false)
        return
      }

      setLoading(true)
      setError('')

      let query = supabase
        .from('estoque_atualizacoes')
        .select(
          'id, criado_em, usuario_nome, total_analisados, aumentos, reducoes, sem_alteracao, primeira_carga, nao_encontrados, duplicados'
        )
        .order('criado_em', { ascending: false })
        .limit(100)

      if (dataInicial) {
        query = query.gte(
          'criado_em',
          new Date(`${dataInicial}T00:00:00`).toISOString()
        )
      }

      if (dataFinal) {
        const fim = new Date(`${dataFinal}T00:00:00`)
        fim.setDate(fim.getDate() + 1)

        query = query.lt('criado_em', fim.toISOString())
      }

      const { data, error: queryError } = await query

      if (!active) return

      if (queryError) {
        setError(`Não foi possível carregar o histórico: ${queryError.message}`)
      } else {
        setUpdates((data ?? []) as UpdateRecord[])
      }

      setLoading(false)
    }

    void loadHistory()

    return () => {
      active = false
    }
  }, [dataInicial, dataFinal])

  async function compareUpdates() {
    if (!supabase || !comparisonA || !comparisonB) {
      setComparisonError('Selecione as duas atualizações.')
      return
    }

    if (comparisonA === comparisonB) {
      setComparisonError('Selecione duas atualizações diferentes.')
      return
    }

    setCompareLoading(true)
    setComparisonError('')
    setComparisonItems([])
    setComparisonDone(false)

    const [resultA, resultB] = await Promise.all([
      supabase
        .from('estoque_atualizacoes_snapshot')
        .select('id, product_id, codigo, descricao, localizacao, quantidade_nova, situacao')
        .eq('atualizacao_id', comparisonA),

      supabase
        .from('estoque_atualizacoes_snapshot')
        .select('id, product_id, codigo, descricao, localizacao, quantidade_nova, situacao')
        .eq('atualizacao_id', comparisonB),
    ])

    if (resultA.error || resultB.error) {
      setComparisonError(
        `Erro ao consultar snapshots: ${resultA.error?.message || resultB.error?.message}`
      )
      setCompareLoading(false)
      return
    }

    if (!resultA.data?.length || !resultB.data?.length) {
      setComparisonError(
        'Uma das atualizações ainda não possui snapshot completo. Somente atualizações confirmadas após a instalação do recurso podem ser comparadas.'
      )
      setCompareLoading(false)
      return
    }

    // Agrupa por produto e soma as quantidades,
    // evitando separar o saldo por localização.
    function buildTotals(rows: SnapshotItem[]) {
      const totals = new Map<string, SnapshotTotal>()

      rows.forEach(item => {
        if (
          !item.product_id ||
          item.situacao === 'nao_encontrado' ||
          item.situacao === 'duplicado'
        ) {
          return
        }

        const id = item.product_id
        const quantity = Number(item.quantidade_nova ?? 0)
        const existing = totals.get(id)

        if (existing) {
          existing.saldo += quantity
        } else {
          totals.set(id, {
            codigo: item.codigo,
            descricao: item.descricao,
            saldo: quantity,
          })
        }
      })

      return totals
    }

    const mapA = buildTotals(resultA.data as SnapshotItem[])
    const mapB = buildTotals(resultB.data as SnapshotItem[])

    const ids = new Set([...mapA.keys(), ...mapB.keys()])
    const differences: ComparisonItem[] = []

    ids.forEach(id => {
      const oldItem = mapA.get(id)
      const newItem = mapB.get(id)

      const oldQuantity = oldItem?.saldo ?? 0
      const newQuantity = newItem?.saldo ?? 0

      if (oldQuantity !== newQuantity) {
        differences.push({
          id,
          codigo: newItem?.codigo ?? oldItem?.codigo ?? '',
          descricao: newItem?.descricao ?? oldItem?.descricao ?? null,
          saldoA: oldQuantity,
          saldoB: newQuantity,
          diferenca: newQuantity - oldQuantity,
          situacao: !oldItem
            ? 'adicionado'
            : !newItem
              ? 'removido'
              : newQuantity > oldQuantity
                ? 'aumentou'
                : 'diminuiu',
        })
      }
    })

    differences.sort((a, b) =>
      a.codigo.localeCompare(b.codigo, 'pt-BR')
    )

    setComparisonItems(differences)
    setComparisonDone(true)
    setCompareLoading(false)
  }

  async function openDetails(update: UpdateRecord) {
    if (!supabase || detailLoading) return

    setSelected(update)
    setItems([])
    setSearch('')
    setDetailLoading(true)
    setError('')

    const { data, error: queryError } = await supabase
      .from('estoque_atualizacoes_itens')
      .select(
        'id, codigo, descricao, localizacao, quantidade_anterior, quantidade_nova, diferenca, situacao'
      )
      .eq('atualizacao_id', update.id)
      .order('codigo', { ascending: true })

    if (queryError) {
      setError(`Não foi possível carregar os detalhes: ${queryError.message}`)
    } else {
      setItems((data ?? []) as UpdateItem[])
    }

    setDetailLoading(false)
  }

  const filteredItems = useMemo(() => {
    const term = search.trim().toLowerCase()

    if (!term) return items

    return items.filter(item =>
      item.codigo.toLowerCase().includes(term) ||
      (item.descricao ?? '').toLowerCase().includes(term)
    )
  }, [items, search])

  const comparisonCounts = useMemo(() => ({
    aumentos: comparisonItems.filter(item => item.situacao === 'aumentou').length,
    reducoes: comparisonItems.filter(item => item.situacao === 'diminuiu').length,
    adicionados: comparisonItems.filter(item => item.situacao === 'adicionado').length,
    removidos: comparisonItems.filter(item => item.situacao === 'removido').length,
  }), [comparisonItems])

  const updateA = updates.find(update => update.id === comparisonA)
  const updateB = updates.find(update => update.id === comparisonB)

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.16em] text-[#174A7E]">
            Ferramenta administrativa
          </p>
          <h2 className="mt-1 text-2xl font-bold text-slate-900">
            Histórico de Estoque
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Consulte as atualizações oficiais realizadas e seus respectivos detalhes.
          </p>
        </div>

        <button
          onClick={onBack}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
        >
          Voltar
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </div>
      )}

      {selected ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Atualização selecionada
              </p>
              <h3 className="mt-1 font-bold text-slate-900">
                {fmtDate(selected.criado_em)}
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Responsável: {selected.usuario_nome || 'Não informado'}
              </p>
            </div>

            <button
              onClick={() => {
                setSelected(null)
                setItems([])
                setError('')
              }}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Voltar ao histórico
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              ['Analisados', selected.total_analisados],
              ['Aumentos', selected.aumentos],
              ['Reduções', selected.reducoes],
              ['Sem alteração', selected.sem_alteracao],
              ['Não encontrados', selected.nao_encontrados],
              ['Duplicados', selected.duplicados],
            ].map(([label, value]) => (
              <div
                key={String(label)}
                className="rounded-xl border border-slate-200 bg-white p-3"
              >
                <p className="text-xs text-slate-500">{label}</p>
                <p className="mt-1 text-xl font-bold text-slate-900">
                  {fmt(value)}
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-900">
                  Produtos desta atualização
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  São exibidos os produtos que tiveram alteração ou algum problema no relatório.
                </p>
              </div>

              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Buscar código ou descrição..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 sm:max-w-xs"
              />
            </div>

            {detailLoading ? (
              <p className="py-8 text-center text-sm text-slate-500">
                Carregando detalhes...
              </p>
            ) : filteredItems.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                Nenhum produto encontrado nesta atualização.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[850px] text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                    <tr>
                      {[
                        'Código',
                        'Descrição',
                        'Local',
                        'Saldo anterior',
                        'Saldo novo',
                        'Diferença',
                        'Situação',
                      ].map(label => (
                        <th key={label} className="px-3 py-3">
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-100">
                    {filteredItems.map(item => (
                      <tr key={item.id}>
                        <td className="px-3 py-3 font-bold text-[#174A7E]">
                          {item.codigo}
                        </td>
                        <td className="max-w-[260px] px-3 py-3">
                          {item.descricao || '—'}
                        </td>
                        <td className="px-3 py-3">{item.localizacao}</td>
                        <td className="px-3 py-3">
                          {item.quantidade_anterior == null
                            ? '—'
                            : fmt(item.quantidade_anterior)}
                        </td>
                        <td className="px-3 py-3">
                          {item.quantidade_nova == null
                            ? '—'
                            : fmt(item.quantidade_nova)}
                        </td>
                        <td
                          className={`px-3 py-3 font-bold ${
                            Number(item.diferenca ?? 0) > 0
                              ? 'text-emerald-700'
                              : Number(item.diferenca ?? 0) < 0
                                ? 'text-rose-700'
                                : 'text-slate-500'
                          }`}
                        >
                          {item.diferenca == null
                            ? '—'
                            : `${Number(item.diferenca) > 0 ? '+' : ''}${fmt(item.diferenca)}`}
                        </td>
                        <td className="px-3 py-3">
                          {labels[item.situacao] ?? item.situacao}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="font-bold text-slate-900">
              Comparar duas atualizações
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Escolha duas atualizações para descobrir o que mudou no saldo de cada produto entre elas.
            </p>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                Atualização A
                <select
                  value={comparisonA}
                  onChange={e => {
                    setComparisonA(e.target.value)
                    setComparisonDone(false)
                    setComparisonError('')
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"
                >
                  <option value="">Selecione a primeira atualização</option>
                  {updates.map(update => (
                    <option key={update.id} value={update.id}>
                      {fmtDate(update.criado_em)} — {update.usuario_nome || 'Sem responsável'}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                Atualização B
                <select
                  value={comparisonB}
                  onChange={e => {
                    setComparisonB(e.target.value)
                    setComparisonDone(false)
                    setComparisonError('')
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"
                >
                  <option value="">Selecione a segunda atualização</option>
                  {updates.map(update => (
                    <option key={update.id} value={update.id}>
                      {fmtDate(update.criado_em)} — {update.usuario_nome || 'Sem responsável'}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                onClick={() => void compareUpdates()}
                disabled={compareLoading || !comparisonA || !comparisonB}
                className="rounded-lg bg-[#174A7E] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#10375f] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {compareLoading ? 'Comparando...' : 'Comparar atualizações'}
              </button>

              {(comparisonA || comparisonB) && (
                <button
                  onClick={() => {
                    setComparisonA('')
                    setComparisonB('')
                    setComparisonItems([])
                    setComparisonDone(false)
                    setComparisonError('')
                  }}
                  className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Limpar comparação
                </button>
              )}
            </div>

            {comparisonError && (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                {comparisonError}
              </div>
            )}

            {comparisonDone && (
              <div className="mt-5 space-y-4">
                <div className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
                  <p>
                    <strong>Atualização A:</strong>{' '}
                    {updateA ? fmtDate(updateA.criado_em) : '—'}
                  </p>
                  <p className="mt-1">
                    <strong>Atualização B:</strong>{' '}
                    {updateB ? fmtDate(updateB.criado_em) : '—'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                    <p className="text-xs text-emerald-700">Aumentaram</p>
                    <p className="mt-1 text-2xl font-bold text-emerald-800">
                      {comparisonCounts.aumentos}
                    </p>
                  </div>

                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
                    <p className="text-xs text-rose-700">Diminuíram</p>
                    <p className="mt-1 text-2xl font-bold text-rose-800">
                      {comparisonCounts.reducoes}
                    </p>
                  </div>

                  <div className="rounded-xl border border-blue-200 bg-blue-50 p-3">
                    <p className="text-xs text-blue-700">Adicionados</p>
                    <p className="mt-1 text-2xl font-bold text-blue-800">
                      {comparisonCounts.adicionados}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <p className="text-xs text-slate-600">Removidos</p>
                    <p className="mt-1 text-2xl font-bold text-slate-800">
                      {comparisonCounts.removidos}
                    </p>
                  </div>
                </div>

                <div>
                  <h4 className="mb-3 font-bold text-slate-900">
                    Diferenças encontradas: {comparisonItems.length} produtos
                  </h4>

                  {comparisonItems.length === 0 ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center text-sm font-medium text-emerald-800">
                      Nenhuma diferença encontrada entre essas atualizações.
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full min-w-[750px] text-left text-xs">
                        <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                          <tr>
                            {[
                              'Código',
                              'Descrição',
                              'Saldo A',
                              'Saldo B',
                              'Diferença',
                              'Situação',
                            ].map(label => (
                              <th key={label} className="px-3 py-3">
                                {label}
                              </th>
                            ))}
                          </tr>
                        </thead>

                        <tbody className="divide-y divide-slate-100">
                          {comparisonItems.map(item => (
                            <tr key={item.id} className="hover:bg-slate-50">
                              <td className="px-3 py-3 font-bold text-[#174A7E]">
                                {item.codigo}
                              </td>
                              <td className="max-w-[260px] px-3 py-3">
                                {item.descricao || '—'}
                              </td>
                              <td className="px-3 py-3">
                                {fmt(item.saldoA)}
                              </td>
                              <td className="px-3 py-3">
                                {fmt(item.saldoB)}
                              </td>
                              <td
                                className={`px-3 py-3 font-bold ${
                                  item.diferenca > 0
                                    ? 'text-emerald-700'
                                    : item.diferenca < 0
                                      ? 'text-rose-700'
                                      : 'text-slate-500'
                                }`}
                              >
                                {item.diferenca > 0 ? '+' : ''}
                                {fmt(item.diferenca)}
                              </td>
                              <td className="px-3 py-3 font-semibold">
                                {labels[item.situacao] ?? item.situacao}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-4 py-4">
              <h3 className="font-bold text-slate-900">
                Atualizações realizadas
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Últimas 100 atualizações registradas.
              </p>

              <div className="mt-4 flex flex-wrap items-end gap-3">
                <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                  Data inicial
                  <input
                    type="date"
                    value={dataInicial}
                    onChange={e => setDataInicial(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>

                <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                  Data final
                  <input
                    type="date"
                    value={dataFinal}
                    onChange={e => setDataFinal(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>

                <button
                  onClick={() => {
                    setDataInicial('')
                    setDataFinal('')
                  }}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Limpar filtros
                </button>
              </div>
            </div>

            {loading ? (
              <p className="py-10 text-center text-sm text-slate-500">
                Carregando histórico...
              </p>
            ) : updates.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">
                Nenhuma atualização registrada ainda.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {updates.map(update => (
                  <button
                    key={update.id}
                    onClick={() => void openDetails(update)}
                    className="grid w-full gap-3 px-4 py-4 text-left transition hover:bg-slate-50 sm:grid-cols-[1.4fr_1fr_auto] sm:items-center"
                  >
                    <div>
                      <p className="font-bold text-slate-900">
                        {fmtDate(update.criado_em)}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Responsável: {update.usuario_nome || 'Não informado'}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                      <span className="text-emerald-700">
                        ↑ {update.aumentos} aumentos
                      </span>
                      <span className="text-rose-700">
                        ↓ {update.reducoes} reduções
                      </span>
                      <span className="text-slate-500">
                        {update.nao_encontrados} não encontrados
                      </span>
                    </div>

                    <span className="text-sm font-semibold text-[#174A7E]">
                      Ver detalhes →
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  )
}

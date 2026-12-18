
import { useMemo, useState } from 'react'
import { supabase } from './lib/supabase'

type InputItem = {
  linha: number
  codigo: string
  descricao: string
  localizacao: string
  quantidade: string
}

type PreviewItem = InputItem & {
  product_id?: string | null
  produto_descricao?: string | null
  anterior?: number | string | null
  diferenca?: number | string | null
  situacao: string
}

type Totals = Record<string, number>

type Preview = {
  id: string
  expira_em?: string
  totais?: Totals
  itens?: PreviewItem[]
}

function parseQuantity(raw: string): string | null {
  const value = raw.trim().replace(/\s/g, '')
  if (!value) return null

  let normalized = value

  if (value.includes(',')) {
    normalized = value.replace(/\./g, '').replace(',', '.')
  }

  if (!/^\d+(\.\d{1,6})?$/.test(normalized)) return null

  const parsed = Number(normalized)

  return Number.isFinite(parsed) && parsed >= 0
    ? parsed.toFixed(6)
    : null
}

function parseReport(source: string): {
  items: InputItem[]
  errors: string[]
} {
  const items: InputItem[] = []
  const errors: string[] = []

  source.split(/\r?\n/).forEach((line, index) => {
    if (!line.trim()) return

    const cols = line.split('\t').map(x => x.trim())

    if (cols.length < 4) {
      errors.push(
        `Linha ${index + 1}: esperado localização, produto, unidade e quantidade separados por tabulação.`
      )
      return
    }

    let location = cols[0].trim().toUpperCase()

    if (/^\d+$/.test(location)) {
      location = `L${location}`
    }

    const product = cols[1]
    const match = product.match(/^([^\s-]+)\s+-\s+(.+)$/)
    const quantity = parseQuantity(cols[3])

    if (!location || !match || quantity === null) {
      errors.push(
        `Linha ${index + 1}: não foi possível identificar localização, código ou quantidade.`
      )
      return
    }

    items.push({
      linha: index + 1,
      codigo: match[1].trim(),
      descricao: match[2].trim(),
      localizacao: location,
      quantidade: quantity,
    })
  })

  return { items, errors }
}

const situationLabel: Record<string, string> = {
  aumentou: 'Aumentou',
  diminuiu: 'Diminuiu',
  primeira_carga: 'Primeiro registro',
  nao_encontrado: 'Produto não cadastrado',
  duplicado: 'Duplicado no relatório',
  inalterado: 'Sem alteração',
}

const number = (value: unknown) =>
  Number(value ?? 0).toLocaleString('pt-BR', {
    maximumFractionDigits: 6,
  })

export default function StockUpdate({
  onBack,
}: {
  onBack: () => void
}) {
  const [source, setSource] = useState('')
  const [preview, setPreview] = useState<Preview | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState(false)

  const parsed = useMemo(() => parseReport(source), [source])
  const items = preview?.itens ?? []
  const totals = preview?.totais ?? {}

  function getTotal(...keys: string[]): number {
    for (const key of keys) {
      if (totals[key] !== undefined && totals[key] !== null) {
        return Number(totals[key])
      }
    }

    return 0
  }

  async function compare() {
    if (!supabase || busy) return

    if (!parsed.items.length || parsed.errors.length) {
      setMessage(
        parsed.errors[0] ?? 'Cole um relatório válido antes de comparar.'
      )
      setError(true)
      return
    }

    setBusy(true)
    setMessage('Gerando prévia segura no banco...')
    setError(false)
    setPreview(null)

    const { data, error: rpcError } = await supabase.rpc(
      'gerar_previa_estoque_oficial',
      {
        p_itens: parsed.items.map(
          ({ codigo, descricao, localizacao, quantidade }) => ({
            codigo,
            descricao,
            localizacao,
            quantidade,
          })
        ),
      }
    )

    setBusy(false)

    if (rpcError) {
      setMessage(`Não foi possível comparar: ${rpcError.message}`)
      setError(true)
      return
    }

    const retorno = data as (Preview & { previa_id?: string }) | null

    const result = retorno
      ? {
          ...retorno,
          id: retorno.previa_id ?? retorno.id,
        }
      : null

    if (!result?.id) {
      setMessage(
        'O banco retornou a prévia, mas não enviou o identificador.'
      )
      setError(true)
      return
    }

    setPreview(result)
    setMessage('Prévia criada. Confira os resultados antes de confirmar.')
    setError(false)
  }

  async function confirm() {
    if (!supabase || !preview?.id || busy) return

    const ok = window.confirm(
      'Confirma a atualização dos saldos oficiais? O estoque e as posições 3D não serão alterados.'
    )

    if (!ok) return

    setBusy(true)
    setMessage('Confirmando atualização...')
    setError(false)

    const { data, error: rpcError } = await supabase.rpc(
      'confirmar_previa_estoque_oficial',
      {
        p_previa_id: preview.id,
      }
    )

    setBusy(false)

    if (rpcError) {
      setMessage(`Atualização não realizada: ${rpcError.message}`)
      setError(true)
      return
    }

    const result = (data ?? {}) as Record<string, unknown>

    setMessage(
      `Atualização concluída. ${number(result.total_itens ?? result.total)} linha(s) processada(s). Consulte o histórico para conferir os detalhes.`
    )

    setPreview(null)
    setSource('')
  }

  const summaryCards = [
    {
      label: 'Analisados',
      value: getTotal('total_analisados', 'total', 'analisados') || items.length,
      color: 'text-slate-900',
      background: 'bg-slate-50',
      border: 'border-slate-200',
    },
    {
      label: 'Aumentos',
      value: getTotal('aumentos', 'aumento'),
      color: 'text-emerald-700',
      background: 'bg-emerald-50',
      border: 'border-emerald-200',
    },
    {
      label: 'Reduções',
      value: getTotal('reducoes', 'reducao'),
      color: 'text-rose-700',
      background: 'bg-rose-50',
      border: 'border-rose-200',
    },
    {
      label: 'Sem alteração',
      value: getTotal(
        'sem_alteracao',
        'inalterados',
        'inalterado'
      ),
      color: 'text-slate-700',
      background: 'bg-slate-50',
      border: 'border-slate-200',
    },
    {
      label: 'Primeiro registro',
      value: getTotal('primeira_carga', 'primeiros_registros'),
      color: 'text-blue-700',
      background: 'bg-blue-50',
      border: 'border-blue-200',
    },
    {
      label: 'Não encontrados',
      value: getTotal('nao_encontrados', 'nao_encontrado'),
      color: 'text-amber-700',
      background: 'bg-amber-50',
      border: 'border-amber-200',
    },
    {
      label: 'Duplicados',
      value: getTotal('duplicados', 'duplicado'),
      color: 'text-purple-700',
      background: 'bg-purple-50',
      border: 'border-purple-200',
    },
  ]

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.16em] text-[#174A7E]">
            Ferramenta administrativa
          </p>
          <h2 className="mt-1 text-2xl font-bold text-slate-900">
            Atualização de Estoque
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Compare o relatório diário com o último saldo oficial salvo.
          </p>
        </div>

        <button
          onClick={onBack}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
        >
          Voltar
        </button>
      </div>

      <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm leading-6 text-blue-900">
        <strong>Como usar:</strong> copie as mesmas quatro colunas da aba
        Importação (localização, produto, unidade e quantidade) e cole abaixo.
        A localização oficial será preservada. Esta ferramenta não altera o
        estoque interno nem o layout 3D.
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <label className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-500">
          Relatório copiado do sistema
        </label>

        <textarea
          value={source}
          onChange={e => {
            setSource(e.target.value)
            setPreview(null)
            setMessage('')
          }}
          rows={9}
          className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs leading-6 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          placeholder={'L4\t2262 - CONEXAO ESG = ANEL BORRACHA 40mm 37050407 TIGRE\tPECA\t420,000000\nL4\t2263 - CONEXAO ESG = ANEL BORRACHA 50mm 37050504 TIGRE\tPECA\t4.553,000000'}
        />

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500">
            {parsed.items.length} linha(s) reconhecida(s) ·{' '}
            {parsed.errors.length} linha(s) com problema
          </p>

          <button
            onClick={compare}
            disabled={busy || !source.trim()}
            className="rounded-lg bg-[#174A7E] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#10395f] disabled:opacity-40"
          >
            {busy ? 'Processando...' : 'Comparar estoque'}
          </button>
        </div>
      </div>

      {parsed.errors.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <strong>Linhas que precisam ser corrigidas:</strong>

          <ul className="mt-2 list-disc pl-5">
            {parsed.errors.slice(0, 8).map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>

          {parsed.errors.length > 8 && (
            <p className="mt-1">
              E mais {parsed.errors.length - 8} linha(s).
            </p>
          )}
        </div>
      )}

      {message && (
        <div
          className={`rounded-xl border p-4 text-sm leading-6 ${
            error
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-slate-200 bg-slate-50 text-slate-700'
          }`}
        >
          {message}
        </div>
      )}

      {preview && (
        <>
          {/* Indicadores da comparação */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
            {summaryCards.map(card => (
              <div
                key={card.label}
                className={`rounded-xl border ${card.border} ${card.background} p-4`}
              >
                <p className="text-xs font-semibold text-slate-500">
                  {card.label}
                </p>
                <p className={`mt-2 text-2xl font-bold ${card.color}`}>
{number(card.value)}                </p>
              </div>
            ))}
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-4 py-3">
              <h3 className="font-bold text-slate-900">
                Resultado da comparação
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                A diferença é calculada como quantidade nova menos quantidade
                anterior.
              </p>
            </div>

            <div className="max-h-[480px] overflow-auto">
              <table className="w-full min-w-[850px] text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                  <tr>
                    {[
                      'Local',
                      'Código',
                      'Descrição',
                      'Saldo anterior',
                      'Saldo novo',
                      'Diferença',
                      'Situação',
                    ].map(x => (
                      <th key={x} className="px-3 py-3">
                        {x}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {items.map((item, i) => (
                    <tr key={`${item.linha}-${i}`}>
                      <td className="px-3 py-3 font-bold">
                        {item.localizacao}
                      </td>

                      <td className="px-3 py-3 font-semibold text-[#174A7E]">
                        {item.codigo}
                      </td>

                      <td className="max-w-[280px] px-3 py-3">
                        {item.descricao}
                      </td>

                      <td className="px-3 py-3">
                        {item.anterior == null
                          ? '—'
                          : number(item.anterior)}
                      </td>

                      <td className="px-3 py-3">
                        {number(item.quantidade)}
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
                          : `${Number(item.diferenca) > 0 ? '+' : ''}${number(item.diferenca)}`}
                      </td>

                      <td className="px-3 py-3">
                        {situationLabel[item.situacao] ?? item.situacao}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <button
              onClick={() => setPreview(null)}
              disabled={busy}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600"
            >
              Descartar prévia
            </button>

            <button
              onClick={confirm}
              disabled={busy}
              className="rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-40"
            >
              {busy ? 'Confirmando...' : 'Confirmar atualização'}
            </button>
          </div>
        </>
      )}
    </section>
  )
}

import { useMemo, useState } from 'react'
import { supabase } from './lib/supabase'

type ParsedRow = {
  row: number
  code: string
  category: string
  description: string
  manufacturer_code: string
  brand: string
  unit: string
  quantity: number
  raw: string
  issues: string[]
}
type ExistingProduct = { code: string }

const INITIAL_LOCATION_CODE = 'ESTOQUE-INICIAL-SEM-LOCALIZACAO'

function parseQuantity(value: string): number | null {
  const cleaned = value.trim().replace(/\s/g, '')
  if (!cleaned) return null
  const integerPart = cleaned.includes(',') ? cleaned.split(',')[0] : cleaned
  const normalized = integerPart.replace(/\./g, '')
  if (!/^\d+$/.test(normalized)) return null
  const quantity = Number(normalized)
  return Number.isSafeInteger(quantity) ? quantity : null
}

function parseLine(raw: string, row: number): ParsedRow | null {
  const columns = raw.split('\t').map(part => part.trim()).filter(Boolean)
  if (columns.length < 3) return null
  const unit = columns[columns.length - 2]
  const quantityText = columns[columns.length - 1]
  const quantity = parseQuantity(quantityText)
  if (quantity === null) return null

  let productText = columns.slice(0, -2).join(' ').trim()
  // Remove the leading warehouse/location marker (e.g. L4 or 4).
  productText = productText.replace(/^\S+\s+/, '')
  const codeMatch = productText.match(/^([^\s-]+)\s+-\s+(.+)$/)
  if (!codeMatch) return null
  const code = codeMatch[1].trim()
  const fullDescription = codeMatch[2].trim()
  const equalsParts = fullDescription.split('=')
  const category = equalsParts.length > 1 ? equalsParts[0].trim() : ''
  let detail = equalsParts.length > 1 ? equalsParts.slice(1).join('=').trim() : fullDescription

  let brand = ''
  let manufacturer_code = ''
  const tokens = detail.split(/\s+/).filter(Boolean)
  const last = tokens[tokens.length - 1] ?? ''
  if (/^[A-ZÀ-Ü][A-ZÀ-Ü0-9/-]*$/.test(last) && /[A-ZÀ-Ü]/.test(last)) {
    brand = last
    tokens.pop()
  }
  // O código do fabricante pode aparecer mesmo quando a marca não foi informada.
  const possibleManufacturerCode = tokens[tokens.length - 1] ?? ''
  if (/^\d{4,14}$/.test(possibleManufacturerCode)) {
    manufacturer_code = possibleManufacturerCode
    tokens.pop()
  }
  detail = tokens.join(' ').trim()
  const issues: string[] = []
  if (!category) issues.push('Categoria não identificada')
  if (!detail) issues.push('Descrição não identificada')
  if (!unit) issues.push('Unidade não identificada')
  return { row, code, category, description: detail || fullDescription, manufacturer_code, brand, unit, quantity, raw, issues }
}

export default function ImportProducts({ existingProducts, onImported, onBack }: {
  existingProducts: ExistingProduct[]
  onImported: () => void
  onBack: () => void
}) {
  const [source, setSource] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState(false)
  const [report, setReport] = useState<string[]>([])
  const [edits, setEdits] = useState<Record<number, Partial<ParsedRow>>>({})
  const parsed = useMemo(() => source.split(/\r?\n/).map((line, index) => parseLine(line, index + 1)).filter((item): item is ParsedRow => item !== null), [source])
  const unparsedCount = source.split(/\r?\n/).filter(line => line.trim()).length - parsed.length
  const existingCodes = new Set(existingProducts.map(item => item.code.trim().toLocaleLowerCase()))
  const seen = new Set<string>()
  const rows = parsed.map(item => {
    const edited = { ...item, ...(edits[item.row] ?? {}) }
    const key = edited.code.toLocaleLowerCase()
    const duplicate = existingCodes.has(key) || seen.has(key)
    seen.add(key)
    const issues = [!edited.code.trim() ? 'Código não identificado' : '', !edited.category.trim() ? 'Categoria não identificada' : '', !edited.description.trim() ? 'Descrição não identificada' : '', !edited.unit.trim() ? 'Unidade não identificada' : ''].filter(Boolean)
    return { ...edited, issues, duplicate }
  })
  const readyCount = rows.filter(item => !item.duplicate && item.issues.length === 0).length
  const reviewCount = rows.filter(item => !item.duplicate && item.issues.length > 0).length
  const duplicateCount = rows.filter(item => item.duplicate).length

  async function importRows() {
    if (!supabase || busy) return
    const toImport = rows.filter(item => !item.duplicate)
    if (!toImport.length) { setMessage('Não há produtos novos para importar.'); setError(true); return }
    const withReview = toImport.filter(item => item.issues.length > 0)
    if (withReview.length) { setMessage('Corrija ou revise os registros sinalizados antes de importar.'); setError(true); return }
    const confirmed = window.confirm(`Importar ${toImport.length} produto(s) e seus saldos iniciais? Os saldos positivos irão para “Estoque inicial — Sem localização definida”. Produtos existentes serão preservados.`)
    if (!confirmed) return

    setBusy(true)
    setMessage('Enviando lote para validação segura no banco...')
    setError(false)
    setReport([])

    const payload = toImport.map(item => ({
      code: item.code.trim(),
      description: item.description.trim(),
      category: item.category.trim(),
      manufacturer_code: item.manufacturer_code.trim() || null,
      brand: item.brand.trim() || null,
      unit: item.unit.trim(),
      storage_type: 'outro',
      quantity: String(item.quantity),
    }))

    const { data, error: importError } = await supabase.rpc(
      'importar_produtos_estoque_inicial',
      { p_items: payload },
    )

    setBusy(false)

    if (importError) {
      setMessage(`Importação cancelada: ${importError.message}. Nenhum produto deste lote foi gravado; corrija o problema e tente novamente.`)
      setError(true)
      return
    }

    const result = data as {
      success?: boolean
      imported?: number
      duplicates?: number
      with_stock?: number
      without_stock?: number
      duplicate_codes?: string[]
    } | null

    if (!result?.success) {
      setMessage('O banco não confirmou a importação. Nenhum resultado foi considerado concluído.')
      setError(true)
      return
    }

    const imported = Number(result.imported ?? 0)
    const duplicates = Number(result.duplicates ?? 0)
    const withStock = Number(result.with_stock ?? 0)
    const withoutStock = Number(result.without_stock ?? 0)
    const duplicateCodes = Array.isArray(result.duplicate_codes) ? result.duplicate_codes : []

    setMessage(
      `Importação concluída: ${imported} produto(s) cadastrado(s), ${withStock} saldo(s) positivo(s) registrado(s), ${withoutStock} produto(s) com quantidade zero e ${duplicates} código(s) duplicado(s) ignorado(s).`,
    )
    setError(false)
    if (duplicateCodes.length) {
      setReport(duplicateCodes.map(code => `Código ${code}: já estava cadastrado e foi preservado.`))
    }
    if (imported > 0) onImported()
  }

  return <section className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="text-xs font-bold uppercase tracking-[.16em] text-[#174A7E]">Ferramenta administrativa</p><h2 className="mt-1 text-2xl font-bold text-slate-900">Importação de produtos</h2><p className="mt-1 text-sm text-slate-500">Cole os dados tabulados do sistema antigo, confira a leitura e importe produtos e saldos.</p></div>
      <button onClick={onBack} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">Voltar</button>
    </div>
    <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm leading-6 text-blue-900"><strong>Formato esperado:</strong> localização (ex.: L4), código interno - descrição, unidade e quantidade. O sistema ignora a localização original e direciona os saldos para <strong>Estoque inicial — Sem localização definida</strong>. Quantidades zero também serão preservadas no cadastro.</div>
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <label className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-500">Dados copiados do sistema antigo</label>
      <textarea value={source} onChange={e => { setSource(e.target.value); setEdits({}); setMessage(''); setReport([]) }} rows={8} className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs leading-6 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" placeholder={'L4\t2262 - CONEXAO ESG = ANEL BORRACHA 40mm 37050407 TIGRE\tPECA\t420,000000\nL4\t2263 - CONEXAO ESG = ANEL BORRACHA 50mm 37050504 TIGRE\tPECA\t4.553,000000'} />
      <p className="mt-2 text-xs text-slate-500">Copie diretamente as linhas da tabela, incluindo as colunas separadas por tabulação.</p>
    </div>
    <div className="grid gap-3 sm:grid-cols-4">
      {[['Linhas lidas', rows.length], ['Prontas', readyCount], ['Revisar', reviewCount + unparsedCount], ['Duplicadas', duplicateCount]].map(([label, value]) => <div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold text-slate-900">{value}</p></div>)}
    </div>
    {rows.length > 0 && <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="border-b border-slate-100 px-4 py-3"><h3 className="font-bold text-slate-900">Prévia da importação</h3><p className="mt-1 text-xs text-slate-500">Nenhum dado será gravado até você confirmar.</p></div><div className="max-h-[440px] overflow-auto"><table className="w-full min-w-[950px] text-left text-xs"><thead className="sticky top-0 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500"><tr>{['Código','Categoria','Descrição','Cód. fabricante','Marca','Un.','Quantidade','Situação'].map(x => <th key={x} className="px-3 py-3">{x}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{rows.map(item => <tr key={`${item.row}-${item.code}`}><td className="px-3 py-3 font-bold text-[#174A7E]"><input aria-label="Código interno" className="w-24 rounded border border-slate-200 px-2 py-1 font-bold text-[#174A7E]" value={item.code} onChange={e => setEdits(old => ({ ...old, [item.row]: { ...old[item.row], code: e.target.value } }))} /></td><td className="px-3 py-3"><input aria-label="Categoria" className="w-32 rounded border border-slate-200 px-2 py-1" value={item.category} onChange={e => setEdits(old => ({ ...old, [item.row]: { ...old[item.row], category: e.target.value } }))} /></td><td className="max-w-[260px] px-3 py-3"><input aria-label="Descrição" className="w-64 rounded border border-slate-200 px-2 py-1" value={item.description} onChange={e => setEdits(old => ({ ...old, [item.row]: { ...old[item.row], description: e.target.value } }))} /></td><td className="px-3 py-3 font-mono"><input aria-label="Código do fabricante" className="w-28 rounded border border-slate-200 px-2 py-1 font-mono" value={item.manufacturer_code} onChange={e => setEdits(old => ({ ...old, [item.row]: { ...old[item.row], manufacturer_code: e.target.value } }))} /></td><td className="px-3 py-3"><input aria-label="Marca" className="w-24 rounded border border-slate-200 px-2 py-1" value={item.brand} onChange={e => setEdits(old => ({ ...old, [item.row]: { ...old[item.row], brand: e.target.value } }))} /></td><td className="px-3 py-3"><input aria-label="Unidade" className="w-16 rounded border border-slate-200 px-2 py-1" value={item.unit} onChange={e => setEdits(old => ({ ...old, [item.row]: { ...old[item.row], unit: e.target.value } }))} /></td><td className="px-3 py-3 font-semibold"><input aria-label="Quantidade" type="number" min="0" step="1" className="w-24 rounded border border-slate-200 px-2 py-1" value={item.quantity} onChange={e => setEdits(old => ({ ...old, [item.row]: { ...old[item.row], quantity: Math.max(0, Math.floor(Number(e.target.value) || 0)) } }))} /></td><td className="px-3 py-3">{item.duplicate ? <span className="font-bold text-rose-700">Código duplicado</span> : item.issues.length ? <span className="text-amber-700" title={item.issues.join('; ')}>{item.issues.join('; ')}</span> : <span className="font-bold text-emerald-700">Pronto</span>}</td></tr>)}</tbody></table></div></div>}
    {unparsedCount > 0 && <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{unparsedCount} linha(s) não puderam ser interpretadas e não serão importadas. Confira se as colunas estão separadas por tabulação.</p>}
    {message && <div className={`rounded-xl border p-4 text-sm leading-6 ${error ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-slate-200 bg-slate-50 text-slate-700'}`}>{message}</div>}
    {report.length > 0 && <div className="rounded-xl border border-rose-200 bg-white p-4"><h3 className="font-bold text-rose-800">Relatório de falhas</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-700">{report.map((line, index) => <li key={index}>{line}</li>)}</ul></div>}
    <div className="flex flex-wrap justify-end gap-2"><button onClick={() => { setSource(''); setEdits({}); setMessage(''); setReport([]) }} disabled={busy} className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 disabled:opacity-50">Limpar</button><button onClick={importRows} disabled={busy || readyCount === 0 || reviewCount > 0} className="rounded-lg bg-[#174A7E] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#10395f] disabled:cursor-not-allowed disabled:opacity-40">{busy ? 'Importando...' : `Importar ${readyCount} produto(s)`}</button></div>
  </section>
}

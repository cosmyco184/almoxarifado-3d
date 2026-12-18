
import { useEffect, useMemo, useState } from 'react'
import { supabase } from './lib/supabase'

type Product = {
  id: string
  code: string
  description: string
  category: string | null
  brand: string | null
  unit: string | null
  pieces_per_package: number | null
}

type StockBalance = {
  product_id: string
  location_id: string
  quantity: number | string
  updated_at: string
}

type Location = {
  id: string
  code: string
  name: string
  active: boolean
}

type StockStatus = 'Com saldo' | 'Saldo zero' | 'Sem registro'

type ReportRow = {
  product: Product
  quantity: number
  locations: string
  status: StockStatus
}

const formatNumber = (value: number) =>
  new Intl.NumberFormat('pt-BR', {
    maximumFractionDigits: 3,
  }).format(value)

export default function StockReport({ onBack }: { onBack: () => void }) {
  const [products, setProducts] = useState<Product[]>([])
  const [balances, setBalances] = useState<StockBalance[]>([])
  const [locationsData, setLocationsData] = useState<Location[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('Todas')
  const [location, setLocation] = useState('Todas')
  const [statusFilter, setStatusFilter] = useState('Todas')

  useEffect(() => {
    async function loadReport() {
      setLoading(true)
      setError('')

      try {
        if (!supabase) {
          throw new Error('Cliente Supabase não inicializado.')
        }

        const [productsResult, balancesResult, locationsResult] =
          await Promise.all([
            supabase
              .from('products')
              .select('id, code, description, category, brand, unit, pieces_per_package')
              .eq('active', true)
              .order('code')
              .range(0, 9999),

            supabase
              .from('stock_balances')
              .select('product_id, location_id, quantity, updated_at')
              .range(0, 9999),

            supabase
              .from('locations')
              .select('id, code, name, active')
              .order('name')
              .range(0, 9999),
          ])

        if (productsResult.error) throw productsResult.error
        if (balancesResult.error) throw balancesResult.error
        if (locationsResult.error) throw locationsResult.error

        setProducts((productsResult.data || []) as Product[])
        setBalances((balancesResult.data || []) as StockBalance[])
        setLocationsData((locationsResult.data || []) as Location[])
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Não foi possível carregar o relatório.'
        )
      } finally {
        setLoading(false)
      }
    }

    loadReport()
  }, [])

  const categories = useMemo(
    () => [
      'Todas',
      ...Array.from(
        new Set(
          products
            .map((product) => product.category)
            .filter((value): value is string => Boolean(value))
        )
      ).sort(),
    ],
    [products]
  )

  const locations = useMemo(
    () => [
      { id: 'Todas', label: 'Todas as localizações' },
      ...locationsData
        .filter((item) => item.active !== false)
        .map((item) => ({
          id: item.id,
          label: `${item.code} - ${item.name}`,
        })),
    ],
    [locationsData]
  )

  const rows = useMemo<ReportRow[]>(() => {
    return products.map((product) => {
      const productBalances = balances.filter(
        (item) => item.product_id === product.id
      )

      const selectedBalances =
        location === 'Todas'
          ? productBalances
          : productBalances.filter(
              (item) => item.location_id === location
            )

      const quantity = selectedBalances.reduce(
        (total, item) => total + Number(item.quantity || 0),
        0
      )

      const status: StockStatus =
        selectedBalances.length === 0
          ? 'Sem registro'
          : quantity === 0
            ? 'Saldo zero'
            : 'Com saldo'

      const locationText =
        selectedBalances.length > 0
          ? selectedBalances
              .map((item) => {
                const found = locationsData.find(
                  (loc) => loc.id === item.location_id
                )

                const name = found
                  ? `${found.code} - ${found.name}`
                  : 'Local não identificado'

                return `${name}: ${formatNumber(Number(item.quantity || 0))}`
              })
              .join(' | ')
          : 'Sem registro'

      return { product, quantity, locations: locationText, status }
    })
  }, [products, balances, locationsData, location])

  const filteredRows = useMemo(() => {
    const term = search.trim().toLowerCase()

    return rows
      .filter((row) => {
        const matchesSearch =
          !term ||
          row.product.code.toLowerCase().includes(term) ||
          row.product.description.toLowerCase().includes(term) ||
          (row.product.brand || '').toLowerCase().includes(term)

        const matchesCategory =
          category === 'Todas' || row.product.category === category

        const matchesStatus =
          statusFilter === 'Todas' || row.status === statusFilter

        return matchesSearch && matchesCategory && matchesStatus
      })
      .sort((a, b) => b.quantity - a.quantity)
  }, [rows, search, category, statusFilter])

  const totalQuantity = filteredRows.reduce(
    (total, row) => total + row.quantity,
    0
  )

  const withBalance = rows.filter(
    (row) => row.status === 'Com saldo'
  ).length

  const zeroBalance = rows.filter(
    (row) => row.status === 'Saldo zero'
  ).length

  const withoutRecord = rows.filter(
    (row) => row.status === 'Sem registro'
  ).length

  const lastUpdate = balances.reduce<string | null>(
    (latest, item) =>
      !latest || item.updated_at > latest
        ? item.updated_at
        : latest,
    null
  )

  const statusStyle = (status: StockStatus) => {
    if (status === 'Com saldo') {
      return 'bg-emerald-50 text-emerald-700'
    }

    if (status === 'Saldo zero') {
      return 'bg-amber-50 text-amber-700'
    }

    return 'bg-red-50 text-red-700'
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
            Almoxarifado
          </p>
          <h1 className="text-2xl font-bold text-slate-900">
            Relatório Geral de Estoque
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Consulta dos saldos cadastrados no estoque.
          </p>
        </div>

        <button
          onClick={onBack}
          className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Voltar
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500">
          Carregando relatório de estoque...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-sm text-slate-500">Produtos ativos</p>
              <p className="mt-2 text-3xl font-bold text-slate-900">
                {products.length}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-sm text-slate-500">Quantidade total</p>
              <p className="mt-2 text-3xl font-bold text-blue-700">
                {formatNumber(totalQuantity)}
              </p>
            </div>

            <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm">
              <p className="text-sm text-emerald-700">Com saldo</p>
              <p className="mt-2 text-3xl font-bold text-emerald-700">
                {withBalance}
              </p>
            </div>

            <div className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
              <p className="text-sm text-amber-700">Saldo zero</p>
              <p className="mt-2 text-3xl font-bold text-amber-700">
                {zeroBalance}
              </p>
            </div>

            <div className="rounded-2xl border border-red-200 bg-white p-5 shadow-sm">
              <p className="text-sm text-red-700">Sem registro</p>
              <p className="mt-2 text-3xl font-bold text-red-700">
                {withoutRecord}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Pesquisar código, descrição ou marca..."
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-blue-500"
              />

              <select
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-blue-500"
              >
                {categories.map((item) => (
                  <option key={item} value={item}>
                    {item === 'Todas' ? 'Todas as categorias' : item}
                  </option>
                ))}
              </select>

              <select
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-blue-500"
              >
                {locations.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-blue-500"
              >
                <option value="Todas">Todas as situações</option>
                <option value="Com saldo">Com saldo</option>
                <option value="Saldo zero">Saldo zero</option>
                <option value="Sem registro">Sem registro</option>
              </select>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>{filteredRows.length} produto(s) encontrado(s)</span>
              <span>
                Última atualização:{' '}
                {lastUpdate
                  ? new Date(lastUpdate).toLocaleString('pt-BR')
                  : 'Sem registros'}
              </span>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Código</th>
                    <th className="px-4 py-3">Descrição</th>
                    <th className="px-4 py-3">Categoria</th>
                    <th className="px-4 py-3">Marca</th>
                    <th className="px-4 py-3">Localizações</th>
                    <th className="px-4 py-3 text-right">Saldo</th>
                    <th className="px-4 py-3">Unidade</th>
                    <th className="px-4 py-3">Conversão</th>
                    <th className="px-4 py-3">Situação</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {filteredRows.map((row) => {
                    const packageSize = row.product.pieces_per_package
                    const unit = row.product.unit || 'UN'
                    const fullPackages =
                      packageSize && packageSize > 0
                        ? Math.floor(row.quantity / packageSize)
                        : 0
                    const remainder =
                      packageSize && packageSize > 0
                        ? row.quantity % packageSize
                        : 0

                    return (
                      <tr key={row.product.id} className="hover:bg-slate-50">
                        <td className="whitespace-nowrap px-4 py-3 font-semibold text-slate-800">
                          {row.product.code}
                        </td>

                        <td className="px-4 py-3 text-slate-700">
                          {row.product.description}
                        </td>

                        <td className="px-4 py-3 text-slate-600">
                          {row.product.category || '-'}
                        </td>

                        <td className="px-4 py-3 text-slate-600">
                          {row.product.brand || '-'}
                        </td>

                        <td className="max-w-xs px-4 py-3 text-xs text-slate-500">
                          {row.locations}
                        </td>

                        <td className="whitespace-nowrap px-4 py-3 text-right font-bold text-slate-900">
                          {formatNumber(row.quantity)}
                        </td>

                        <td className="px-4 py-3 text-slate-600">
                          {unit}
                        </td>

                        <td className="px-4 py-3">
                          {packageSize && packageSize > 0 ? (
                            <div>
                              <p className="text-xs text-slate-500">
                                {formatNumber(packageSize)} {unit} por embalagem
                              </p>
                              <p className="mt-1 font-semibold text-emerald-700">
                                {formatNumber(fullPackages)} embalagens
                                {remainder > 0 &&
                                  ` + ${formatNumber(remainder)} ${unit}`}
                              </p>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">
                              Não configurada
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyle(row.status)}`}
                          >
                            {row.status}
                          </span>
                        </td>
                      </tr>
                    )
                  })}

                  {filteredRows.length === 0 && (
                    <tr>
                      <td
                        colSpan={9}
                        className="px-4 py-10 text-center text-slate-500"
                      >
                        Nenhum produto encontrado.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  )
}

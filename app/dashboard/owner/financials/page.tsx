'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import {
  Download,
  TrendingUp,
  Wallet,
  PiggyBank,
  Percent,
  Building2,
  ReceiptText,
  Receipt,
} from 'lucide-react'

interface FinancialRow {
  outletId: string
  outletName: string
  totalSalesCount: number
  totalRevenue: number
  totalCost: number
  grossProfit: number
  totalExpenses: number
  netProfit: number
  marginPercentage: number
}

function toLocalDateInputValue(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export default function GlobalFinancialsPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [financialData, setFinancialData] = useState<FinancialRow[]>([])

  const todayStr = toLocalDateInputValue(new Date())
  const yesterdayStr = toLocalDateInputValue(new Date(Date.now() - 86_400_000))

  const [filterMode, setFilterMode] = useState<'single' | 'range'>('single')
  const [singleDate, setSingleDate] = useState<string>(todayStr)
  const [startDate, setStartDate] = useState<string>(todayStr)
  const [endDate, setEndDate] = useState<string>(todayStr)

  // Totals
  const [grandRevenue, setGrandRevenue] = useState(0)
  const [grandCost, setGrandCost] = useState(0)
  const [grandGrossProfit, setGrandGrossProfit] = useState(0)
  const [grandExpenses, setGrandExpenses] = useState(0)
  const [grandNetProfit, setGrandNetProfit] = useState(0)
  const [grandMargin, setGrandMargin] = useState(0)

  const fetchFinancials = useCallback(async () => {
    try {
      setLoading(true)

      // Verifikasi sesi & ambil company_id milik Owner
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session?.user?.email) {
        router.replace('/login')
        return
      }

      const { data: currentUser } = await supabase
        .from('users')
        .select('company_id')
        .eq('email', session.user.email)
        .single()

      if (!currentUser?.company_id) {
        setFinancialData([])
        return
      }

      const myCompanyId = currentUser.company_id

      const rawStart = filterMode === 'single' ? singleDate : startDate
      const rawEnd = filterMode === 'single' ? singleDate : endDate

      const effectiveStart = rawStart && rawEnd && rawStart > rawEnd ? rawEnd : rawStart
      const effectiveEnd = rawStart && rawEnd && rawStart > rawEnd ? rawStart : rawEnd

      const startIso = effectiveStart
        ? new Date(`${effectiveStart}T00:00:00.000`).toISOString()
        : null
      const endIso = effectiveEnd
        ? new Date(`${effectiveEnd}T23:59:59.999`).toISOString()
        : null

      let itemsQuery = supabase
        .from('transaction_items')
        .select(`
          qty,
          subtotal,
          products(cost_price),
          transactions!inner(created_at, outlet_id, company_id)
        `)
        .eq('transactions.company_id', myCompanyId)

      let txQuery = supabase
        .from('transactions')
        .select('id, outlet_id')
        .eq('company_id', myCompanyId)

      let expQuery = supabase
        .from('operational_expenses')
        .select('id, outlet_id, amount')
        .eq('company_id', myCompanyId)

      if (startIso) {
        itemsQuery = itemsQuery.gte('transactions.created_at', startIso)
        txQuery = txQuery.gte('created_at', startIso)
        expQuery = expQuery.gte('created_at', startIso)
      }

      if (endIso) {
        itemsQuery = itemsQuery.lte('transactions.created_at', endIso)
        txQuery = txQuery.lte('created_at', endIso)
        expQuery = expQuery.lte('created_at', endIso)
      }

      // Jalankan query terisolasi berdasarkan company_id secara paralel
      const [outletsRes, itemsRes, txRes, expRes] = await Promise.all([
        supabase
          .from('outlets')
          .select('id, name')
          .eq('company_id', myCompanyId)
          .order('name', { ascending: true }),
        itemsQuery,
        txQuery,
        expQuery,
      ])

      if (outletsRes.error) throw outletsRes.error
      if (itemsRes.error) throw itemsRes.error
      if (txRes.error) throw txRes.error

      const outlets = outletsRes.data || []
      const itemsData = itemsRes.data || []
      const transactionsData = txRes.data || []
      const expensesData = expRes.data || []

      const rows: FinancialRow[] = []
      let totRev = 0
      let totCost = 0
      let totExp = 0

      outlets.forEach((outlet) => {
        const outletItems = itemsData.filter((i: any) => i.transactions?.outlet_id === outlet.id)
        const outletTxs = transactionsData.filter((t: any) => t.outlet_id === outlet.id)
        const outletExps = expensesData.filter((e: any) => e.outlet_id === outlet.id)

        const revenue = outletItems.reduce((s, i: any) => s + Number(i.subtotal || 0), 0)
        const cost = outletItems.reduce(
          (s, i: any) => s + Number(i.qty || 0) * Number(i.products?.cost_price || 0),
          0
        )
        const expenses = outletExps.reduce((s, e: any) => s + Number(e.amount || 0), 0)
        const grossProfit = revenue - cost
        const netProfit = grossProfit - expenses
        const margin = revenue > 0 ? (netProfit / revenue) * 100 : 0

        totRev += revenue
        totCost += cost
        totExp += expenses

        rows.push({
          outletId: outlet.id,
          outletName: outlet.name,
          totalSalesCount: outletTxs.length,
          totalRevenue: revenue,
          totalCost: cost,
          grossProfit,
          totalExpenses: expenses,
          netProfit,
          marginPercentage: margin,
        })
      })

      // Urutkan cabang berdasarkan pendapatan terbesar
      rows.sort((a, b) => b.totalRevenue - a.totalRevenue)

      const totGross = totRev - totCost
      const totNet = totGross - totExp
      const totMargin = totRev > 0 ? (totNet / totRev) * 100 : 0

      setFinancialData(rows)
      setGrandRevenue(totRev)
      setGrandCost(totCost)
      setGrandGrossProfit(totGross)
      setGrandExpenses(totExp)
      setGrandNetProfit(totNet)
      setGrandMargin(totMargin)
    } catch (err) {
      console.error('Gagal memuat laporan finansial:', err)
    } finally {
      setLoading(false)
    }
  }, [filterMode, singleDate, startDate, endDate, router])

  useEffect(() => {
    fetchFinancials()
  }, [fetchFinancials])

  const exportExcel = () => {
    if (financialData.length === 0) return

    const headers = [
      'Cabang',
      'Total Struk',
      'Total Omzet (Rp)',
      'Total HPP (Rp)',
      'Laba Kotor (Rp)',
      'Beban Operasional (Rp)',
      'Laba Bersih (Rp)',
      'Net Margin (%)',
    ]
    const csvRows = financialData.map((r) => [
      `"${r.outletName.replace(/"/g, '""')}"`,
      r.totalSalesCount,
      r.totalRevenue,
      r.totalCost,
      r.grossProfit,
      r.totalExpenses,
      r.netProfit,
      `${r.marginPercentage.toFixed(1)}%`,
    ])

    const csvString = [headers.join(','), ...csvRows.map((row) => row.join(','))].join('\n')
    const blob = new Blob(['\uFEFF' + csvString], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)

    const suffix =
      filterMode === 'single'
        ? singleDate || 'all'
        : `${startDate || 'all'}_sd_${endDate || 'all'}`

    const link = document.createElement('a')
    link.href = url
    link.download = `Laporan_Finansial_MatrixPaint_${suffix}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  return (
    <div className="p-3 min-[375px]:p-4 sm:p-6 lg:p-8 pb-24 md:pb-8 max-w-7xl mx-auto space-y-5 sm:space-y-7">
      {/* HEADER PAGE */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3.5">
        <div>
          <h1 className="text-lg min-[375px]:text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Laporan Finansial Global
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-1">
            Rekapitulasi Omzet, HPP, Beban Operasional, dan Laba Bersih Lintas Cabang.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto justify-between sm:justify-start lg:justify-end">
          {/* 2 OPSI FILTER: PER TANGGAL & DARI - SAMPAI */}
          <div className="bg-white px-2.5 py-1.5 rounded-2xl border border-slate-200 flex flex-wrap items-center gap-2 text-[11px] sm:text-xs shadow-2xs">
            <div className="bg-slate-100 p-0.5 rounded-xl flex items-center">
              <button
                type="button"
                onClick={() => setFilterMode('single')}
                className={`px-2.5 py-1 rounded-lg font-semibold transition cursor-pointer ${
                  filterMode === 'single'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Per Tanggal
              </button>
              <button
                type="button"
                onClick={() => {
                  setStartDate(singleDate || todayStr)
                  setEndDate(singleDate || todayStr)
                  setFilterMode('range')
                }}
                className={`px-2.5 py-1 rounded-lg font-semibold transition cursor-pointer ${
                  filterMode === 'range'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Dari - Sampai
              </button>
            </div>

            {filterMode === 'single' ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="date"
                  value={singleDate}
                  onChange={(e) => setSingleDate(e.target.value)}
                  className="px-2 py-1 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 font-semibold focus:outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setSingleDate(todayStr)}
                  className={`px-2 py-1 rounded-lg font-semibold transition cursor-pointer ${
                    singleDate === todayStr
                      ? 'bg-blue-50 text-blue-700 border border-blue-200'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Hari Ini
                </button>
                <button
                  type="button"
                  onClick={() => setSingleDate(yesterdayStr)}
                  className={`px-2 py-1 rounded-lg font-semibold transition cursor-pointer ${
                    singleDate === yesterdayStr
                      ? 'bg-blue-50 text-blue-700 border border-blue-200'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Kemarin
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1 text-slate-600 font-medium">
                  <span>Dari</span>
                  <input
                    type="date"
                    value={startDate}
                    max={endDate || undefined}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="px-2 py-1 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 font-semibold focus:outline-none focus:border-blue-500"
                  />
                </label>
                <label className="flex items-center gap-1 text-slate-600 font-medium">
                  <span>Sampai</span>
                  <input
                    type="date"
                    value={endDate}
                    min={startDate || undefined}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="px-2 py-1 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 font-semibold focus:outline-none focus:border-blue-500"
                  />
                </label>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={exportExcel}
            disabled={loading || financialData.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] disabled:opacity-50 text-white rounded-2xl text-xs font-semibold shadow-xs transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-6 animate-pulse">
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-5 gap-3.5 sm:gap-4">
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n} className="bg-white h-24 rounded-3xl border border-slate-200 p-5" />
            ))}
          </div>
          <div className="bg-white h-72 rounded-3xl border border-slate-200 p-5" />
        </div>
      ) : (
        <>
          {/* SUMMARY CARDS */}
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-5 gap-3.5 sm:gap-4">
            <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/80 shadow-sm flex items-start justify-between gap-2.5">
              <div className="min-w-0">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Total Omzet
                </p>
                <h2 className="text-base sm:text-lg font-extrabold text-blue-600 mt-1.5 break-words">
                  Rp {grandRevenue.toLocaleString('id-ID')}
                </h2>
              </div>
              <div className="w-8 h-8 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>

            <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/80 shadow-sm flex items-start justify-between gap-2.5">
              <div className="min-w-0">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Modal (HPP)
                </p>
                <h2 className="text-base sm:text-lg font-extrabold text-slate-800 mt-1.5 break-words">
                  Rp {grandCost.toLocaleString('id-ID')}
                </h2>
              </div>
              <div className="w-8 h-8 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                <Wallet className="w-4 h-4" />
              </div>
            </div>

            <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/80 shadow-sm flex items-start justify-between gap-2.5">
              <div className="min-w-0">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Beban Operasional
                </p>
                <h2 className="text-base sm:text-lg font-extrabold text-amber-600 mt-1.5 break-words">
                  Rp {grandExpenses.toLocaleString('id-ID')}
                </h2>
              </div>
              <div className="w-8 h-8 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <Receipt className="w-4 h-4" />
              </div>
            </div>

            <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/80 shadow-sm flex items-start justify-between gap-2.5">
              <div className="min-w-0">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Laba Bersih
                </p>
                <h2
                  className={`text-base sm:text-lg font-extrabold mt-1.5 break-words ${
                    grandNetProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  Rp {grandNetProfit.toLocaleString('id-ID')}
                </h2>
              </div>
              <div className="w-8 h-8 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <PiggyBank className="w-4 h-4" />
              </div>
            </div>

            <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/80 shadow-sm flex items-start justify-between gap-2.5">
              <div className="min-w-0">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Net Margin
                </p>
                <h2 className="text-base sm:text-lg font-extrabold text-indigo-600 mt-1.5">
                  {grandMargin.toFixed(1)}%
                </h2>
              </div>
              <div className="w-8 h-8 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <Percent className="w-4 h-4" />
              </div>
            </div>
          </div>

          {/* RINCIAN FINANSIAL CABANG */}
          <div className="bg-white border border-slate-200/80 rounded-3xl shadow-sm overflow-hidden">
            <div className="p-4 sm:px-6 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Building2 className="w-4 h-4 text-blue-600 shrink-0" />
                <h2 className="font-bold text-xs sm:text-sm text-slate-800 truncate">
                  Rincian Performa Keuntungan per Cabang Toko
                </h2>
              </div>
              <span className="text-[11px] font-semibold text-slate-400 shrink-0">
                {financialData.length} cabang
              </span>
            </div>

            {financialData.length === 0 ? (
              <div className="text-center py-14 px-4 space-y-1.5">
                <ReceiptText className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-xs sm:text-sm font-semibold text-slate-600">
                  Belum ada data cabang
                </p>
                <p className="text-[11px] text-slate-400">
                  Tambahkan cabang toko terlebih dahulu untuk melihat laporan finansial.
                </p>
              </div>
            ) : (
              <>
                {/* TAMPILAN MOBILE (< 768px) */}
                <div className="md:hidden divide-y divide-slate-100">
                  {financialData.map((row) => (
                    <div key={row.outletId} className="p-3.5 min-[375px]:p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-bold text-xs sm:text-sm text-slate-900 truncate">
                            {row.outletName}
                          </h3>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {row.totalSalesCount} Transaksi / Struk
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded-xl bg-indigo-50 text-indigo-700 font-bold text-[11px] shrink-0">
                          Margin {row.marginPercentage.toFixed(1)}%
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 bg-slate-50 p-3 rounded-2xl text-[11px]">
                        <div className="min-w-0">
                          <p className="text-[10px] text-slate-400">Omzet</p>
                          <p className="font-bold text-blue-600 truncate mt-0.5">
                            Rp {row.totalRevenue.toLocaleString('id-ID')}
                          </p>
                        </div>
                        <div className="min-w-0 text-right">
                          <p className="text-[10px] text-slate-400">Modal HPP</p>
                          <p className="font-semibold text-slate-600 truncate mt-0.5">
                            Rp {row.totalCost.toLocaleString('id-ID')}
                          </p>
                        </div>
                        <div className="min-w-0">
                          <p className="text-[10px] text-slate-400">Beban Ops</p>
                          <p className="font-semibold text-amber-600 truncate mt-0.5">
                            Rp {row.totalExpenses.toLocaleString('id-ID')}
                          </p>
                        </div>
                        <div className="min-w-0 text-right">
                          <p className="text-[10px] text-slate-400">Laba Bersih</p>
                          <p
                            className={`font-bold truncate mt-0.5 ${
                              row.netProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                          >
                            Rp {row.netProfit.toLocaleString('id-ID')}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* TAMPILAN DESKTOP / TABLET (>= 768px) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold text-slate-500 uppercase">
                        <th className="py-3.5 px-5">Cabang Toko</th>
                        <th className="py-3.5 px-4 text-center">Volume</th>
                        <th className="py-3.5 px-4 text-right">Pendapatan</th>
                        <th className="py-3.5 px-4 text-right">Modal (HPP)</th>
                        <th className="py-3.5 px-4 text-right">Beban Ops</th>
                        <th className="py-3.5 px-4 text-right">Laba Bersih</th>
                        <th className="py-3.5 px-5 text-center">Net Margin</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {financialData.map((row) => (
                        <tr key={row.outletId} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3.5 px-5 font-bold text-slate-900 whitespace-nowrap">
                            {row.outletName}
                          </td>
                          <td className="py-3.5 px-4 text-center font-medium whitespace-nowrap">
                            {row.totalSalesCount} Struk
                          </td>
                          <td className="py-3.5 px-4 text-right font-bold text-blue-600 whitespace-nowrap">
                            Rp {row.totalRevenue.toLocaleString('id-ID')}
                          </td>
                          <td className="py-3.5 px-4 text-right text-slate-500 whitespace-nowrap">
                            Rp {row.totalCost.toLocaleString('id-ID')}
                          </td>
                          <td className="py-3.5 px-4 text-right text-amber-600 font-medium whitespace-nowrap">
                            Rp {row.totalExpenses.toLocaleString('id-ID')}
                          </td>
                          <td
                            className={`py-3.5 px-4 text-right font-bold whitespace-nowrap ${
                              row.netProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                          >
                            Rp {row.netProfit.toLocaleString('id-ID')}
                          </td>
                          <td className="py-3.5 px-5 text-center font-bold text-indigo-600 whitespace-nowrap">
                            {row.marginPercentage.toFixed(1)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-50/90 border-t-2 border-slate-200 font-bold text-xs text-slate-900">
                        <td className="py-3.5 px-5">TOTAL KESELURUHAN</td>
                        <td className="py-3.5 px-4 text-center">
                          {financialData.reduce((s, r) => s + r.totalSalesCount, 0)} Struk
                        </td>
                        <td className="py-3.5 px-4 text-right text-blue-600 whitespace-nowrap">
                          Rp {grandRevenue.toLocaleString('id-ID')}
                        </td>
                        <td className="py-3.5 px-4 text-right text-slate-600 whitespace-nowrap">
                          Rp {grandCost.toLocaleString('id-ID')}
                        </td>
                        <td className="py-3.5 px-4 text-right text-amber-600 whitespace-nowrap">
                          Rp {grandExpenses.toLocaleString('id-ID')}
                        </td>
                        <td className="py-3.5 px-4 text-right text-emerald-600 whitespace-nowrap">
                          Rp {grandNetProfit.toLocaleString('id-ID')}
                        </td>
                        <td className="py-3.5 px-5 text-center text-indigo-600">
                          {grandMargin.toFixed(1)}%
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </>
            )}
          </div>
        </>
      )}
    </div>
  )
}
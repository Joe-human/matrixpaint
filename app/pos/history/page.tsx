'use client'

import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import {
  Receipt,
  Search,
  RefreshCw,
  Printer,
  CheckCircle2,
  Clock,
  MapPin,
  X,
  FileText,
  User,
  Calendar,
  Fuel,
  Vault,
  HandCoins,
  Radio,
} from 'lucide-react'

interface SaleRecord {
  id: string
  invoice_no: string
  subtotal_amount?: number | null
  discount_amount?: number | null
  total_amount: number
  paid_amount?: number | null
  change_amount?: number | null
  change_method?: string | null
  remaining_debt?: number | null
  payment_method: string
  payment_status: 'paid' | 'unpaid'
  customer_name?: string | null
  customer_phone?: string | null
  created_at: string
  updated_at?: string | null
  users: { name: string } | null
  transaction_items: {
    id: string
    qty: number
    price: number
    subtotal: number
    products: { name: string; sku: string } | null
  }[]
}

interface OperationalExpenseRecord {
  id: string
  category: string
  description: string
  amount: number
  created_at: string
  users?: { name: string } | null
}

interface CashierShiftRecord {
  id: string
  start_time: string
  end_time: string | null
  initial_cash: number
  expected_cash: number | null
  final_cash: number | null
  status: 'open' | 'closed'
  users?: { name: string } | null
}

type BonStatusKey = 'unpaid' | 'installment' | 'paid'

export default function SalesHistoryPage() {
  const [activeTab, setActiveTab] = useState<'sales' | 'bon' | 'expenses' | 'shifts'>('sales')
  const [sales, setSales] = useState<SaleRecord[]>([])
  const [expenses, setExpenses] = useState<OperationalExpenseRecord[]>([])
  const [shifts, setShifts] = useState<CashierShiftRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [selectedSale, setSelectedSale] = useState<SaleRecord | null>(null)
  const [outletName, setOutletName] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'unpaid'>('all')
  const [dateFilter, setDateFilter] = useState('')
  const [searchQuery, setSearchQuery] = useState('')

  const getUserScope = useCallback(async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession()
    if (!session) return null

    const { data: byId } = await supabase
      .from('users')
      .select('company_id, outlet_id, outlets(name)')
      .eq('id', session.user.id)
      .maybeSingle()

    if (byId) return byId

    if (session.user.email) {
      const { data: byEmail } = await supabase
        .from('users')
        .select('company_id, outlet_id, outlets(name)')
        .eq('email', session.user.email)
        .maybeSingle()
      return byEmail
    }

    return null
  }, [])

  const fetchHistory = useCallback(
    async (isManual = false, silent = false) => {
      if (isManual) setRefreshing(true)
      else if (!silent) setLoading(true)

      try {
        const userData = await getUserScope()
        if (!userData) return

        const activeCompanyId = userData.company_id || null
        setOutletName((userData.outlets as any)?.name || 'Semua Cabang')

        let salesQuery = supabase
          .from('transactions')
          .select(`
            id,
            invoice_no,
            subtotal_amount,
            discount_amount,
            total_amount,
            paid_amount,
            change_amount,
            change_method,
            remaining_debt,
            payment_method,
            payment_status,
            customer_name,
            customer_phone,
            created_at,
            users(name),
            transaction_items(
              id,
              qty,
              price,
              subtotal,
              products(name, sku)
            )
          `)
          .order('created_at', { ascending: false })

        if (activeCompanyId) salesQuery = salesQuery.eq('company_id', activeCompanyId)
        if (userData.outlet_id) salesQuery = salesQuery.eq('outlet_id', userData.outlet_id)

        let expQuery = supabase
          .from('operational_expenses')
          .select('id, category, description, amount, created_at, users(name)')
          .order('created_at', { ascending: false })

        if (activeCompanyId) expQuery = expQuery.eq('company_id', activeCompanyId)
        if (userData.outlet_id) expQuery = expQuery.eq('outlet_id', userData.outlet_id)

        let shiftQuery = supabase
          .from('cashier_shifts')
          .select(
            'id, start_time, end_time, initial_cash, expected_cash, final_cash, status, users(name)'
          )
          .order('start_time', { ascending: false })

        if (userData.outlet_id) shiftQuery = shiftQuery.eq('outlet_id', userData.outlet_id)

        const [salesRes, expRes, shiftRes] = await Promise.all([
          salesQuery,
          expQuery,
          shiftQuery,
        ])

        if (salesRes.error) throw salesRes.error
        if (expRes.error) throw expRes.error
        if (shiftRes.error) throw shiftRes.error

        if (salesRes.data) {
          const list = salesRes.data as unknown as SaleRecord[]
          setSales(list)
          setSelectedSale((prev) => (prev ? list.find((s) => s.id === prev.id) || null : null))
        }
        if (expRes.data) {
          setExpenses(expRes.data as unknown as OperationalExpenseRecord[])
        }
        if (shiftRes.data) {
          setShifts(shiftRes.data as unknown as CashierShiftRecord[])
        }
      } catch (err) {
        console.error('Gagal mengambil riwayat transaksi:', err)
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [getUserScope]
  )

  useEffect(() => {
    fetchHistory()

    let channel: ReturnType<typeof supabase.channel> | null = null
    let isMounted = true

    const setupRealtime = async () => {
      const scope = await getUserScope()
      if (!isMounted || !scope) return

      const outletFilter = scope.outlet_id ? `outlet_id=eq.${scope.outlet_id}` : undefined

      channel = supabase
        .channel(`pos-history-realtime-${scope.outlet_id || 'all'}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'transactions', filter: outletFilter },
          () => {
            fetchHistory(false, true)
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'operational_expenses', filter: outletFilter },
          () => {
            fetchHistory(false, true)
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'cashier_shifts', filter: outletFilter },
          () => {
            fetchHistory(false, true)
          }
        )
        .subscribe()
    }

    setupRealtime()

    const handleSync = () => {
      if (document.visibilityState === 'visible') {
        fetchHistory(false, true)
      }
    }

    window.addEventListener('focus', handleSync)
    document.addEventListener('visibilitychange', handleSync)

    return () => {
      isMounted = false
      window.removeEventListener('focus', handleSync)
      document.removeEventListener('visibilitychange', handleSync)
      if (channel) {
        supabase.removeChannel(channel)
      }
    }
  }, [fetchHistory, getUserScope])

  const getLocalDateKey = (isoDate: string) => {
    const d = new Date(isoDate)
    if (Number.isNaN(d.getTime())) return ''
    const year = d.getFullYear()
    const month = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }

  const matchesDateFilter = (isoDate: string) => {
    if (!dateFilter) return true
    return getLocalDateKey(isoDate) === dateFilter
  }

  const getBonRemaining = (s: SaleRecord) => {
    if (s.remaining_debt !== null && s.remaining_debt !== undefined) {
      return Math.max(0, Number(s.remaining_debt))
    }
    return s.payment_status === 'unpaid' ? Math.max(0, Number(s.total_amount || 0)) : 0
  }

  const getBonPaidAmount = (s: SaleRecord) => {
    const sisa = getBonRemaining(s)
    const total = Math.max(0, Number(s.total_amount || 0))
    if (s.paid_amount !== null && s.paid_amount !== undefined) {
      const explicitPaid = Math.max(0, Number(s.paid_amount))
      if (explicitPaid > 0) return Math.min(total, explicitPaid)
    }
    if (s.payment_status === 'paid' && sisa === 0) {
      return total
    }
    return Math.max(0, total - sisa)
  }

  const getBonStatusKey = (s: SaleRecord): BonStatusKey => {
    const sisa = getBonRemaining(s)
    const sudahBayar = getBonPaidAmount(s)
    if (s.payment_status === 'paid' && sisa === 0) return 'paid'
    if (sudahBayar > 0 && sisa > 0) return 'installment'
    return 'unpaid'
  }

  const isBonRelated = (s: SaleRecord) => {
    const sisa = getBonRemaining(s)
    const sudahBayar = getBonPaidAmount(s)
    return (
      s.payment_status === 'unpaid' ||
      s.payment_method === 'piutang' ||
      sisa > 0 ||
      (s.payment_status === 'paid' && sudahBayar > 0 && String(s.invoice_no || '').startsWith('INV-'))
    )
  }

  const bonRecords = sales.filter(isBonRelated)

  const filteredSales = sales.filter((s) => {
    const isTrulyPaid = s.payment_status === 'paid' && getBonRemaining(s) === 0
    const matchStatus =
      statusFilter === 'all' ||
      (statusFilter === 'paid' && isTrulyPaid) ||
      (statusFilter === 'unpaid' && !isTrulyPaid)

    const matchDate = matchesDateFilter(s.created_at)
    const q = searchQuery.toLowerCase().trim()
    const matchQuery =
      !q ||
      (s.invoice_no || '').toLowerCase().includes(q) ||
      (s.customer_name || '').toLowerCase().includes(q) ||
      (s.payment_method || '').toLowerCase().includes(q)
    return matchStatus && matchDate && matchQuery
  })

  const filteredBon = bonRecords.filter((s) => {
    const matchDate = matchesDateFilter(s.created_at)
    const q = searchQuery.toLowerCase().trim()
    const matchQuery =
      !q ||
      (s.invoice_no || '').toLowerCase().includes(q) ||
      (s.customer_name || '').toLowerCase().includes(q) ||
      (s.customer_phone || '').toLowerCase().includes(q) ||
      (s.payment_method || '').toLowerCase().includes(q)

    return matchDate && matchQuery
  })

  const totalUnpaidBon = filteredBon.reduce((sum, s) => sum + getBonRemaining(s), 0)

  const filteredExpenses = expenses.filter((exp) => {
    const matchDate = matchesDateFilter(exp.created_at)
    const q = searchQuery.toLowerCase().trim()
    return (
      matchDate &&
      (!q ||
        (exp.category || '').toLowerCase().includes(q) ||
        (exp.description || '').toLowerCase().includes(q) ||
        (exp.users?.name || '').toLowerCase().includes(q))
    )
  })

  const filteredShifts = shifts.filter((sh) => {
    const matchDate =
      matchesDateFilter(sh.start_time) || (sh.end_time ? matchesDateFilter(sh.end_time) : false)
    const q = searchQuery.toLowerCase().trim()
    return (
      matchDate &&
      (!q ||
        (sh.users?.name || '').toLowerCase().includes(q) ||
        (sh.status || '').toLowerCase().includes(q))
    )
  })

  const totalFilteredExpenses = filteredExpenses.reduce(
    (sum, item) => sum + Number(item.amount || 0),
    0
  )

  const renderReceiptDetail = (sale: SaleRecord) => {
    const discount = Number(sale.discount_amount || 0)
    const subtotal =
      sale.subtotal_amount !== null && sale.subtotal_amount !== undefined
        ? Number(sale.subtotal_amount)
        : Number(sale.total_amount) + discount
    const paidAmt = getBonPaidAmount(sale)
    const changeAmt = Number(sale.change_amount || 0)
    const sisaHutang = getBonRemaining(sale)
    const isTrulyPaid = sale.payment_status === 'paid' && sisaHutang === 0

    return (
      <div className="space-y-4 text-xs">
        <div className="bg-slate-50 border border-slate-200/80 p-3.5 rounded-2xl space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="font-mono font-bold text-slate-900">
              {sale.invoice_no || sale.id.slice(0, 8)}
            </p>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                isTrulyPaid
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border border-amber-200'
              }`}
            >
              {isTrulyPaid ? 'LUNAS' : paidAmt > 0 ? 'BON (CICILAN)' : 'BON'}
            </span>
          </div>
          <p className="text-slate-500">
            Kasir:{' '}
            <span className="font-semibold text-slate-800">{sale.users?.name || 'Kasir Store'}</span>
          </p>
          {sale.customer_name && (
            <p className="text-slate-500">
              Pelanggan: <span className="font-bold text-slate-800">{sale.customer_name}</span>
              {sale.customer_phone ? ` (${sale.customer_phone})` : ''}
            </p>
          )}
          <p className="text-slate-500">
            Metode:{' '}
            <span className="font-semibold uppercase text-slate-700">{sale.payment_method}</span>
          </p>
          <p className="text-slate-500">
            Waktu: {new Date(sale.created_at).toLocaleString('id-ID')}
          </p>
        </div>

        <div className="space-y-2.5 border-t border-b border-slate-100 py-3 max-h-60 overflow-y-auto pr-1">
          {sale.transaction_items?.map((item) => (
            <div key={item.id} className="flex justify-between items-start gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-slate-800 break-words">
                  {item.products?.name || 'Produk'}
                </p>
                <p className="text-[10px] text-slate-400">
                  {item.qty} x Rp {Number(item.price).toLocaleString('id-ID')}
                </p>
              </div>
              <span className="font-bold text-slate-900 shrink-0">
                Rp {Number(item.subtotal).toLocaleString('id-ID')}
              </span>
            </div>
          ))}
        </div>

        <div className="space-y-1.5 pt-1">
          {discount > 0 && (
            <>
              <div className="flex justify-between items-center text-xs text-slate-500">
                <span>Subtotal:</span>
                <span>Rp {subtotal.toLocaleString('id-ID')}</span>
              </div>
              <div className="flex justify-between items-center text-xs font-semibold text-emerald-600">
                <span>Diskon Manual:</span>
                <span>- Rp {discount.toLocaleString('id-ID')}</span>
              </div>
            </>
          )}
          <div className="flex justify-between items-center text-sm font-bold text-slate-900">
            <span>Total Tagihan:</span>
            <span className="text-blue-600">
              Rp {Number(sale.total_amount).toLocaleString('id-ID')}
            </span>
          </div>

          {paidAmt > 0 && (
            <div className="flex justify-between items-center text-xs text-emerald-700 font-semibold">
              <span>Sudah Dibayar:</span>
              <span>Rp {paidAmt.toLocaleString('id-ID')}</span>
            </div>
          )}

          {changeAmt > 0 && (
            <div className="flex justify-between items-center text-xs font-semibold text-indigo-600">
              <span>
                Kembalian ({sale.change_method === 'transfer' ? 'Transfer' : 'Tunai'}):
              </span>
              <span>Rp {changeAmt.toLocaleString('id-ID')}</span>
            </div>
          )}

          {sisaHutang > 0 && (
            <div className="flex justify-between items-center text-xs font-bold text-amber-700 bg-amber-50 px-2.5 py-1.5 rounded-xl border border-amber-200">
              <span>Sisa Hutang Nota Ini:</span>
              <span>Rp {sisaHutang.toLocaleString('id-ID')}</span>
            </div>
          )}
        </div>

        <div className="pt-1">
          <button
            type="button"
            onClick={() => window.print()}
            className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl text-xs font-semibold transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak Ulang Struk</span>
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="p-3 min-[375px]:p-4 sm:p-6 lg:p-8 pb-24 md:pb-8 max-w-7xl mx-auto space-y-5">
      {/* HEADER & KONTROL SERAGAM */}
      <div className="bg-white p-4 min-[375px]:p-5 sm:p-6 rounded-3xl border border-slate-200/80 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div className="min-w-0">
            <h1 className="text-lg min-[375px]:text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <Receipt className="w-5 h-5 sm:w-6 sm:h-6 text-blue-600 shrink-0" />
              <span>Riwayat Transaksi, Bon, Kas &amp; Shift</span>
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <span>Cabang:</span>
                <span className="inline-flex items-center gap-1 font-semibold text-blue-600">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span>{outletName || '...'}</span>
                </span>
              </span>
              <span className="text-slate-300">•</span>
              <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                <Radio className="w-3 h-3 text-emerald-500 animate-pulse shrink-0" />
                <span>Realtime Aktif</span>
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={() => fetchHistory(true)}
            disabled={refreshing || loading}
            className="w-full sm:w-auto px-3.5 py-2 bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-slate-700 rounded-2xl text-xs font-semibold transition inline-flex items-center justify-center gap-1.5 disabled:opacity-50 shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Memuat...' : 'Refresh'}</span>
          </button>
        </div>

        {/* BARIS TABS + FILTER SERAGAM (TINGGI & UKURAN KONSISTEN DI SEMUA TAB) */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="grid grid-cols-2 sm:grid-cols-4 bg-slate-100 p-1 rounded-2xl text-xs font-bold gap-1 w-full xl:w-auto shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('sales')}
              className={`h-9 px-3 rounded-xl transition inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                activeTab === 'sales'
                  ? 'bg-white text-blue-600 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Receipt className="w-3.5 h-3.5 shrink-0" />
              <span>Penjualan ({sales.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('bon')}
              className={`h-9 px-3 rounded-xl transition inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                activeTab === 'bon'
                  ? 'bg-white text-orange-600 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <HandCoins className="w-3.5 h-3.5 shrink-0" />
              <span>History Bon ({bonRecords.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('expenses')}
              className={`h-9 px-3 rounded-xl transition inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                activeTab === 'expenses'
                  ? 'bg-white text-amber-700 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Fuel className="w-3.5 h-3.5 shrink-0" />
              <span>Kas Keluar ({expenses.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('shifts')}
              className={`h-9 px-3 rounded-xl transition inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                activeTab === 'shifts'
                  ? 'bg-white text-indigo-600 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Vault className="w-3.5 h-3.5 shrink-0" />
              <span>Shift ({shifts.length})</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full xl:w-auto">
            <div className="relative flex-1 sm:w-56">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={
                  activeTab === 'sales'
                    ? 'Cari invoice atau pelanggan...'
                    : activeTab === 'bon'
                    ? 'Cari nama pengutang / invoice...'
                    : activeTab === 'expenses'
                    ? 'Cari kategori atau keterangan...'
                    : 'Cari kasir atau status shift...'
                }
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-9 pl-9 pr-8 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="Hapus pencarian"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 h-9">
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                aria-label="Cari berdasarkan tanggal"
                className="w-full sm:w-auto h-9 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:bg-white focus:border-blue-500 transition"
              />
              {dateFilter && (
                <button
                  type="button"
                  onClick={() => setDateFilter('')}
                  className="h-9 px-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-xs font-semibold transition cursor-pointer shrink-0"
                  title="Tampilkan semua tanggal"
                >
                  Reset
                </button>
              )}
            </div>

            {/* Slot filter status berdimensi tetap agar lebar & tinggi header antar-tab stabil */}
            <div className="grid grid-cols-3 sm:inline-flex bg-slate-100 p-1 rounded-xl text-xs font-semibold gap-1 h-9 shrink-0">
              {activeTab === 'sales' ? (
                (['all', 'paid', 'unpaid'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 h-full rounded-lg transition text-center cursor-pointer inline-flex items-center justify-center ${
                      statusFilter === st
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {st === 'all' ? 'Semua' : st === 'paid' ? 'Lunas' : 'Bon'}
                  </button>
                ))
              ) : (
                <div className="col-span-3 px-3 h-full inline-flex items-center justify-center text-[11px] font-semibold text-slate-500">
                  {activeTab === 'bon'
                    ? 'Semua Catatan Bon'
                    : activeTab === 'expenses'
                    ? 'Kas Operasional'
                    : 'Log Laci Kasir'}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* TAB 1: RIWAYAT PENJUALAN */}
      {activeTab === 'sales' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200/80 rounded-3xl shadow-sm overflow-hidden">
            <div className="p-4 sm:px-6 border-b border-slate-100 flex items-center justify-between gap-2 min-h-[52px]">
              <span className="font-bold text-xs sm:text-sm text-slate-800">Daftar Invoice</span>
              <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-3 py-1 rounded-full">
                {filteredSales.length} transaksi
              </span>
            </div>

            {loading ? (
              <div className="p-5 space-y-3 animate-pulse">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-16 bg-slate-100 rounded-2xl" />
                ))}
              </div>
            ) : filteredSales.length === 0 ? (
              <div className="py-14 px-4 text-center space-y-1.5">
                <FileText className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-xs sm:text-sm font-semibold text-slate-600">
                  Tidak ada transaksi yang sesuai
                </p>
                <p className="text-[11px] text-slate-400">
                  Coba ubah filter tanggal, status, atau kata kunci pencarian invoice.
                </p>
              </div>
            ) : (
              <>
                <div className="md:hidden divide-y divide-slate-100">
                  {filteredSales.map((sale) => {
                    const isSelected = selectedSale?.id === sale.id
                    const discount = Number(sale.discount_amount || 0)
                    const changeAmt = Number(sale.change_amount || 0)
                    const sisaBon = getBonRemaining(sale)
                    const isTrulyPaid = sale.payment_status === 'paid' && sisaBon === 0
                    return (
                      <div
                        key={sale.id}
                        onClick={() => setSelectedSale(sale)}
                        className={`p-3.5 min-[375px]:p-4 space-y-2.5 cursor-pointer transition ${
                          isSelected ? 'bg-blue-50/50' : 'active:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-mono text-xs font-bold text-slate-900">
                              {sale.invoice_no || sale.id.slice(0, 8)}
                            </span>
                            <p className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1 truncate">
                              <User className="w-3 h-3 shrink-0" />
                              <span className="truncate">
                                {sale.customer_name || 'Pelanggan Umum'}
                              </span>
                            </p>
                          </div>

                          {isTrulyPaid ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1 shrink-0">
                              <CheckCircle2 className="w-3 h-3" /> Lunas
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-50 text-amber-700 border border-amber-200 inline-flex items-center gap-1 shrink-0">
                              <Clock className="w-3 h-3" /> Bon
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <div className="flex items-center gap-2 text-[11px] text-slate-400 flex-wrap">
                            <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded-lg font-semibold uppercase text-[10px]">
                              {sale.payment_method}
                            </span>
                            {changeAmt > 0 && sale.change_method === 'transfer' && (
                              <span className="px-1.5 py-0.5 bg-indigo-50 text-indigo-700 rounded-lg text-[10px] font-semibold">
                                Kembali TF
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="w-3 h-3" />
                              <span>
                                {new Date(sale.created_at).toLocaleDateString('id-ID', {
                                  day: '2-digit',
                                  month: 'short',
                                })}
                              </span>
                            </span>
                          </div>

                          <div className="text-right">
                            {discount > 0 && (
                              <span className="block text-[10px] font-semibold text-emerald-600">
                                Diskon -Rp {discount.toLocaleString('id-ID')}
                              </span>
                            )}
                            <span className="text-xs sm:text-sm font-extrabold text-blue-600">
                              Rp {Number(sale.total_amount).toLocaleString('id-ID')}
                            </span>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold text-slate-500 uppercase">
                        <th className="py-3.5 px-5">No. Invoice</th>
                        <th className="py-3.5 px-5">Waktu</th>
                        <th className="py-3.5 px-5">Metode</th>
                        <th className="py-3.5 px-5 text-center">Status</th>
                        <th className="py-3.5 px-5 text-right">Total</th>
                        <th className="py-3.5 px-5 text-center">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700 text-xs">
                      {filteredSales.map((sale) => {
                        const isSelected = selectedSale?.id === sale.id
                        const discount = Number(sale.discount_amount || 0)
                        const changeAmt = Number(sale.change_amount || 0)
                        const sisaBon = getBonRemaining(sale)
                        const isTrulyPaid = sale.payment_status === 'paid' && sisaBon === 0
                        return (
                          <tr
                            key={sale.id}
                            className={`transition ${
                              isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50/80'
                            }`}
                          >
                            <td className="py-3.5 px-5 font-mono font-bold text-slate-900 whitespace-nowrap">
                              <div>{sale.invoice_no || sale.id.slice(0, 8)}</div>
                              {sale.customer_name && (
                                <span className="block text-[10px] text-slate-400 font-sans font-normal">
                                  {sale.customer_name}
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-5 text-slate-500 whitespace-nowrap">
                              {new Date(sale.created_at).toLocaleString('id-ID', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })}
                            </td>
                            <td className="py-3.5 px-5 uppercase whitespace-nowrap space-y-1">
                              <span className="px-2.5 py-1 bg-slate-100 text-slate-700 rounded-lg font-semibold text-[11px] inline-block">
                                {sale.payment_method}
                              </span>
                              {changeAmt > 0 && (
                                <span
                                  className={`block text-[10px] font-semibold normal-case ${
                                    sale.change_method === 'transfer'
                                      ? 'text-indigo-600'
                                      : 'text-slate-500'
                                  }`}
                                >
                                  Kembali {sale.change_method === 'transfer' ? 'Transfer' : 'Tunai'}
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-5 text-center whitespace-nowrap">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                  isTrulyPaid
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                                }`}
                              >
                                {isTrulyPaid ? 'LUNAS' : 'BON'}
                              </span>
                            </td>
                            <td className="py-3.5 px-5 text-right font-extrabold text-slate-900 whitespace-nowrap">
                              <div>Rp {Number(sale.total_amount).toLocaleString('id-ID')}</div>
                              {discount > 0 && (
                                <span className="block text-[10px] font-semibold text-emerald-600">
                                  Disc -Rp {discount.toLocaleString('id-ID')}
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-5 text-center whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setSelectedSale(sale)}
                                className={`px-3 py-1.5 rounded-2xl text-xs font-semibold transition cursor-pointer ${
                                  isSelected
                                    ? 'bg-blue-600 text-white shadow-2xs'
                                    : 'bg-blue-50 text-blue-600 hover:bg-blue-100'
                                }`}
                              >
                                Detail Struk
                              </button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          <div className="hidden lg:flex bg-white border border-slate-200/80 rounded-3xl p-6 shadow-sm flex-col justify-between h-fit sticky top-6 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-3">
              Rincian Struk Transaksi
            </h2>

            {selectedSale ? (
              renderReceiptDetail(selectedSale)
            ) : (
              <div className="py-12 text-center text-slate-400 text-xs space-y-1.5">
                <Receipt className="w-7 h-7 text-slate-300 mx-auto" />
                <p>
                  Pilih tombol <span className="font-semibold text-slate-600">"Detail Struk"</span>{' '}
                  pada salah satu transaksi untuk melihat rincian barang.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: HISTORY BON (HANYA DAFTAR SEMUA BON DENGAN CATATAN DETAIL) */}
      {activeTab === 'bon' && (
        <div className="bg-white border border-slate-200/80 rounded-3xl shadow-sm overflow-hidden">
          <div className="p-4 sm:px-6 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 min-h-[52px]">
            <div className="flex items-center gap-2">
              <HandCoins className="w-4 h-4 text-orange-600 shrink-0" />
              <span className="font-bold text-xs sm:text-sm text-slate-800">
                History Bon &amp; Pembayaran
              </span>
            </div>
            <div className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1 rounded-full">
              Sisa Bon Tercatat: Rp {totalUnpaidBon.toLocaleString('id-ID')}
            </div>
          </div>

          {loading ? (
            <div className="p-5 space-y-3 animate-pulse">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-16 bg-slate-100 rounded-2xl" />
              ))}
            </div>
          ) : filteredBon.length === 0 ? (
            <div className="py-14 px-4 text-center space-y-1.5">
              <HandCoins className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-xs sm:text-sm font-semibold text-slate-600">
                Belum ada history bon atau pembayaran bon
              </p>
              <p className="text-[11px] text-slate-400">
                Catatan bon, cicilan, dan pelunasan bon akan tampil di sini secara realtime.
              </p>
            </div>
          ) : (
            <>
              <div className="md:hidden divide-y divide-slate-100">
                {filteredBon.map((b) => {
                  const sisa = getBonRemaining(b)
                  const sudahBayar = getBonPaidAmount(b)
                  const totalBon = Number(b.total_amount || 0)
                  const statusKey = getBonStatusKey(b)

                  return (
                    <div key={b.id} className="p-3.5 min-[375px]:p-4 space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-mono font-bold text-slate-900">
                            {b.invoice_no || b.id.slice(0, 8)}
                          </span>
                          <p className="font-bold text-slate-800 mt-0.5">
                            {b.customer_name || 'Pelanggan Umum'}
                            {b.customer_phone ? ` • ${b.customer_phone}` : ''}
                          </p>
                        </div>

                        {statusKey === 'paid' ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1 shrink-0">
                            <CheckCircle2 className="w-3 h-3" /> Lunas
                          </span>
                        ) : statusKey === 'installment' ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-sky-50 text-sky-700 border border-sky-200 inline-flex items-center gap-1 shrink-0">
                            <Clock className="w-3 h-3" /> Cicilan
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-50 text-amber-700 border border-amber-200 inline-flex items-center gap-1 shrink-0">
                            <Clock className="w-3 h-3" /> Belum Bayar
                          </span>
                        )}
                      </div>

                      <div className="bg-slate-50 border border-slate-200/70 rounded-xl p-2.5 space-y-1 text-[11px] text-slate-600">
                        <div className="flex justify-between">
                          <span>Tanggal Bon:</span>
                          <span className="font-medium text-slate-800">
                            {new Date(b.created_at).toLocaleString('id-ID', {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            })}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>Catatan Pembayaran:</span>
                          <span className="font-semibold text-slate-800">
                            {statusKey === 'paid'
                              ? `Lunas penuh via ${String(b.payment_method || '').toUpperCase()}`
                              : statusKey === 'installment'
                              ? `Sudah dicicil Rp ${sudahBayar.toLocaleString('id-ID')}, sisa Rp ${sisa.toLocaleString('id-ID')}`
                              : `Belum ada pembayaran (sisa Rp ${sisa.toLocaleString('id-ID')})`}
                          </span>
                        </div>
                      </div>

                      <div className="pt-1 flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-slate-500">
                          Total: <strong>Rp {totalBon.toLocaleString('id-ID')}</strong> • Bayar:{' '}
                          <strong className="text-emerald-600">
                            Rp {sudahBayar.toLocaleString('id-ID')}
                          </strong>
                        </span>
                        <span className="font-extrabold text-amber-700">
                          Sisa: Rp {sisa.toLocaleString('id-ID')}
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold text-slate-500 uppercase">
                      <th className="py-3.5 px-5">Waktu Bon</th>
                      <th className="py-3.5 px-5">No. Invoice</th>
                      <th className="py-3.5 px-5">Pelanggan</th>
                      <th className="py-3.5 px-5">Catatan Detail</th>
                      <th className="py-3.5 px-5 text-right">Total Bon</th>
                      <th className="py-3.5 px-5 text-right">Sudah Dibayar</th>
                      <th className="py-3.5 px-5 text-right">Sisa Hutang</th>
                      <th className="py-3.5 px-5 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700 text-xs">
                    {filteredBon.map((b) => {
                      const sisa = getBonRemaining(b)
                      const sudahBayar = getBonPaidAmount(b)
                      const totalBon = Number(b.total_amount || 0)
                      const statusKey = getBonStatusKey(b)

                      return (
                        <tr key={b.id} className="hover:bg-slate-50/80 transition">
                          <td className="py-3.5 px-5 text-slate-500 whitespace-nowrap">
                            {new Date(b.created_at).toLocaleString('id-ID', {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            })}
                          </td>
                          <td className="py-3.5 px-5 font-mono font-bold text-slate-900 whitespace-nowrap">
                            {b.invoice_no || b.id.slice(0, 8)}
                          </td>
                          <td className="py-3.5 px-5 whitespace-nowrap">
                            <span className="font-bold text-slate-800 block">
                              {b.customer_name || 'Pelanggan Umum'}
                            </span>
                            {b.customer_phone && (
                              <span className="text-[10px] text-slate-400">{b.customer_phone}</span>
                            )}
                          </td>
                          <td className="py-3.5 px-5 text-[11px] text-slate-600 max-w-xs">
                            {statusKey === 'paid' ? (
                              <span>
                                Lunas 100% (Rp {totalBon.toLocaleString('id-ID')}) via{' '}
                                <strong className="uppercase">{b.payment_method}</strong>
                              </span>
                            ) : statusKey === 'installment' ? (
                              <span>
                                Cicilan masuk Rp {sudahBayar.toLocaleString('id-ID')} dari Rp{' '}
                                {totalBon.toLocaleString('id-ID')}
                              </span>
                            ) : (
                              <span>
                                Bon penuh Rp {totalBon.toLocaleString('id-ID')} • Belum dibayar
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-5 text-right font-semibold text-slate-700 whitespace-nowrap">
                            Rp {totalBon.toLocaleString('id-ID')}
                          </td>
                          <td className="py-3.5 px-5 text-right font-semibold text-emerald-600 whitespace-nowrap">
                            Rp {sudahBayar.toLocaleString('id-ID')}
                          </td>
                          <td className="py-3.5 px-5 text-right font-extrabold text-amber-700 whitespace-nowrap">
                            Rp {sisa.toLocaleString('id-ID')}
                          </td>
                          <td className="py-3.5 px-5 text-center whitespace-nowrap">
                            {statusKey === 'paid' ? (
                              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">
                                LUNAS
                              </span>
                            ) : statusKey === 'installment' ? (
                              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-sky-50 text-sky-700 border border-sky-200">
                                CICILAN
                              </span>
                            ) : (
                              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-50 text-amber-700 border border-amber-200">
                                BELUM BAYAR
                              </span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: RIWAYAT KAS OPERASIONAL */}
      {activeTab === 'expenses' && (
        <div className="bg-white border border-slate-200/80 rounded-3xl shadow-sm overflow-hidden">
          <div className="p-4 sm:px-6 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 min-h-[52px]">
            <div className="flex items-center gap-2">
              <Fuel className="w-4 h-4 text-amber-600 shrink-0" />
              <span className="font-bold text-xs sm:text-sm text-slate-800">
                Catatan Kas Keluar / Operasional Cabang
              </span>
            </div>
            <div className="text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1 rounded-full">
              Total Kas Keluar: Rp {totalFilteredExpenses.toLocaleString('id-ID')}
            </div>
          </div>

          {loading ? (
            <div className="p-5 space-y-3 animate-pulse">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-14 bg-slate-100 rounded-2xl" />
              ))}
            </div>
          ) : filteredExpenses.length === 0 ? (
            <div className="py-14 px-4 text-center space-y-1.5">
              <Fuel className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-xs sm:text-sm font-semibold text-slate-600">
                Belum ada catatan kas operasional
              </p>
              <p className="text-[11px] text-slate-400">
                Pengeluaran bensin, parkir, plastik, atau konsumsi yang dicatat dari Terminal Kasir
                akan muncul di sini.
              </p>
            </div>
          ) : (
            <>
              <div className="md:hidden divide-y divide-slate-100">
                {filteredExpenses.map((exp) => (
                  <div key={exp.id} className="p-3.5 min-[375px]:p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <span className="px-2 py-0.5 bg-amber-50 text-amber-700 border border-amber-200 rounded-lg text-[10px] font-bold">
                        {exp.category}
                      </span>
                      <span className="text-xs font-extrabold text-rose-600">
                        - Rp {Number(exp.amount).toLocaleString('id-ID')}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-slate-800 break-words">
                      {exp.description}
                    </p>
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>Kasir: {exp.users?.name || 'Kasir'}</span>
                      <span>
                        {new Date(exp.created_at).toLocaleString('id-ID', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold text-slate-500 uppercase">
                      <th className="py-3.5 px-5">Waktu</th>
                      <th className="py-3.5 px-5">Kategori</th>
                      <th className="py-3.5 px-5">Keterangan Keperluan</th>
                      <th className="py-3.5 px-5">Dicatat Oleh</th>
                      <th className="py-3.5 px-5 text-right">Nominal Keluar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700 text-xs">
                    {filteredExpenses.map((exp) => (
                      <tr key={exp.id} className="hover:bg-slate-50/80 transition">
                        <td className="py-3.5 px-5 text-slate-500 whitespace-nowrap">
                          {new Date(exp.created_at).toLocaleString('id-ID', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                        </td>
                        <td className="py-3.5 px-5 whitespace-nowrap">
                          <span className="px-2.5 py-1 bg-amber-50 text-amber-700 border border-amber-200 rounded-lg font-semibold text-[11px]">
                            {exp.category}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 font-semibold text-slate-800">
                          {exp.description}
                        </td>
                        <td className="py-3.5 px-5 text-slate-500 whitespace-nowrap">
                          {exp.users?.name || 'Kasir Store'}
                        </td>
                        <td className="py-3.5 px-5 text-right font-extrabold text-rose-600 whitespace-nowrap">
                          - Rp {Number(exp.amount).toLocaleString('id-ID')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 4: RIWAYAT SHIFT KASIR */}
      {activeTab === 'shifts' && (
        <div className="bg-white border border-slate-200/80 rounded-3xl shadow-sm overflow-hidden">
          <div className="p-4 sm:px-6 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 min-h-[52px]">
            <div className="flex items-center gap-2">
              <Vault className="w-4 h-4 text-indigo-600 shrink-0" />
              <span className="font-bold text-xs sm:text-sm text-slate-800">
                Log Buka &amp; Tutup Kasir (Rekonsiliasi Laci)
              </span>
            </div>
            <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-3 py-1 rounded-full">
              {filteredShifts.length} riwayat shift
            </span>
          </div>

          {loading ? (
            <div className="p-5 space-y-3 animate-pulse">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-16 bg-slate-100 rounded-2xl" />
              ))}
            </div>
          ) : filteredShifts.length === 0 ? (
            <div className="py-14 px-4 text-center space-y-1.5">
              <Vault className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-xs sm:text-sm font-semibold text-slate-600">
                Belum ada riwayat shift kasir
              </p>
              <p className="text-[11px] text-slate-400">
                Catatan buka dan tutup kasir dari menu Laci Kasir akan otomatis tersimpan di sini.
              </p>
            </div>
          ) : (
            <>
              <div className="md:hidden divide-y divide-slate-100">
                {filteredShifts.map((sh) => {
                  const diff = Number(sh.final_cash || 0) - Number(sh.expected_cash || 0)
                  return (
                    <div key={sh.id} className="p-3.5 min-[375px]:p-4 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">
                          {sh.users?.name || 'Kasir Store'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            sh.status === 'open'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border border-slate-200'
                          }`}
                        >
                          {sh.status === 'open' ? 'Sedang Buka' : 'Selesai'}
                        </span>
                      </div>

                      <div className="text-[11px] text-slate-500 space-y-0.5">
                        <p>
                          Buka:{' '}
                          <span className="font-medium text-slate-700">
                            {new Date(sh.start_time).toLocaleString('id-ID', {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            })}
                          </span>
                        </p>
                        <p>
                          Tutup:{' '}
                          <span className="font-medium text-slate-700">
                            {sh.end_time
                              ? new Date(sh.end_time).toLocaleString('id-ID', {
                                  dateStyle: 'short',
                                  timeStyle: 'short',
                                })
                              : 'Masih aktif'}
                          </span>
                        </p>
                      </div>

                      <div className="grid grid-cols-3 gap-2 bg-slate-50 p-2.5 rounded-2xl border border-slate-200/70 text-[11px]">
                        <div>
                          <span className="block text-[10px] text-slate-400">Modal Awal</span>
                          <span className="font-bold text-slate-800">
                            Rp {Number(sh.initial_cash || 0).toLocaleString('id-ID')}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-slate-400">Kas Fisik</span>
                          <span className="font-bold text-slate-800">
                            {sh.status === 'closed'
                              ? `Rp ${Number(sh.final_cash || 0).toLocaleString('id-ID')}`
                              : '-'}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="block text-[10px] text-slate-400">Selisih</span>
                          {sh.status === 'closed' ? (
                            <span
                              className={`font-extrabold ${
                                diff === 0
                                  ? 'text-emerald-600'
                                  : diff > 0
                                  ? 'text-blue-600'
                                  : 'text-rose-600'
                              }`}
                            >
                              {diff === 0
                                ? 'Klop'
                                : `${diff > 0 ? '+' : ''}Rp ${diff.toLocaleString('id-ID')}`}
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold text-slate-500 uppercase">
                      <th className="py-3.5 px-5">Kasir</th>
                      <th className="py-3.5 px-5">Waktu Buka &amp; Tutup</th>
                      <th className="py-3.5 px-5 text-right">Modal Awal</th>
                      <th className="py-3.5 px-5 text-right">Ekspektasi Sistem</th>
                      <th className="py-3.5 px-5 text-right">Kas Fisik Setor</th>
                      <th className="py-3.5 px-5 text-right">Selisih</th>
                      <th className="py-3.5 px-5 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700 text-xs">
                    {filteredShifts.map((sh) => {
                      const diff = Number(sh.final_cash || 0) - Number(sh.expected_cash || 0)
                      return (
                        <tr key={sh.id} className="hover:bg-slate-50/80 transition">
                          <td className="py-3.5 px-5">
                            <div className="font-bold text-slate-900">
                              {sh.users?.name || 'Kasir Store'}
                            </div>
                          </td>
                          <td className="py-3.5 px-5 text-slate-500 whitespace-nowrap space-y-0.5">
                            <div>
                              <span className="text-[10px] font-bold text-emerald-600 mr-1">
                                BUKA:
                              </span>
                              {new Date(sh.start_time).toLocaleString('id-ID', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })}
                            </div>
                            <div>
                              <span className="text-[10px] font-bold text-rose-500 mr-1">
                                TUTUP:
                              </span>
                              {sh.end_time
                                ? new Date(sh.end_time).toLocaleString('id-ID', {
                                    dateStyle: 'short',
                                    timeStyle: 'short',
                                  })
                                : 'Masih aktif'}
                            </div>
                          </td>
                          <td className="py-3.5 px-5 text-right font-semibold text-slate-700 whitespace-nowrap">
                            Rp {Number(sh.initial_cash || 0).toLocaleString('id-ID')}
                          </td>
                          <td className="py-3.5 px-5 text-right font-semibold text-slate-700 whitespace-nowrap">
                            {sh.status === 'closed'
                              ? `Rp ${Number(sh.expected_cash || 0).toLocaleString('id-ID')}`
                              : '-'}
                          </td>
                          <td className="py-3.5 px-5 text-right font-extrabold text-slate-900 whitespace-nowrap">
                            {sh.status === 'closed'
                              ? `Rp ${Number(sh.final_cash || 0).toLocaleString('id-ID')}`
                              : '-'}
                          </td>
                          <td className="py-3.5 px-5 text-right font-extrabold whitespace-nowrap">
                            {sh.status === 'closed' ? (
                              <span
                                className={
                                  diff === 0
                                    ? 'text-emerald-600'
                                    : diff > 0
                                    ? 'text-blue-600'
                                    : 'text-rose-600'
                                }
                              >
                                {diff === 0
                                  ? 'Rp 0 (Klop)'
                                  : `${diff > 0 ? '+' : ''}Rp ${diff.toLocaleString('id-ID')}`}
                              </span>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                          <td className="py-3.5 px-5 text-center whitespace-nowrap">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                sh.status === 'open'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-slate-100 text-slate-600 border border-slate-200'
                              }`}
                            >
                              {sh.status === 'open' ? 'AKTIF' : 'TUTUP'}
                            </span>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* MODAL DETAIL STRUK MOBILE / TABLET */}
      {selectedSale && (
        <div className="lg:hidden fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 z-40">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl p-4 min-[375px]:p-5 max-w-md w-full space-y-4 shadow-2xl border border-slate-200 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-5 max-h-[88dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-sm font-bold text-slate-900">Rincian Struk Transaksi</h2>
              <button
                type="button"
                onClick={() => setSelectedSale(null)}
                className="p-1.5 rounded-xl bg-slate-100 text-slate-500 hover:text-slate-900 cursor-pointer"
                aria-label="Tutup rincian"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderReceiptDetail(selectedSale)}
          </div>
        </div>
      )}
    </div>
  )
}
'use client'

import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import {
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  XCircle,
  Clock,
  Truck,
  RefreshCw,
  Search,
  Package,
  Calendar,
} from 'lucide-react'

interface TransferLog {
  id: string
  created_at: string
  status: 'pending' | 'approved' | 'completed' | 'rejected' | string
  qty: number
  from_outlet_id: string
  to_outlet_id: string
  product_id: string
  from_outlet: { name: string } | null
  to_outlet: { name: string } | null
  products: { name: string; sku: string; unit?: string } | null
}

export default function AdminTransferHistoryPage() {
  const [logs, setLogs] = useState<TransferLog[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'pending' | 'approved' | 'completed' | 'rejected'
  >('ALL')

  const getCompanyId = useCallback(async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession()
    if (!session) return null

    const { data: byId } = await supabase
      .from('users')
      .select('company_id')
      .eq('id', session.user.id)
      .maybeSingle()
    if (byId?.company_id) return byId.company_id

    if (session.user.email) {
      const { data: byEmail } = await supabase
        .from('users')
        .select('company_id')
        .eq('email', session.user.email)
        .maybeSingle()
      if (byEmail?.company_id) return byEmail.company_id
    }
    return null
  }, [])

  const fetchTransferLogs = useCallback(
    async (isManual = false) => {
      try {
        if (isManual) setRefreshing(true)
        else setLoading(true)

        const companyId = await getCompanyId()
        if (!companyId) {
          setLogs([])
          return
        }

        const { data, error } = await supabase
          .from('stock_transfers')
          .select(`
            id,
            created_at,
            status,
            qty,
            from_outlet_id,
            to_outlet_id,
            product_id,
            from_outlet:outlets!from_outlet_id(name),
            to_outlet:outlets!to_outlet_id(name),
            products(name, sku, unit)
          `)
          .eq('company_id', companyId)
          .order('created_at', { ascending: false })

        if (error) throw error
        if (data) setLogs(data as unknown as TransferLog[])
      } catch (err) {
        console.error('Gagal memuat riwayat mutasi cabang:', err)
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [getCompanyId]
  )

  useEffect(() => {
    fetchTransferLogs()
  }, [fetchTransferLogs])

  const filteredLogs = logs.filter((item) => {
    const matchStatus = statusFilter === 'ALL' || item.status === statusFilter
    const q = searchQuery.toLowerCase().trim()
    const matchQuery =
      !q ||
      (item.products?.name || '').toLowerCase().includes(q) ||
      (item.products?.sku || '').toLowerCase().includes(q) ||
      (item.from_outlet?.name || '').toLowerCase().includes(q) ||
      (item.to_outlet?.name || '').toLowerCase().includes(q)

    return matchStatus && matchQuery
  })

  const renderStatusBadge = (status: string) => {
    if (status === 'completed') {
      return (
        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1">
          <CheckCircle2 className="w-3 h-3" /> Selesai (Diterima)
        </span>
      )
    }
    if (status === 'approved') {
      return (
        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-blue-50 text-blue-700 border border-blue-200 inline-flex items-center gap-1">
          <Truck className="w-3 h-3" /> Dikirim (In-Transit)
        </span>
      )
    }
    if (status === 'rejected') {
      return (
        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-rose-50 text-rose-700 border border-rose-200 inline-flex items-center gap-1">
          <XCircle className="w-3 h-3" /> Ditolak Gudang
        </span>
      )
    }
    return (
      <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-amber-50 text-amber-700 border border-amber-200 inline-flex items-center gap-1">
        <Clock className="w-3 h-3" /> Menunggu Pengirim
      </span>
    )
  }

  return (
    <div className="p-3 min-[375px]:p-4 sm:p-6 lg:p-8 pb-24 md:pb-8 max-w-7xl mx-auto space-y-5 sm:space-y-7">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg min-[375px]:text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <ArrowLeftRight className="w-5 h-5 sm:w-6 sm:h-6 text-blue-600 shrink-0" />
            <span>Riwayat Transfer Stok Antar Cabang</span>
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-1">
            Log audit perpindahan barang antar gudang cabang (dikonfirmasi langsung oleh gudang
            pengirim &amp; penerima).
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchTransferLogs(true)}
          disabled={refreshing || loading}
          className="self-start sm:self-auto inline-flex items-center gap-1.5 bg-white hover:bg-slate-50 active:scale-[0.98] border border-slate-200 text-slate-700 text-xs font-semibold px-3.5 py-2 rounded-2xl shadow-sm transition disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${refreshing ? 'animate-spin' : ''}`} />
          <span>Refresh Riwayat</span>
        </button>
      </div>

      {/* SEARCH & FILTER BAR */}
      <div className="bg-white border border-slate-200/80 rounded-3xl p-3.5 sm:p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Cari nama produk, SKU, cabang pengirim, atau cabang penerima..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 transition"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0">
          {(
            [
              { key: 'ALL', label: 'Semua' },
              { key: 'pending', label: 'Menunggu' },
              { key: 'approved', label: 'Dikirim' },
              { key: 'completed', label: 'Selesai' },
              { key: 'rejected', label: 'Ditolak' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3.5 py-1.5 rounded-2xl text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                statusFilter === tab.key
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* DAFTAR RIWAYAT MUTASI */}
      <div className="bg-white border border-slate-200/80 rounded-3xl shadow-sm overflow-hidden">
        <div className="p-4 sm:px-6 border-b border-slate-100 flex items-center justify-between gap-2">
          <span className="font-bold text-xs sm:text-sm text-slate-800">
            Log Perpindahan Stok Cabang
          </span>
          <span className="text-[11px] font-semibold text-slate-400 shrink-0">
            {filteredLogs.length} riwayat
          </span>
        </div>

        {loading ? (
          <div className="p-5 space-y-3 animate-pulse">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-20 bg-slate-100 rounded-2xl" />
            ))}
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="text-center py-14 px-4 space-y-1.5">
            <Package className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs sm:text-sm font-semibold text-slate-600">
              Belum ada riwayat transfer stok antar cabang
            </p>
            <p className="text-[11px] text-slate-400">
              Setiap pengajuan dan pengiriman mutasi antar gudang cabang akan tercatat di sini.
            </p>
          </div>
        ) : (
          <>
            {/* MOBILE CARD LIST */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredLogs.map((item) => (
                <div key={item.id} className="p-3.5 min-[375px]:p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-lg">
                        {item.products?.sku || '-'}
                      </span>
                      <h3 className="font-bold text-xs sm:text-sm text-slate-900 mt-1 break-words">
                        {item.products?.name || 'Produk Cat'}
                      </h3>
                    </div>
                    <div className="shrink-0">{renderStatusBadge(item.status)}</div>
                  </div>

                  <div className="bg-slate-50 border border-slate-200/70 p-2.5 rounded-2xl flex items-center justify-between gap-2 text-[11px]">
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] text-slate-400">Cabang Pengirim</p>
                      <p className="font-semibold text-slate-800 truncate">
                        {item.from_outlet?.name || '-'}
                      </p>
                    </div>

                    <ArrowRight className="w-4 h-4 text-blue-500 shrink-0" />

                    <div className="min-w-0 flex-1 text-right">
                      <p className="text-[10px] text-slate-400">Cabang Penerima</p>
                      <p className="font-semibold text-slate-800 truncate">
                        {item.to_outlet?.name || '-'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1 text-[11px] text-slate-400">
                      <Calendar className="w-3 h-3 shrink-0" />
                      <span>
                        {new Date(item.created_at).toLocaleDateString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </span>

                    <span className="font-extrabold text-blue-600">
                      {Number(item.qty || 0)} {item.products?.unit || 'unit'}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* DESKTOP TABLE */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold text-slate-500 uppercase">
                    <th className="py-3.5 px-5">Tanggal</th>
                    <th className="py-3.5 px-5">Produk Cat</th>
                    <th className="py-3.5 px-5">Cabang Pengirim</th>
                    <th className="py-3.5 px-5">Cabang Penerima</th>
                    <th className="py-3.5 px-5 text-center">Qty</th>
                    <th className="py-3.5 px-5 text-center">Status Mutasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700 text-xs">
                  {filteredLogs.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-5 text-slate-500 whitespace-nowrap">
                        {new Date(item.created_at).toLocaleDateString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </td>
                      <td className="py-3.5 px-5">
                        <div className="font-bold text-slate-900">{item.products?.name}</div>
                        <span className="font-mono text-[10px] text-slate-400">
                          {item.products?.sku || '-'}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 font-medium whitespace-nowrap">
                        {item.from_outlet?.name || '-'}
                      </td>
                      <td className="py-3.5 px-5 font-medium whitespace-nowrap">
                        {item.to_outlet?.name || '-'}
                      </td>
                      <td className="py-3.5 px-5 text-center font-extrabold text-blue-600 whitespace-nowrap">
                        {Number(item.qty || 0)} {item.products?.unit || 'unit'}
                      </td>
                      <td className="py-3.5 px-5 text-center whitespace-nowrap">
                        {renderStatusBadge(item.status)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
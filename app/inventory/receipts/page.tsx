'use client'

import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import {
  PackageCheck,
  Truck,
  CheckCircle2,
  XCircle,
  Clock,
  RefreshCw,
  Loader2,
  Boxes,
  AlertCircle,
  X,
  MapPin,
  Send,
  ArrowUpRight,
  ArrowDownLeft,
} from 'lucide-react'

interface WarehouseQueueItem {
  id: string
  parent_id: string
  reference_no: string
  qty: number
  status: string
  created_at: string
  counterparty_name: string
  mode: 'incoming_transfer' | 'outgoing_request' | 'supplier_po'
  products: { id: string; name: string; sku: string; unit: string } | null
}

export default function GoodsReceiptAndDispatchPage() {
  const [activeTab, setActiveTab] = useState<'incoming' | 'outgoing' | 'supplier'>('incoming')
  const [itemsList, setItemsList] = useState<WarehouseQueueItem[]>([])
  const [incomingReadyCount, setIncomingReadyCount] = useState(0)
  const [outgoingPendingCount, setOutgoingPendingCount] = useState(0)

  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [processingId, setProcessingId] = useState<string | null>(null)
  const [staffInfo, setStaffInfo] = useState<{
    id: string
    outletId: string
    outletName: string
  } | null>(null)

  const [confirmAction, setConfirmAction] = useState<{
    item: WarehouseQueueItem
    action: 'receive' | 'dispatch' | 'reject'
  } | null>(null)
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  )

  const showFeedback = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message })
    setTimeout(() => {
      setFeedback((prev) => (prev?.message === message ? null : prev))
    }, 5000)
  }

  const refreshBadgeCounts = useCallback(async (outletId: string) => {
    const [inRes, outRes] = await Promise.all([
      supabase
        .from('stock_transfers')
        .select('id', { count: 'exact', head: true })
        .eq('to_outlet_id', outletId)
        .eq('status', 'approved'),
      supabase
        .from('stock_transfers')
        .select('id', { count: 'exact', head: true })
        .eq('from_outlet_id', outletId)
        .eq('status', 'pending'),
    ])

    setIncomingReadyCount(inRes.count || 0)
    setOutgoingPendingCount(outRes.count || 0)
  }, [])

  const fetchTabItems = useCallback(
    async (outletId: string, tab: 'incoming' | 'outgoing' | 'supplier', isManual = false) => {
      if (isManual) setRefreshing(true)
      else setLoading(true)

      try {
        await refreshBadgeCounts(outletId)

        if (tab === 'incoming') {
          const { data, error } = await supabase
            .from('stock_transfers')
            .select(`
              id,
              qty,
              status,
              created_at,
              from_outlet:outlets!from_outlet_id(name),
              products(id, name, sku, unit)
            `)
            .eq('to_outlet_id', outletId)
            .in('status', ['approved', 'completed'])
            .order('created_at', { ascending: false })

          if (error) throw error

          setItemsList(
            (data || []).map((item: any) => ({
              id: item.id,
              parent_id: item.id,
              reference_no: `TRF-${item.id.slice(0, 6).toUpperCase()}`,
              qty: Number(item.qty || 0),
              status: item.status,
              created_at: item.created_at,
              counterparty_name: item.from_outlet?.name || 'Cabang Pengirim',
              mode: 'incoming_transfer',
              products: item.products,
            }))
          )
        } else if (tab === 'outgoing') {
          const { data, error } = await supabase
            .from('stock_transfers')
            .select(`
              id,
              qty,
              status,
              created_at,
              to_outlet:outlets!to_outlet_id(name),
              products(id, name, sku, unit)
            `)
            .eq('from_outlet_id', outletId)
            .order('created_at', { ascending: false })

          if (error) throw error

          setItemsList(
            (data || []).map((item: any) => ({
              id: item.id,
              parent_id: item.id,
              reference_no: `REQ-${item.id.slice(0, 6).toUpperCase()}`,
              qty: Number(item.qty || 0),
              status: item.status,
              created_at: item.created_at,
              counterparty_name: item.to_outlet?.name || 'Cabang Pemohon',
              mode: 'outgoing_request',
              products: item.products,
            }))
          )
        } else {
          const { data, error } = await supabase
            .from('po_items')
            .select(`
              id,
              quantity,
              purchase_orders!inner(
                id,
                po_number,
                status,
                created_at,
                outlet_id,
                suppliers(name)
              ),
              products(id, name, sku, unit)
            `)
            .eq('purchase_orders.outlet_id', outletId)
            .neq('purchase_orders.status', 'cancelled')
            .order('created_at', { ascending: false })

          if (error) throw error

          setItemsList(
            (data || []).map((item: any) => ({
              id: item.id,
              parent_id: item.purchase_orders?.id || item.id,
              reference_no: item.purchase_orders?.po_number || 'PO-VENDOR',
              qty: Number(item.quantity || 0),
              status: item.purchase_orders?.status || 'ordered',
              created_at: item.purchase_orders?.created_at,
              counterparty_name: item.purchase_orders?.suppliers?.name || 'Vendor Luar',
              mode: 'supplier_po',
              products: item.products,
            }))
          )
        }
      } catch (err) {
        console.error('Error fetching warehouse queue:', err)
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [refreshBadgeCounts]
  )

  useEffect(() => {
    let isMounted = true

    const initPage = async () => {
      try {
        setLoading(true)
        const {
          data: { session },
        } = await supabase.auth.getSession()
        if (!session) return

        const { data: userData } = await supabase
          .from('users')
          .select('id, outlet_id, outlets(name)')
          .eq('email', session.user.email)
          .single()

        if (!isMounted) return

        if (userData && userData.outlet_id) {
          const outletData = {
            id: userData.id,
            outletId: userData.outlet_id,
            outletName: (userData.outlets as any)?.name || 'Cabang Store',
          }
          setStaffInfo(outletData)
          await fetchTabItems(outletData.outletId, 'incoming')
        } else {
          setLoading(false)
        }
      } catch (err) {
        console.error('Error init page:', err)
        if (isMounted) setLoading(false)
      }
    }

    initPage()

    return () => {
      isMounted = false
    }
  }, [fetchTabItems])

  const handleTabChange = (tab: 'incoming' | 'outgoing' | 'supplier') => {
    setActiveTab(tab)
    if (staffInfo) {
      fetchTabItems(staffInfo.outletId, tab)
    }
  }

  const executeConfirmedAction = async () => {
    if (!confirmAction || !staffInfo) return
    const { item, action } = confirmAction
    const product = item.products
    if (!product) return

    try {
      setProcessingId(item.id)

      // 1. GUDANG PENGIRIM KONFIRMASI & KIRIM BARANG
      if (action === 'dispatch') {
        const { data: senderStock, error: fetchErr } = await supabase
          .from('outlet_stocks')
          .select('stock')
          .eq('outlet_id', staffInfo.outletId)
          .eq('product_id', product.id)
          .maybeSingle()

        if (fetchErr) throw fetchErr

        const currentQty = Number(senderStock?.stock || 0)
        if (currentQty < item.qty) {
          showFeedback(
            'error',
            `Stok "${product.name}" tidak mencukupi (Tersedia: ${currentQty}, Diminta: ${item.qty}).`
          )
          setConfirmAction(null)
          return
        }

        const { error: decErr } = await supabase
          .from('outlet_stocks')
          .update({ stock: currentQty - item.qty })
          .eq('outlet_id', staffInfo.outletId)
          .eq('product_id', product.id)

        if (decErr) throw decErr

        const { error: statusErr } = await supabase
          .from('stock_transfers')
          .update({ status: 'approved' })
          .eq('id', item.id)

        if (statusErr) throw statusErr

        showFeedback(
          'success',
          `Barang "${product.name}" (${item.qty} ${
            product.unit || 'unit'
          }) dikonfirmasi & dikirim ke ${item.counterparty_name}!`
        )
      }

      // 2. GUDANG PENGIRIM MENOLAK PERMINTAAN CABANG
      if (action === 'reject') {
        const { error: rejErr } = await supabase
          .from('stock_transfers')
          .update({ status: 'rejected' })
          .eq('id', item.id)

        if (rejErr) throw rejErr

        showFeedback(
          'success',
          `Permintaan "${product.name}" dari ${item.counterparty_name} telah ditolak.`
        )
      }

      // 3. GUDANG PENERIMA KONFIRMASI TERIMA BARANG
      if (action === 'receive') {
        const { data: existingStock, error: fetchStockErr } = await supabase
          .from('outlet_stocks')
          .select('stock')
          .eq('outlet_id', staffInfo.outletId)
          .eq('product_id', product.id)
          .maybeSingle()

        if (fetchStockErr) throw fetchStockErr

        if (existingStock) {
          const newStock = Number(existingStock.stock || 0) + Number(item.qty)
          const { error: updStockErr } = await supabase
            .from('outlet_stocks')
            .update({ stock: newStock })
            .eq('outlet_id', staffInfo.outletId)
            .eq('product_id', product.id)

          if (updStockErr) throw updStockErr
        } else {
          const { error: insStockErr } = await supabase.from('outlet_stocks').insert([
            {
              outlet_id: staffInfo.outletId,
              product_id: product.id,
              stock: item.qty,
              min_stock: 3,
            },
          ])

          if (insStockErr) throw insStockErr
        }

        if (item.mode === 'incoming_transfer') {
          const { error: updateError } = await supabase
            .from('stock_transfers')
            .update({ status: 'completed' })
            .eq('id', item.id)

          if (updateError) throw updateError
        } else {
          const { error: updateError } = await supabase
            .from('purchase_orders')
            .update({ status: 'received' })
            .eq('id', item.parent_id)

          if (updateError) throw updateError
        }

        showFeedback(
          'success',
          `Penerimaan "${product.name}" (+${item.qty} ${
            product.unit || 'unit'
          }) dikonfirmasi! Stok gudang diperbarui.`
        )
      }

      setConfirmAction(null)
      await fetchTabItems(staffInfo.outletId, activeTab)
    } catch (err: any) {
      showFeedback('error', `Gagal memproses transaksi: ${err.message || 'Terjadi kesalahan'}`)
      setConfirmAction(null)
    } finally {
      setProcessingId(null)
    }
  }

  return (
    <div className="p-3 min-[375px]:p-4 sm:p-6 lg:p-8 pb-24 md:pb-8 max-w-7xl mx-auto space-y-5 sm:space-y-6">
      {/* HEADER INFO OUTLET */}
      <div className="bg-white border border-slate-200/90 p-4 min-[375px]:p-5 sm:p-6 rounded-2xl shadow-sm flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3.5">
        <div className="min-w-0">
          <h1 className="text-lg min-[375px]:text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <PackageCheck className="w-5 h-5 sm:w-6 sm:h-6 text-blue-600 shrink-0" />
            <span>Serah Terima &amp; Mutasi Gudang</span>
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-1.5">
            <span>Konfirmasi barang masuk &amp; pengiriman mutasi cabang di lokasi:</span>
            <span className="inline-flex items-center gap-1 font-semibold text-blue-600">
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span>{staffInfo?.outletName || '...'}</span>
            </span>
          </p>
        </div>

        <button
          onClick={() => staffInfo && fetchTabItems(staffInfo.outletId, activeTab, true)}
          disabled={refreshing || loading}
          className="w-full sm:w-auto px-3.5 py-2 bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-slate-700 rounded-xl text-xs font-semibold transition inline-flex items-center justify-center gap-1.5 disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Menyinkronkan...' : 'Refresh Data'}</span>
        </button>
      </div>

      {/* FEEDBACK BANNER */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span className="break-words">{feedback.message}</span>
          </div>
          <button
            onClick={() => setFeedback(null)}
            className="text-slate-400 hover:text-slate-700 shrink-0 p-1"
            aria-label="Tutup notifikasi"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* TABS MENU (KIRIMAN MASUK | PERMINTAAN CABANG | PO SUPPLIER) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 sm:inline-flex bg-white p-1.5 rounded-2xl border border-slate-200/90 shadow-xs gap-1.5 w-full sm:w-auto">
        <button
          onClick={() => handleTabChange('incoming')}
          className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold transition inline-flex items-center justify-center gap-1.5 ${
            activeTab === 'incoming'
              ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/20'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <ArrowDownLeft className="w-4 h-4 shrink-0" />
          <span className="truncate">Kiriman Masuk</span>
          {incomingReadyCount > 0 && (
            <span
              className={`px-1.5 py-0.5 text-[10px] font-bold rounded-full ${
                activeTab === 'incoming' ? 'bg-white text-blue-600' : 'bg-blue-100 text-blue-700'
              }`}
            >
              {incomingReadyCount}
            </span>
          )}
        </button>

        <button
          onClick={() => handleTabChange('outgoing')}
          className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold transition inline-flex items-center justify-center gap-1.5 ${
            activeTab === 'outgoing'
              ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/20'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <ArrowUpRight className="w-4 h-4 shrink-0" />
          <span className="truncate">Permintaan Cabang</span>
          {outgoingPendingCount > 0 && (
            <span
              className={`px-1.5 py-0.5 text-[10px] font-bold rounded-full ${
                activeTab === 'outgoing' ? 'bg-white text-blue-600' : 'bg-amber-100 text-amber-800'
              }`}
            >
              {outgoingPendingCount}
            </span>
          )}
        </button>

        <button
          onClick={() => handleTabChange('supplier')}
          className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold transition inline-flex items-center justify-center gap-1.5 ${
            activeTab === 'supplier'
              ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/20'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Truck className="w-4 h-4 shrink-0" />
          <span className="truncate">PO Supplier</span>
        </button>
      </div>

      {/* DATA CONTAINER */}
      <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm overflow-hidden">
        <div className="p-4 sm:px-6 border-b border-slate-100 flex items-center justify-between gap-2">
          <span className="font-bold text-xs sm:text-sm text-slate-800">
            {activeTab === 'incoming'
              ? 'Barang Mutasi Masuk dari Cabang Lain'
              : activeTab === 'outgoing'
              ? 'Permintaan Stok Masuk dari Gudang Cabang Lain'
              : 'Antrean Barang Masuk dari Supplier (PO)'}
          </span>
          <span className="text-[11px] font-semibold text-slate-400 shrink-0">
            {itemsList.length} item
          </span>
        </div>

        {loading ? (
          <div className="p-5 space-y-3 animate-pulse">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-20 bg-slate-100 rounded-xl" />
            ))}
          </div>
        ) : itemsList.length === 0 ? (
          <div className="text-center py-14 px-4 space-y-1.5">
            <Boxes className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs sm:text-sm font-semibold text-slate-600">
              {activeTab === 'outgoing'
                ? 'Belum ada permintaan barang dari cabang lain'
                : 'Tidak ada antrean kiriman barang masuk'}
            </p>
            <p className="text-[11px] text-slate-400">
              {activeTab === 'outgoing'
                ? 'Pengajuan transfer stok dari cabang lain ke gudang ini akan muncul di sini.'
                : 'Kiriman barang yang sudah diberangkatkan akan muncul di sini untuk dikonfirmasi.'}
            </p>
          </div>
        ) : (
          <>
            {/* TAMPILAN MOBILE (< 768px): CARD LIST */}
            <div className="md:hidden divide-y divide-slate-100">
              {itemsList.map((item) => {
                const isBusy = processingId === item.id
                return (
                  <div key={item.id} className="p-3.5 min-[375px]:p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-[10px] font-bold text-blue-700 bg-blue-50 border border-blue-200/80 px-1.5 py-0.5 rounded">
                            {item.reference_no}
                          </span>
                          {item.products?.sku && (
                            <span className="font-mono text-[10px] text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">
                              {item.products.sku}
                            </span>
                          )}
                        </div>
                        <h3 className="font-bold text-xs sm:text-sm text-slate-900 mt-1.5 break-words">
                          {item.products?.name || 'Produk Cat'}
                        </h3>
                      </div>

                      {item.mode === 'outgoing_request' ? (
                        item.status === 'pending' ? (
                          <span className="px-2 py-0.5 bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-bold rounded-full inline-flex items-center gap-1 shrink-0">
                            <Clock className="w-3 h-3" /> Perlu Dikirim
                          </span>
                        ) : item.status === 'approved' ? (
                          <span className="px-2 py-0.5 bg-blue-50 border border-blue-200 text-blue-700 text-[10px] font-bold rounded-full inline-flex items-center gap-1 shrink-0">
                            <Truck className="w-3 h-3" /> Dikirim
                          </span>
                        ) : item.status === 'completed' ? (
                          <span className="px-2 py-0.5 bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold rounded-full inline-flex items-center gap-1 shrink-0">
                            <CheckCircle2 className="w-3 h-3" /> Diterima Tujuan
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-bold rounded-full inline-flex items-center gap-1 shrink-0">
                            <XCircle className="w-3 h-3" /> Ditolak
                          </span>
                        )
                      ) : item.status === 'completed' || item.status === 'received' ? (
                        <span className="px-2 py-0.5 bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold rounded-full inline-flex items-center gap-1 shrink-0">
                          <CheckCircle2 className="w-3 h-3" /> Diterima
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-bold rounded-full inline-flex items-center gap-1 shrink-0">
                          <Clock className="w-3 h-3" /> Siap Terima
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 bg-slate-50 p-2.5 rounded-xl text-[11px]">
                      <div className="min-w-0">
                        <p className="text-[10px] text-slate-400">
                          {item.mode === 'outgoing_request'
                            ? 'Cabang Pemohon'
                            : item.mode === 'incoming_transfer'
                            ? 'Cabang Pengirim'
                            : 'Vendor Supplier'}
                        </p>
                        <p className="font-semibold text-slate-800 truncate mt-0.5">
                          {item.counterparty_name}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] text-slate-400">Jumlah</p>
                        <p
                          className={`font-extrabold text-xs mt-0.5 ${
                            item.mode === 'outgoing_request' ? 'text-amber-600' : 'text-blue-600'
                          }`}
                        >
                          {item.mode === 'outgoing_request' ? '-' : '+'}
                          {item.qty} {item.products?.unit || 'unit'}
                        </p>
                      </div>
                    </div>

                    {item.mode === 'outgoing_request' && item.status === 'pending' && (
                      <div className="flex items-center gap-2 pt-0.5">
                        <button
                          onClick={() => setConfirmAction({ item, action: 'dispatch' })}
                          disabled={Boolean(processingId)}
                          className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 active:scale-[0.99] text-white rounded-xl text-xs font-bold shadow-sm shadow-blue-600/20 transition disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Konfirmasi &amp; Kirim</span>
                        </button>
                        <button
                          onClick={() => setConfirmAction({ item, action: 'reject' })}
                          disabled={Boolean(processingId)}
                          className="px-3.5 py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 rounded-xl text-xs font-semibold transition disabled:opacity-50"
                        >
                          Tolak
                        </button>
                      </div>
                    )}

                    {item.mode !== 'outgoing_request' &&
                      item.status !== 'completed' &&
                      item.status !== 'received' && (
                        <button
                          onClick={() => setConfirmAction({ item, action: 'receive' })}
                          disabled={Boolean(processingId)}
                          className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white rounded-xl text-xs font-bold shadow-sm shadow-emerald-600/20 transition disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          <span>{isBusy ? 'Memproses...' : 'Konfirmasi Terima Barang'}</span>
                        </button>
                      )}
                  </div>
                )
              })}
            </div>

            {/* TAMPILAN DESKTOP / TABLET (>= 768px): TABEL */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase">
                    <th className="py-3.5 px-5">Produk</th>
                    <th className="py-3.5 px-5">
                      {activeTab === 'outgoing'
                        ? 'Cabang Pemohon'
                        : activeTab === 'incoming'
                        ? 'Cabang Pengirim'
                        : 'Vendor Supplier'}
                    </th>
                    <th className="py-3.5 px-5 text-center">Jumlah (Qty)</th>
                    <th className="py-3.5 px-5 text-center">Status</th>
                    <th className="py-3.5 px-5 text-center">Aksi Gudang</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700 text-xs">
                  {itemsList.map((item) => {
                    const isBusy = processingId === item.id
                    const isReceived = item.status === 'completed' || item.status === 'received'

                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70 transition">
                        <td className="py-3.5 px-5 font-semibold text-slate-900">
                          <div>{item.products?.name || 'Produk Cat'}</div>
                          <span className="block text-[10px] text-slate-400 font-mono mt-0.5">
                            {item.products?.sku} • {item.reference_no}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-slate-700 font-medium whitespace-nowrap">
                          {item.counterparty_name}
                        </td>
                        <td
                          className={`py-3.5 px-5 text-center font-extrabold whitespace-nowrap ${
                            item.mode === 'outgoing_request' ? 'text-amber-600' : 'text-blue-600'
                          }`}
                        >
                          {item.mode === 'outgoing_request' ? '-' : '+'}
                          {item.qty} {item.products?.unit || 'unit'}
                        </td>
                        <td className="py-3.5 px-5 text-center whitespace-nowrap">
                          {item.mode === 'outgoing_request' ? (
                            item.status === 'pending' ? (
                              <span className="px-2.5 py-1 bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-bold rounded-full inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" /> Menunggu Pengiriman
                              </span>
                            ) : item.status === 'approved' ? (
                              <span className="px-2.5 py-1 bg-blue-50 border border-blue-200 text-blue-700 text-[10px] font-bold rounded-full inline-flex items-center gap-1">
                                <Truck className="w-3 h-3" /> Sedang Dikirim
                              </span>
                            ) : item.status === 'completed' ? (
                              <span className="px-2.5 py-1 bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold rounded-full inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" /> Diterima Cabang
                              </span>
                            ) : (
                              <span className="px-2.5 py-1 bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-bold rounded-full inline-flex items-center gap-1">
                                <XCircle className="w-3 h-3" /> Ditolak
                              </span>
                            )
                          ) : isReceived ? (
                            <span className="px-2.5 py-1 bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold rounded-full inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" /> Selesai (Diterima)
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-bold rounded-full inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" /> Siap Diterima
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-5 text-center whitespace-nowrap">
                          {item.mode === 'outgoing_request' ? (
                            item.status === 'pending' ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  onClick={() => setConfirmAction({ item, action: 'dispatch' })}
                                  disabled={Boolean(processingId)}
                                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-semibold shadow-sm shadow-blue-600/20 transition active:scale-95 disabled:opacity-50 inline-flex items-center gap-1.5"
                                >
                                  <Send className="w-3 h-3" />
                                  <span>Konfirmasi &amp; Kirim</span>
                                </button>
                                <button
                                  onClick={() => setConfirmAction({ item, action: 'reject' })}
                                  disabled={Boolean(processingId)}
                                  className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 rounded-xl text-xs font-semibold transition disabled:opacity-50"
                                >
                                  Tolak
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400 font-semibold">
                                {item.status === 'approved' ? 'Dalam Perjalanan' : 'Selesai'}
                              </span>
                            )
                          ) : isReceived ? (
                            <span className="text-xs text-emerald-600 font-semibold">
                              Terkonfirmasi
                            </span>
                          ) : (
                            <button
                              onClick={() => setConfirmAction({ item, action: 'receive' })}
                              disabled={Boolean(processingId)}
                              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shadow-sm shadow-emerald-600/20 transition active:scale-95 disabled:opacity-50 inline-flex items-center gap-1.5"
                            >
                              {isBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                              <span>{isBusy ? 'Memproses...' : 'Konfirmasi Terima'}</span>
                            </button>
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

      {/* MODAL KONFIRMASI AKSI GUDANG */}
      {confirmAction && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-3 min-[375px]:p-4 z-50">
          <div className="bg-white rounded-2xl p-4 min-[375px]:p-5 sm:p-6 max-w-sm w-full space-y-4 shadow-xl border border-slate-200">
            <div className="flex items-start gap-3">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  confirmAction.action === 'reject'
                    ? 'bg-rose-50 text-rose-600'
                    : confirmAction.action === 'dispatch'
                    ? 'bg-blue-50 text-blue-600'
                    : 'bg-emerald-50 text-emerald-600'
                }`}
              >
                {confirmAction.action === 'reject' ? (
                  <XCircle className="w-5 h-5" />
                ) : confirmAction.action === 'dispatch' ? (
                  <Send className="w-5 h-5" />
                ) : (
                  <PackageCheck className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900">
                  {confirmAction.action === 'dispatch'
                    ? 'Konfirmasi & Kirim Barang?'
                    : confirmAction.action === 'reject'
                    ? 'Tolak Permintaan Transfer?'
                    : 'Konfirmasi Terima Barang?'}
                </h3>
                <p className="text-xs text-slate-500 mt-1 break-words leading-relaxed">
                  {confirmAction.action === 'dispatch' ? (
                    <>
                      Stok{' '}
                      <span className="font-bold text-slate-800">
                        {confirmAction.item.products?.name}
                      </span>{' '}
                      sebanyak{' '}
                      <span className="font-bold text-blue-600">
                        {confirmAction.item.qty} {confirmAction.item.products?.unit || 'unit'}
                      </span>{' '}
                      akan dikurangi dari gudang ini dan diberangkatkan ke{' '}
                      <span className="font-bold text-slate-800">
                        {confirmAction.item.counterparty_name}
                      </span>
                      .
                    </>
                  ) : confirmAction.action === 'reject' ? (
                    <>
                      Permintaan{' '}
                      <span className="font-bold text-slate-800">
                        {confirmAction.item.products?.name}
                      </span>{' '}
                      dari{' '}
                      <span className="font-bold text-slate-800">
                        {confirmAction.item.counterparty_name}
                      </span>{' '}
                      akan ditolak dan stok tidak berubah.
                    </>
                  ) : (
                    <>
                      Pastikan fisik{' '}
                      <span className="font-bold text-slate-800">
                        {confirmAction.item.products?.name}
                      </span>{' '}
                      sebanyak{' '}
                      <span className="font-bold text-blue-600">
                        {confirmAction.item.qty} {confirmAction.item.products?.unit || 'unit'}
                      </span>{' '}
                      sudah diterima dengan baik. Stok gudang akan bertambah otomatis.
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={executeConfirmedAction}
                disabled={Boolean(processingId)}
                className={`flex-1 py-2.5 text-white rounded-xl text-xs font-semibold transition disabled:opacity-50 inline-flex items-center justify-center gap-1.5 ${
                  confirmAction.action === 'reject'
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : confirmAction.action === 'dispatch'
                    ? 'bg-blue-600 hover:bg-blue-500'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                {processingId === confirmAction.item.id && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>
                  {processingId === confirmAction.item.id
                    ? 'Memproses...'
                    : confirmAction.action === 'dispatch'
                    ? 'Ya, Kirim Barang'
                    : confirmAction.action === 'reject'
                    ? 'Ya, Tolak'
                    : 'Ya, Terima Barang'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                disabled={Boolean(processingId)}
                className="px-4 py-2.5 bg-slate-100 text-slate-600 rounded-xl text-xs font-semibold hover:bg-slate-200 transition"
              >
                Batal
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
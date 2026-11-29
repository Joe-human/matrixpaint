'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import { supabase } from '@/lib/supabase'
import {
  FileText,
  Search,
  CheckCircle2,
  Phone,
  User,
  RefreshCw,
  Banknote,
  QrCode,
  CreditCard,
  MapPin,
  Loader2,
  X,
  AlertCircle,
  Calendar,
  Wallet,
  Radio,
  Building2,
} from 'lucide-react'

interface OutletOption {
  id: string
  name: string
}

interface ReceivableRecord {
  id: string
  invoice_no: string
  outlet_id: string
  subtotal_amount?: number | null
  discount_amount?: number | null
  total_amount: number
  paid_amount?: number | null
  remaining_debt?: number | null
  customer_name: string | null
  customer_phone: string | null
  created_at: string
  outlets?: { name: string } | null
  users: { name: string } | null
}

interface GroupedDebtor {
  key: string
  outletId: string
  outletName: string
  customerName: string
  customerPhone: string | null
  totalRemaining: number
  totalOriginal: number
  records: (ReceivableRecord & { sisa: number })[]
}

export default function OwnerReceivablesPage() {
  const [receivables, setReceivables] = useState<ReceivableRecord[]>([])
  const [outlets, setOutlets] = useState<OutletOption[]>([])
  const [selectedOutletId, setSelectedOutletId] = useState<string>('all')

  const [companyId, setCompanyId] = useState<string | null>(null)
  const [ownerName, setOwnerName] = useState<string>('Owner')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  const [selectedDebtor, setSelectedDebtor] = useState<GroupedDebtor | null>(null)
  const [targetRecordId, setTargetRecordId] = useState<'all' | string>('all')
  const [payAmountInput, setPayAmountInput] = useState('')
  const [settleMethod, setSettleMethod] = useState<'cash' | 'qris' | 'transfer'>('cash')
  const [submitting, setSubmitting] = useState(false)

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  )

  const showFeedback = useCallback((type: 'success' | 'error', message: string) => {
    setFeedback({ type, message })
    setTimeout(() => {
      setFeedback((prev) => (prev?.message === message ? null : prev))
    }, 5000)
  }, [])

  const getOwnerScope = useCallback(async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession()
    if (!session) return null

    const { data: byId } = await supabase
      .from('users')
      .select('id, name, company_id')
      .eq('id', session.user.id)
      .maybeSingle()

    if (byId) return byId

    if (session.user.email) {
      const { data: byEmail } = await supabase
        .from('users')
        .select('id, name, company_id')
        .eq('email', session.user.email)
        .maybeSingle()
      return byEmail
    }

    return null
  }, [])

  const fetchReceivables = useCallback(
    async (isManual = false, silent = false) => {
      if (isManual) setRefreshing(true)
      else if (!silent) setLoading(true)

      try {
        const userData = await getOwnerScope()
        if (!userData) return

        const activeCompanyId = userData.company_id || null
        setCompanyId(activeCompanyId)
        setOwnerName(userData.name || 'Owner')

        let outletsQuery = supabase
          .from('outlets')
          .select('id, name')
          .order('name', { ascending: true })

        if (activeCompanyId) outletsQuery = outletsQuery.eq('company_id', activeCompanyId)

        let txQuery = supabase
          .from('transactions')
          .select(
            'id, invoice_no, outlet_id, subtotal_amount, discount_amount, total_amount, paid_amount, remaining_debt, customer_name, customer_phone, created_at, outlets(name), users(name)'
          )
          .eq('payment_status', 'unpaid')
          .order('created_at', { ascending: false })

        if (activeCompanyId) txQuery = txQuery.eq('company_id', activeCompanyId)

        const [{ data: outletsData, error: outletErr }, { data, error }] = await Promise.all([
          outletsQuery,
          txQuery,
        ])

        if (outletErr) throw outletErr
        if (error) throw error

        if (outletsData) setOutlets(outletsData as OutletOption[])
        if (data) setReceivables(data as unknown as ReceivableRecord[])
      } catch (err) {
        console.error('Gagal memuat daftar piutang owner:', err)
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [getOwnerScope]
  )

  useEffect(() => {
    fetchReceivables()

    let channel: ReturnType<typeof supabase.channel> | null = null
    let isMounted = true

    const setupRealtime = async () => {
      const owner = await getOwnerScope()
      if (!isMounted || !owner) return

      const filter = owner.company_id ? `company_id=eq.${owner.company_id}` : undefined

      channel = supabase
        .channel(`owner-receivables-realtime-${owner.company_id || 'all'}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'transactions',
            filter,
          },
          () => {
            fetchReceivables(false, true)
          }
        )
        .subscribe()
    }

    setupRealtime()

    const handleSync = () => {
      if (document.visibilityState === 'visible') {
        fetchReceivables(false, true)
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
  }, [fetchReceivables, getOwnerScope])

  const groupedDebtors = useMemo<GroupedDebtor[]>(() => {
    const map = new Map<string, GroupedDebtor>()

    receivables.forEach((item) => {
      if (selectedOutletId !== 'all' && item.outlet_id !== selectedOutletId) return

      const cleanName = (item.customer_name || 'Pelanggan Umum').trim()
      const outletLabel = (item.outlets as any)?.name || 'Cabang'
      const key = `${item.outlet_id}__${cleanName.toLowerCase()}`
      const sisa =
        item.remaining_debt !== null && item.remaining_debt !== undefined
          ? Math.max(0, Number(item.remaining_debt))
          : Math.max(0, Number(item.total_amount || 0))

      if (sisa <= 0) return

      const existing = map.get(key)
      if (existing) {
        existing.totalRemaining += sisa
        existing.totalOriginal += Number(item.total_amount || 0)
        if (!existing.customerPhone && item.customer_phone) {
          existing.customerPhone = item.customer_phone
        }
        existing.records.push({ ...item, sisa })
      } else {
        map.set(key, {
          key,
          outletId: item.outlet_id,
          outletName: outletLabel,
          customerName: cleanName,
          customerPhone: item.customer_phone || null,
          totalRemaining: sisa,
          totalOriginal: Number(item.total_amount || 0),
          records: [{ ...item, sisa }],
        })
      }
    })

    return Array.from(map.values()).sort((a, b) => b.totalRemaining - a.totalRemaining)
  }, [receivables, selectedOutletId])

  const activeTargetRemaining = useMemo(() => {
    if (!selectedDebtor) return 0
    if (targetRecordId === 'all') return selectedDebtor.totalRemaining
    const found = selectedDebtor.records.find((r) => r.id === targetRecordId)
    return found ? found.sisa : selectedDebtor.totalRemaining
  }, [selectedDebtor, targetRecordId])

  const selectedTargetRecord = useMemo(() => {
    if (!selectedDebtor || targetRecordId === 'all') return null
    return selectedDebtor.records.find((r) => r.id === targetRecordId) || null
  }, [selectedDebtor, targetRecordId])

  const openPaymentModal = (debtor: GroupedDebtor, defaultFull = false) => {
    setSelectedDebtor(debtor)
    setTargetRecordId('all')
    setSettleMethod('cash')
    setPayAmountInput(defaultFull ? String(debtor.totalRemaining) : '')
  }

  const handleSelectTargetRecord = (newTargetId: 'all' | string) => {
    setTargetRecordId(newTargetId)
    if (!selectedDebtor) return
    const nextMax =
      newTargetId === 'all'
        ? selectedDebtor.totalRemaining
        : selectedDebtor.records.find((r) => r.id === newTargetId)?.sisa || 0
    setPayAmountInput((prev) => {
      const currentNum = Number(prev) || 0
      if (currentNum > nextMax) return nextMax > 0 ? String(nextMax) : ''
      return prev
    })
  }

  const handleProcessDebtPayment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedDebtor) return

    const maxAllowed = activeTargetRemaining
    const payNominal = Math.round(Number(payAmountInput) || 0)

    if (payNominal <= 0) {
      showFeedback('error', 'Masukkan nominal pembayaran cicilan atau pelunasan yang valid.')
      return
    }
    if (payNominal > maxAllowed) {
      showFeedback(
        'error',
        `Nominal bayar melebihi sisa hutang ${
          selectedTargetRecord ? `nota ${selectedTargetRecord.invoice_no}` : 'total'
        } sebesar Rp ${maxAllowed.toLocaleString('id-ID')}.`
      )
      return
    }

    try {
      setSubmitting(true)
      const scope = await getOwnerScope()
      const activeCompanyId = companyId || scope?.company_id || null
      const processorName = scope?.name || ownerName || 'Owner'
      const processorLabel = processorName.toLowerCase().includes('owner')
        ? processorName
        : `Owner (${processorName})`

      let moneyLeft = payNominal

      const recordsToProcess =
        targetRecordId === 'all'
          ? [...selectedDebtor.records].sort(
              (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
            )
          : selectedDebtor.records.filter((r) => r.id === targetRecordId)

      for (const rec of recordsToProcess) {
        if (moneyLeft <= 0) break

        const currentSisa = rec.sisa
        const applied = Math.min(moneyLeft, currentSisa)
        const newSisa = Math.max(0, currentSisa - applied)
        const isNowPaid = newSisa === 0
        const prevPaid = Number(rec.paid_amount || 0)

        // Tidak menimpa cashier_id nota awal agar rekap shift kasir tetap akurat;
        // transaksi dicatat diproses oleh Owner.
        let updateQuery = supabase
          .from('transactions')
          .update({
            remaining_debt: newSisa,
            paid_amount: prevPaid + applied,
            payment_status: isNowPaid ? 'paid' : 'unpaid',
            payment_method: isNowPaid ? settleMethod : 'piutang',
            updated_at: new Date().toISOString(),
          })
          .eq('id', rec.id)

        if (activeCompanyId) updateQuery = updateQuery.eq('company_id', activeCompanyId)

        const { data, error } = await updateQuery.select()
        if (error) throw error
        if (!data || data.length === 0) {
          throw new Error(
            'Gagal memperbarui data hutang. Pastikan policy UPDATE pada tabel transactions sudah aktif.'
          )
        }

        moneyLeft -= applied
      }

      const sisaSetelahBayar = maxAllowed - payNominal
      const targetLabel = selectedTargetRecord
        ? `nota ${selectedTargetRecord.invoice_no}`
        : `atas nama ${selectedDebtor.customerName}`

      setSelectedDebtor(null)
      setTargetRecordId('all')
      setPayAmountInput('')

      if (sisaSetelahBayar === 0) {
        showFeedback(
          'success',
          `Hutang ${targetLabel} sudah LUNAS via ${settleMethod.toUpperCase()} oleh ${processorLabel} dan otomatis masuk ke Riwayat.`
        )
      } else {
        showFeedback(
          'success',
          `Pembayaran Rp ${payNominal.toLocaleString('id-ID')} (${targetLabel}) dicatat oleh ${processorLabel}! Sisa Rp ${sisaSetelahBayar.toLocaleString('id-ID')} dan riwayat terupdate.`
        )
      }

      await fetchReceivables(true, true)
    } catch (err: any) {
      showFeedback('error', `Gagal memproses pembayaran: ${err.message || 'Terjadi kesalahan'}`)
    } finally {
      setSubmitting(false)
    }
  }

  const filteredDebtors = groupedDebtors.filter((d) => {
    const q = searchQuery.toLowerCase()
    return (
      !q ||
      d.customerName.toLowerCase().includes(q) ||
      d.outletName.toLowerCase().includes(q) ||
      (d.customerPhone || '').toLowerCase().includes(q) ||
      d.records.some((r) => (r.invoice_no || '').toLowerCase().includes(q))
    )
  })

  const totalPiutang = filteredDebtors.reduce((sum, d) => sum + d.totalRemaining, 0)

  return (
    <div className="p-3 min-[375px]:p-4 sm:p-6 lg:p-8 pb-24 md:pb-8 max-w-6xl mx-auto space-y-5 sm:space-y-6">
      {/* HEADER & TOTAL PIUTANG */}
      <div className="bg-white p-4 min-[375px]:p-5 sm:p-6 rounded-3xl border border-slate-200/80 shadow-sm flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="min-w-0">
          <h1 className="text-lg min-[375px]:text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <FileText className="w-5 h-5 sm:w-6 sm:h-6 text-amber-500 shrink-0" />
            <span>Piutang &amp; Bon Pelanggan</span>
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-2">
            <span>
              Pemroses: <strong className="text-slate-800">{ownerName} (Owner)</strong>
            </span>
            <span className="text-slate-300">•</span>
            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
              <Radio className="w-3 h-3 text-emerald-500 animate-pulse shrink-0" />
              <span>Realtime Aktif</span>
            </span>
          </p>
        </div>

        <div className="w-full md:w-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
          <div className="bg-amber-50 border border-amber-200/90 px-4 py-2.5 rounded-2xl flex sm:block items-center justify-between">
            <p className="text-[10px] font-bold text-amber-700 uppercase">Total Sisa Piutang</p>
            <p className="text-base sm:text-lg font-extrabold text-amber-800">
              Rp {totalPiutang.toLocaleString('id-ID')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => fetchReceivables(true)}
            disabled={refreshing || loading}
            className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-slate-700 rounded-2xl text-xs font-semibold transition inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* FEEDBACK BANNER */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3.5 rounded-3xl border text-xs font-medium ${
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
            type="button"
            onClick={() => setFeedback(null)}
            className="text-slate-400 hover:text-slate-700 shrink-0 p-1 cursor-pointer"
            aria-label="Tutup notifikasi"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* SEARCH BAR & FILTER CABANG */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1 sm:max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Cari nama pelanggan, cabang, nomor HP, atau invoice..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-8 py-2.5 bg-white border border-slate-200 rounded-2xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500 shadow-2xs transition"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 sm:w-56 shrink-0">
          <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
          <select
            value={selectedOutletId}
            onChange={(e) => setSelectedOutletId(e.target.value)}
            aria-label="Filter Cabang"
            className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-2xl text-xs sm:text-sm font-semibold text-slate-700 focus:outline-none focus:border-blue-500 shadow-2xs transition cursor-pointer"
          >
            <option value="all">Semua Cabang</option>
            {outlets.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* DAFTAR PIUTANG TERKELOMPOK PER ORANG & CABANG */}
      {loading ? (
        <div className="space-y-3 animate-pulse">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-32 bg-white border border-slate-200 rounded-3xl" />
          ))}
        </div>
      ) : filteredDebtors.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-3xl py-16 px-4 text-center space-y-1.5 shadow-sm">
          <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
          <p className="text-xs sm:text-sm font-semibold text-slate-700">
            Tidak ada tagihan bon / piutang tertunda
          </p>
          <p className="text-[11px] text-slate-400">
            Semua transaksi pelanggan pada cabang yang dipilih telah berstatus lunas.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredDebtors.map((debtor) => (
            <div
              key={debtor.key}
              className="bg-white border border-slate-200/80 rounded-3xl shadow-sm overflow-hidden"
            >
              <div className="p-4 sm:px-6 bg-slate-50/70 border-b border-slate-200/80 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="w-7 h-7 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                      <User className="w-4 h-4" />
                    </div>
                    <h2 className="font-bold text-sm sm:text-base text-slate-900">
                      {debtor.customerName}
                    </h2>
                    <span className="px-2.5 py-0.5 bg-amber-100 text-amber-800 rounded-full text-[10px] font-bold">
                      {debtor.records.length} Catatan Bon
                    </span>
                    <span className="px-2.5 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 rounded-full text-[10px] font-bold inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3" />
                      <span>{debtor.outletName}</span>
                    </span>
                  </div>
                  {debtor.customerPhone && (
                    <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-1 ml-9">
                      <Phone className="w-3 h-3 shrink-0" />
                      <span>{debtor.customerPhone}</span>
                    </p>
                  )}
                </div>

                <div className="w-full sm:w-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-4">
                  <div className="flex sm:block items-center justify-between bg-white px-3.5 py-2 rounded-2xl border border-amber-200">
                    <span className="text-[10px] font-bold text-slate-400 uppercase block">
                      Total Sisa Hutang
                    </span>
                    <span className="text-sm sm:text-base font-black text-amber-600">
                      Rp {debtor.totalRemaining.toLocaleString('id-ID')}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => openPaymentModal(debtor, false)}
                    className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white rounded-2xl text-xs font-bold transition shadow-2xs inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    <span>Bayar Cicilan / Lunas</span>
                  </button>
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {debtor.records.map((rec) => {
                  const alreadyPaidPart = Math.max(0, Number(rec.total_amount || 0) - rec.sisa)
                  return (
                    <div
                      key={rec.id}
                      className="px-4 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:bg-slate-50/60 transition"
                    >
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="font-mono font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded-lg text-[11px]">
                          {rec.invoice_no}
                        </span>
                        <span className="text-slate-500 inline-flex items-center gap-1 text-[11px]">
                          <Calendar className="w-3 h-3 shrink-0" />
                          <span>
                            {new Date(rec.created_at).toLocaleString('id-ID', {
                              dateStyle: 'medium',
                              timeStyle: 'short',
                            })}
                          </span>
                        </span>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4">
                        {alreadyPaidPart > 0 && (
                          <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                            Sudah dicicil Rp {alreadyPaidPart.toLocaleString('id-ID')}
                          </span>
                        )}
                        <div className="text-right">
                          <span className="text-[10px] text-slate-400 block">
                            Tagihan Awal: Rp {Number(rec.total_amount || 0).toLocaleString('id-ID')}
                          </span>
                          <span className="font-extrabold text-amber-700">
                            Sisa: Rp {rec.sisa.toLocaleString('id-ID')}
                          </span>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* MODAL PEMBAYARAN CICILAN / PELUNASAN HUTANG (ROLE OWNER) */}
      {selectedDebtor && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 min-[375px]:p-4 z-50">
          <div className="bg-white rounded-3xl p-4 min-[375px]:p-5 sm:p-6 max-w-sm w-full space-y-4 shadow-xl border border-slate-200 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">Bayar Tagihan Bon</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pelanggan:{' '}
                  <strong className="text-slate-800">{selectedDebtor.customerName}</strong> •{' '}
                  <span className="text-blue-600 font-semibold">{selectedDebtor.outletName}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDebtor(null)}
                disabled={submitting}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {selectedDebtor.records.length > 1 && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Pilih Hutang yang Mau Dibayar
                </label>
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                  <button
                    type="button"
                    onClick={() => handleSelectTargetRecord('all')}
                    className={`w-full px-3 py-2 rounded-2xl border text-left text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                      targetRecordId === 'all'
                        ? 'bg-amber-50 border-amber-400 text-amber-950 font-bold'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span>Semua Hutang ({selectedDebtor.records.length} nota)</span>
                    <span className="font-extrabold text-amber-700 shrink-0">
                      Rp {selectedDebtor.totalRemaining.toLocaleString('id-ID')}
                    </span>
                  </button>

                  {selectedDebtor.records.map((rec) => {
                    const isPicked = targetRecordId === rec.id
                    return (
                      <button
                        key={rec.id}
                        type="button"
                        onClick={() => handleSelectTargetRecord(rec.id)}
                        className={`w-full px-3 py-2 rounded-2xl border text-left text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                          isPicked
                            ? 'bg-amber-50 border-amber-400 text-amber-950 font-bold'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-bold block truncate">
                            {rec.invoice_no}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {new Date(rec.created_at).toLocaleDateString('id-ID', {
                              day: '2-digit',
                              month: 'short',
                            })}
                          </span>
                        </div>
                        <span className="font-extrabold text-amber-700 shrink-0">
                          Rp {rec.sisa.toLocaleString('id-ID')}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="bg-amber-50 border border-amber-200/80 p-3.5 rounded-2xl flex justify-between items-center">
              <span className="text-xs font-semibold text-amber-900">
                {selectedTargetRecord
                  ? `Sisa Hutang (${selectedTargetRecord.invoice_no}):`
                  : 'Total Sisa Hutang:'}
              </span>
              <span className="text-base font-extrabold text-amber-700">
                Rp {activeTargetRemaining.toLocaleString('id-ID')}
              </span>
            </div>

            <form onSubmit={handleProcessDebtPayment} className="space-y-3.5">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-600">
                    Nominal Dibayar Sekarang (Rp) *
                  </label>
                  <button
                    type="button"
                    onClick={() => setPayAmountInput(String(activeTargetRemaining))}
                    className="text-[11px] font-bold text-blue-600 hover:underline cursor-pointer"
                  >
                    Bayar Lunas
                  </button>
                </div>
                <input
                  type="number"
                  min="1"
                  max={activeTargetRemaining}
                  required
                  placeholder="Contoh: 25000"
                  value={payAmountInput}
                  onChange={(e) => setPayAmountInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-blue-500"
                />
                {Number(payAmountInput) > 0 && Number(payAmountInput) < activeTargetRemaining && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Sisa hutang setelah cicilan ini:{' '}
                    <strong className="text-amber-700">
                      Rp {(activeTargetRemaining - Number(payAmountInput)).toLocaleString('id-ID')}
                    </strong>
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Metode Pembayaran Diterima
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'cash', label: 'Tunai', icon: Banknote },
                    { id: 'qris', label: 'QRIS', icon: QrCode },
                    { id: 'transfer', label: 'Transfer', icon: CreditCard },
                  ].map((m) => {
                    const Icon = m.icon
                    const active = settleMethod === m.id
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSettleMethod(m.id as 'cash' | 'qris' | 'transfer')}
                        className={`py-2 px-2 rounded-2xl border text-xs font-semibold flex flex-col items-center justify-center gap-1 transition cursor-pointer ${
                          active
                            ? 'bg-blue-600 text-white border-blue-500 shadow-2xs'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{m.label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl text-xs font-bold transition disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {submitting
                      ? 'Memproses...'
                      : Number(payAmountInput) === activeTargetRemaining
                      ? 'Konfirmasi Lunas'
                      : 'Simpan Cicilan'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDebtor(null)}
                  disabled={submitting}
                  className="px-4 py-2.5 bg-slate-100 text-slate-600 rounded-2xl text-xs font-semibold hover:bg-slate-200 transition cursor-pointer"
                >
                  Batal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
'use client'

import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import {
  Wallet,
  Search,
  CheckCircle2,
  AlertCircle,
  Clock,
  Landmark,
  X,
  Loader2,
  Banknote,
  CreditCard,
  AlertTriangle,
  History,
} from 'lucide-react'

interface PayablePO {
  id: string
  po_number: string
  supplier_id: string
  total_amount: number
  paid_amount: number
  payment_type: string | null
  payment_status: string | null
  due_date: string | null
  supplier_invoice_no: string | null
  created_at: string
  suppliers?: {
    code: string
    name: string
    bank_info?: string
    phone?: string
  } | null
  outlets?: { name: string } | null
}

interface PaymentLog {
  id: string
  amount: number
  payment_method: string
  payment_date: string
  reference_no: string | null
  notes: string | null
}

export default function SupplierPayablesPage() {
  const [payables, setPayables] = useState<PayablePO[]>([])
  const [companyId, setCompanyId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [filterTab, setFilterTab] = useState<'UNPAID' | 'PAID' | 'ALL'>('UNPAID')
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  )

  // Modal Bayar / Cicil Utang
  const [payingPO, setPayingPO] = useState<PayablePO | null>(null)
  const [paymentHistory, setPaymentHistory] = useState<PaymentLog[]>([])
  const [payAmount, setPayAmount] = useState('')
  const [payMethod, setPayMethod] = useState<'transfer' | 'cash'>('transfer')
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [referenceNo, setReferenceNo] = useState('')
  const [payNotes, setPayNotes] = useState('')
  const [savingPay, setSavingPay] = useState(false)

  const showFeedback = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message })
    setTimeout(() => {
      setFeedback((prev) => (prev?.message === message ? null : prev))
    }, 5000)
  }

  const getCompanyId = useCallback(async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession()
    if (!session) throw new Error('Sesi login tidak ditemukan.')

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
    throw new Error('Company ID tidak ditemukan.')
  }, [])

  const fetchPayables = useCallback(async () => {
    try {
      setLoading(true)
      const myCompanyId = await getCompanyId()
      setCompanyId(myCompanyId)

      const { data, error } = await supabase
        .from('purchase_orders')
        .select('*, suppliers(code, name, bank_info, phone), outlets(name)')
        .eq('company_id', myCompanyId)
        .order('due_date', { ascending: true, nullsFirst: false })

      if (error) throw error
      setPayables((data as PayablePO[]) || [])
    } catch (err: any) {
      showFeedback('error', err.message || 'Gagal memuat data utang supplier.')
    } finally {
      setLoading(false)
    }
  }, [getCompanyId])

  useEffect(() => {
    fetchPayables()
  }, [fetchPayables])

  const openPayModal = async (po: PayablePO) => {
    setPayingPO(po)
    const remaining = Math.max(0, Number(po.total_amount || 0) - Number(po.paid_amount || 0))
    setPayAmount(String(remaining))
    setPayMethod('transfer')
    setPayDate(new Date().toISOString().slice(0, 10))
    setReferenceNo('')
    setPayNotes('')

    const activeCompanyId = companyId || (await getCompanyId())
    const { data: logs } = await supabase
      .from('supplier_payments')
      .select('*')
      .eq('company_id', activeCompanyId)
      .eq('purchase_order_id', po.id)
      .order('created_at', { ascending: false })

    setPaymentHistory((logs as PaymentLog[]) || [])
  }

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!payingPO) return

    const remaining = Math.max(
      0,
      Number(payingPO.total_amount || 0) - Number(payingPO.paid_amount || 0)
    )
    const nominal = Math.max(0, Number(payAmount) || 0)

    if (nominal <= 0) {
      showFeedback('error', 'Nominal pembayaran harus lebih dari Rp 0.')
      return
    }
    if (nominal > remaining) {
      showFeedback('error', 'Nominal pembayaran tidak boleh melebihi sisa utang.')
      return
    }

    setSavingPay(true)
    try {
      const activeCompanyId = companyId || (await getCompanyId())
      const newPaidTotal = Number(payingPO.paid_amount || 0) + nominal
      const isNowPaid = newPaidTotal >= Number(payingPO.total_amount || 0)

      const { error: logErr } = await supabase.from('supplier_payments').insert([
        {
          company_id: activeCompanyId,
          purchase_order_id: payingPO.id,
          supplier_id: payingPO.supplier_id,
          amount: nominal,
          payment_method: payMethod,
          payment_date: payDate,
          reference_no: referenceNo.trim() || null,
          notes: payNotes.trim() || null,
        },
      ])
      if (logErr) throw logErr

      const { error: poErr } = await supabase
        .from('purchase_orders')
        .update({
          paid_amount: newPaidTotal,
          payment_status: isNowPaid ? 'paid' : 'partial',
        })
        .eq('id', payingPO.id)
        .eq('company_id', activeCompanyId)
      if (poErr) throw poErr

      showFeedback(
        'success',
        isNowPaid
          ? `Utang PO ${payingPO.po_number} ke ${payingPO.suppliers?.name || 'Supplier'} resmi LUNAS!`
          : `Cicilan Rp ${nominal.toLocaleString('id-ID')} untuk ${payingPO.po_number} berhasil dicatat!`
      )
      setPayingPO(null)
      fetchPayables()
    } catch (err: any) {
      showFeedback('error', `Gagal menyimpan pembayaran: ${err.message}`)
    } finally {
      setSavingPay(false)
    }
  }

  const todayStr = new Date().toISOString().slice(0, 10)
  const totalOutstanding = payables.reduce(
    (sum, po) => sum + Math.max(0, Number(po.total_amount || 0) - Number(po.paid_amount || 0)),
    0
  )
  const totalOverdue = payables.reduce((sum, po) => {
    const rem = Math.max(0, Number(po.total_amount || 0) - Number(po.paid_amount || 0))
    if (rem > 0 && po.due_date && po.due_date <= todayStr) return sum + rem
    return sum
  }, 0)
  const totalPaidAll = payables.reduce((sum, po) => sum + Number(po.paid_amount || 0), 0)

  const filteredList = payables.filter((po) => {
    const rem = Math.max(0, Number(po.total_amount || 0) - Number(po.paid_amount || 0))
    if (filterTab === 'UNPAID' && rem <= 0) return false
    if (filterTab === 'PAID' && rem > 0) return false

    const q = searchQuery.toLowerCase()
    return (
      (po.po_number || '').toLowerCase().includes(q) ||
      (po.suppliers?.name || '').toLowerCase().includes(q) ||
      (po.supplier_invoice_no || '').toLowerCase().includes(q)
    )
  })

  return (
    <div className="p-3 min-[375px]:p-4 sm:p-6 lg:p-8 pb-24 md:pb-8 max-w-7xl mx-auto space-y-5 sm:space-y-6">
      {/* HEADER */}
      <div>
        <h1 className="text-lg min-[375px]:text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <Wallet className="w-5 h-5 sm:w-6 sm:h-6 text-rose-600 shrink-0" />
          <span>Utang Toko ke Supplier</span>
        </h1>
        <p className="text-[11px] sm:text-xs text-slate-500 mt-1">
          Pantau tagihan pembelian tempo, tanggal jatuh tempo faktur distributor, dan catat cicilan atau pelunasan utang toko.
        </p>
      </div>

      {/* KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white border border-rose-200/80 rounded-3xl p-4 sm:p-5 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500 uppercase">Total Sisa Utang Toko</p>
          <p className="text-xl sm:text-2xl font-black text-rose-600 mt-1">
            Rp {totalOutstanding.toLocaleString('id-ID')}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Kewajiban pembayaran ke seluruh vendor</p>
        </div>

        <div className="bg-white border border-amber-200/80 rounded-3xl p-4 sm:p-5 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500 uppercase flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
            <span>Jatuh Tempo / Lewat Tempo</span>
          </p>
          <p className="text-xl sm:text-2xl font-black text-amber-600 mt-1">
            Rp {totalOverdue.toLocaleString('id-ID')}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Prioritas segera dibayar hari ini</p>
        </div>

        <div className="bg-white border border-emerald-200/80 rounded-3xl p-4 sm:p-5 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500 uppercase">Total Sudah Dibayar</p>
          <p className="text-xl sm:text-2xl font-black text-emerald-600 mt-1">
            Rp {totalPaidAll.toLocaleString('id-ID')}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Akumulasi pembayaran PO supplier</p>
        </div>
      </div>

      {/* FEEDBACK */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3.5 rounded-3xl border text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* FILTER & SEARCH */}
      <div className="bg-white border border-slate-200/80 p-3.5 sm:p-4 rounded-3xl shadow-sm flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Cari No. PO, No. Faktur Supplier, atau Nama Vendor..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-500"
          />
        </div>

        <div className="flex items-center gap-1.5">
          {[
            { id: 'UNPAID', label: 'Belum Lunas' },
            { id: 'PAID', label: 'Sudah Lunas' },
            { id: 'ALL', label: 'Semua' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterTab(tab.id as any)}
              className={`px-3.5 py-2 rounded-2xl text-xs font-bold transition cursor-pointer ${
                filterTab === tab.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* TABEL UTANG SUPPLIER */}
      <div className="bg-white border border-slate-200/80 rounded-3xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-14 bg-slate-100 rounded-2xl" />
            ))}
          </div>
        ) : filteredList.length === 0 ? (
          <div className="py-16 px-4 text-center space-y-1.5">
            <CheckCircle2 className="w-9 h-9 text-emerald-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-700">
              Tidak ada tagihan utang di kategori ini
            </p>
            <p className="text-xs text-slate-400">
              Semua pembelian tempo dari supplier sudah tercatat rapi.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-bold text-slate-500 uppercase">
                  <th className="py-3.5 px-4">No. PO / Faktur</th>
                  <th className="py-3.5 px-4">Supplier &amp; Rekening</th>
                  <th className="py-3.5 px-4">Jatuh Tempo</th>
                  <th className="py-3.5 px-4 text-right">Total Tagihan</th>
                  <th className="py-3.5 px-4 text-right">Sudah Dibayar</th>
                  <th className="py-3.5 px-4 text-right">Sisa Utang</th>
                  <th className="py-3.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredList.map((po) => {
                  const total = Number(po.total_amount || 0)
                  const paid = Number(po.paid_amount || 0)
                  const remaining = Math.max(0, total - paid)
                  const isOverdue = remaining > 0 && po.due_date && po.due_date <= todayStr

                  return (
                    <tr key={po.id} className="hover:bg-slate-50/80 transition">
                      <td className="py-3.5 px-4">
                        <p className="font-bold text-slate-900">{po.po_number}</p>
                        <p className="text-[10px] text-slate-400">
                          {po.outlets?.name || '-'}
                          {po.supplier_invoice_no ? ` • SJ: ${po.supplier_invoice_no}` : ''}
                        </p>
                      </td>

                      <td className="py-3.5 px-4">
                        <p className="font-bold text-slate-800">{po.suppliers?.name || '-'}</p>
                        {po.suppliers?.bank_info && (
                          <p className="text-[10px] text-indigo-600 font-medium inline-flex items-center gap-1">
                            <Landmark className="w-3 h-3" />
                            <span>{po.suppliers.bank_info}</span>
                          </p>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {po.due_date ? (
                          <span
                            className={`px-2.5 py-0.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 ${
                              isOverdue
                                ? 'bg-rose-100 text-rose-700'
                                : remaining > 0
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            <Clock className="w-3 h-3" />
                            <span>{new Date(po.due_date).toLocaleDateString('id-ID')}</span>
                          </span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right font-semibold text-slate-700 whitespace-nowrap">
                        Rp {total.toLocaleString('id-ID')}
                      </td>

                      <td className="py-3.5 px-4 text-right font-semibold text-emerald-600 whitespace-nowrap">
                        Rp {paid.toLocaleString('id-ID')}
                      </td>

                      <td className="py-3.5 px-4 text-right font-extrabold text-rose-600 whitespace-nowrap">
                        Rp {remaining.toLocaleString('id-ID')}
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {remaining > 0 ? (
                          <button
                            type="button"
                            onClick={() => openPayModal(po)}
                            className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-[11px] font-bold transition shadow-xs cursor-pointer"
                          >
                            Bayar / Cicil
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openPayModal(po)}
                            className="px-3 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl text-[11px] font-bold cursor-pointer"
                          >
                            Lunas (Lihat Riwayat)
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODAL BAYAR / CICIL UTANG SUPPLIER */}
      {payingPO && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl p-5 sm:p-6 max-w-lg w-full space-y-4 shadow-2xl border border-slate-200 max-h-[92dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Pembayaran Utang ke Supplier</h3>
                <p className="text-[11px] text-slate-500">
                  {payingPO.po_number} • {payingPO.suppliers?.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayingPO(null)}
                className="text-slate-400 hover:text-slate-700 p-1.5 rounded-xl cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {payingPO.suppliers?.bank_info && (
              <div className="bg-indigo-50 border border-indigo-200 px-3.5 py-2.5 rounded-2xl text-xs text-indigo-800 flex items-center gap-2">
                <Landmark className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>
                  Rekening Tujuan: <strong>{payingPO.suppliers.bank_info}</strong>
                </span>
              </div>
            )}

            {Number(payingPO.total_amount) - Number(payingPO.paid_amount) > 0 && (
              <form onSubmit={handleSubmitPayment} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nominal Dibayar (Rp) *
                    </label>
                    <input
                      type="number"
                      min="1"
                      max={Number(payingPO.total_amount) - Number(payingPO.paid_amount)}
                      required
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Tanggal Bayar *
                    </label>
                    <input
                      type="date"
                      required
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Metode Pembayaran
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPayMethod('transfer')}
                        className={`py-2 px-2 rounded-2xl text-xs font-bold border flex items-center justify-center gap-1 cursor-pointer ${
                          payMethod === 'transfer'
                            ? 'bg-blue-600 text-white border-blue-500'
                            : 'bg-slate-50 text-slate-600 border-slate-200'
                        }`}
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        <span>Transfer</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPayMethod('cash')}
                        className={`py-2 px-2 rounded-2xl text-xs font-bold border flex items-center justify-center gap-1 cursor-pointer ${
                          payMethod === 'cash'
                            ? 'bg-emerald-600 text-white border-emerald-500'
                            : 'bg-slate-50 text-slate-600 border-slate-200'
                        }`}
                      >
                        <Banknote className="w-3.5 h-3.5" />
                        <span>Cash</span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      No. Bukti Transfer / Ref
                    </label>
                    <input
                      type="text"
                      placeholder="Opsional"
                      value={referenceNo}
                      onChange={(e) => setReferenceNo(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Catatan Pembayaran
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: Pelunasan faktur bulan ini"
                    value={payNotes}
                    onChange={(e) => setPayNotes(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingPay}
                  className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-2xl text-xs font-bold shadow-md transition inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {savingPay && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{savingPay ? 'Menyimpan...' : 'Simpan Pembayaran Utang'}</span>
                </button>
              </form>
            )}

            {/* Riwayat Cicilan */}
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <p className="text-[11px] font-bold text-slate-600 uppercase flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-slate-400" />
                <span>Riwayat Pembayaran PO Ini</span>
              </p>
              {paymentHistory.length === 0 ? (
                <p className="text-xs text-slate-400 italic">Belum ada riwayat pembayaran.</p>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {paymentHistory.map((log) => (
                    <div
                      key={log.id}
                      className="p-2.5 bg-slate-50 border border-slate-200/70 rounded-2xl flex items-center justify-between text-xs"
                    >
                      <div>
                        <p className="font-bold text-emerald-700">
                          Rp {Number(log.amount).toLocaleString('id-ID')}{' '}
                          <span className="uppercase text-[10px] text-slate-500">
                            ({log.payment_method})
                          </span>
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {new Date(log.payment_date).toLocaleDateString('id-ID')}
                          {log.reference_no ? ` • Ref: ${log.reference_no}` : ''}
                          {log.notes ? ` • ${log.notes}` : ''}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
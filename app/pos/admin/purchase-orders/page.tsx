'use client'

import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import SearchableSelect, { SelectOption } from '@/components/SearchableSelect'
import {
  FileText,
  Plus,
  Search,
  Building2,
  Truck,
  Calendar,
  CheckCircle2,
  Clock,
  X,
  Loader2,
  Trash2,
  AlertCircle,
  Box,
  Banknote,
  CreditCard,
  PackageCheck,
  Printer,
} from 'lucide-react'

interface Supplier {
  id: string
  code?: string
  name: string
  contact_person?: string
  phone?: string
  bank_info?: string
  payment_terms?: string
  credit_days?: number
}

interface Outlet {
  id: string
  name: string
}

interface Product {
  id: string
  name: string
  sku: string
  unit: string
  cost_price?: number
}

interface POItemInput {
  product_id: string
  purchase_unit: 'unit' | 'dus'
  pack_qty: number
  conversion_rate: number
  pack_price: number
}

interface PurchaseOrder {
  id: string
  po_number: string
  supplier_id: string
  outlet_id: string
  status: string
  total_amount: number
  paid_amount?: number
  payment_type?: string
  payment_status?: string
  due_date?: string | null
  supplier_invoice_no?: string | null
  notes?: string | null
  created_at: string
  suppliers: {
    name: string
    contact_person?: string
    phone?: string
    bank_info?: string
  } | null
  outlets: { name: string } | null
  po_items?: {
    id: string
    product_id: string
    quantity: number
    unit_cost: number
    subtotal?: number
    purchase_unit?: string
    pack_qty?: number
    conversion_rate?: number
    products?: { name: string; sku: string; unit: string } | null
  }[]
}

function addDaysToToday(days: number) {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}

export default function PurchaseOrdersPage() {
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([])
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [outlets, setOutlets] = useState<Outlet[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [companyId, setCompanyId] = useState<string | null>(null)

  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ordered' | 'received'>('ALL')
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  )

  // Form State PO Baru
  const [selectedSupplier, setSelectedSupplier] = useState('')
  const [selectedOutlet, setSelectedOutlet] = useState('')
  const [paymentType, setPaymentType] = useState<'cash' | 'transfer' | 'tempo'>('tempo')
  const [dueDate, setDueDate] = useState(addDaysToToday(30))
  const [downPayment, setDownPayment] = useState('')
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState('')
  const [autoUpdateHPP, setAutoUpdateHPP] = useState(true)
  const [poNotes, setPoNotes] = useState('')
  const [poItems, setPoItems] = useState<POItemInput[]>([
    { product_id: '', purchase_unit: 'dus', pack_qty: 1, conversion_rate: 12, pack_price: 0 },
  ])

  // Modal Detail / Cetak & Terima Barang
  const [viewingPO, setViewingPO] = useState<PurchaseOrder | null>(null)
  const [receivingId, setReceivingId] = useState<string | null>(null)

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

  const fetchPurchaseOrders = useCallback(async (activeCompanyId: string) => {
    const { data, error } = await supabase
      .from('purchase_orders')
      .select(`
        id,
        po_number,
        supplier_id,
        outlet_id,
        status,
        total_amount,
        paid_amount,
        payment_type,
        payment_status,
        due_date,
        supplier_invoice_no,
        notes,
        created_at,
        suppliers (name, contact_person, phone, bank_info),
        outlets (name),
        po_items (
          id,
          product_id,
          quantity,
          unit_cost,
          subtotal,
          purchase_unit,
          pack_qty,
          conversion_rate,
          products (name, sku, unit)
        )
      `)
      .eq('company_id', activeCompanyId)
      .order('created_at', { ascending: false })

    if (!error && data) setPurchaseOrders(data as unknown as PurchaseOrder[])
  }, [])

  const initData = useCallback(async () => {
    setLoading(true)
    try {
      const activeCompanyId = await getCompanyId()
      setCompanyId(activeCompanyId)

      if (!activeCompanyId) {
        setPurchaseOrders([])
        setSuppliers([])
        setOutlets([])
        setProducts([])
        return
      }

      const [, supRes, outRes, prodRes] = await Promise.all([
        fetchPurchaseOrders(activeCompanyId),
        supabase
          .from('suppliers')
          .select('id, code, name, contact_person, phone, bank_info, payment_terms, credit_days')
          .eq('company_id', activeCompanyId)
          .order('name'),
        supabase
          .from('outlets')
          .select('id, name')
          .eq('company_id', activeCompanyId)
          .order('name'),
        supabase
          .from('products')
          .select('id, name, sku, unit, cost_price')
          .eq('company_id', activeCompanyId)
          .order('name'),
      ])

      if (supRes.data) setSuppliers(supRes.data)
      if (outRes.data) setOutlets(outRes.data)
      if (prodRes.data) setProducts(prodRes.data)
    } catch (err) {
      console.error('Error init PO page:', err)
    } finally {
      setLoading(false)
    }
  }, [fetchPurchaseOrders, getCompanyId])

  useEffect(() => {
    initData()
  }, [initData])

  const handleSelectSupplier = (supId: string) => {
    setSelectedSupplier(supId)
    const sup = suppliers.find((s) => s.id === supId)
    if (sup) {
      if (sup.payment_terms === 'tempo') {
        setPaymentType('tempo')
        setDueDate(addDaysToToday(sup.credit_days || 30))
      } else {
        setPaymentType('transfer')
      }
    }
  }

  const handleAddItemRow = () => {
    setPoItems((prev) => [
      ...prev,
      { product_id: '', purchase_unit: 'dus', pack_qty: 1, conversion_rate: 12, pack_price: 0 },
    ])
  }

  const handleRemoveItemRow = (index: number) => {
    if (poItems.length === 1) return
    setPoItems((prev) => prev.filter((_, i) => i !== index))
  }

  const handleItemChange = (index: number, patch: Partial<POItemInput>) => {
    setPoItems((prev) => {
      const updated = [...prev]
      const current = { ...updated[index], ...patch }

      if (patch.product_id) {
        const selectedProd = products.find((p) => p.id === patch.product_id)
        const baseCost = Number(selectedProd?.cost_price || 0)
        if (baseCost > 0) {
          current.pack_price =
            current.purchase_unit === 'dus' ? baseCost * current.conversion_rate : baseCost
        }
      }

      if (patch.purchase_unit) {
        const selectedProd = products.find((p) => p.id === current.product_id)
        const baseCost = Number(selectedProd?.cost_price || 0)
        if (patch.purchase_unit === 'unit') {
          current.conversion_rate = 1
          if (baseCost > 0) current.pack_price = baseCost
        } else {
          current.conversion_rate = current.conversion_rate > 1 ? current.conversion_rate : 12
          if (baseCost > 0) current.pack_price = baseCost * current.conversion_rate
        }
      }

      if (patch.conversion_rate !== undefined && current.purchase_unit === 'dus') {
        const selectedProd = products.find((p) => p.id === current.product_id)
        const baseCost = Number(selectedProd?.cost_price || 0)
        if (baseCost > 0 && patch.conversion_rate > 0) {
          current.pack_price = baseCost * patch.conversion_rate
        }
      }

      updated[index] = current
      return updated
    })
  }

  const calculateTotal = () => {
    return poItems.reduce(
      (sum, item) => sum + Number(item.pack_qty || 0) * Number(item.pack_price || 0),
      0
    )
  }

  const resetForm = () => {
    setSelectedSupplier('')
    setSelectedOutlet('')
    setPaymentType('tempo')
    setDueDate(addDaysToToday(30))
    setDownPayment('')
    setSupplierInvoiceNo('')
    setPoNotes('')
    setPoItems([
      { product_id: '', purchase_unit: 'dus', pack_qty: 1, conversion_rate: 12, pack_price: 0 },
    ])
  }

  const handleSubmitPO = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedSupplier || !selectedOutlet) {
      showFeedback('error', 'Pilih Supplier dan Cabang Tujuan terlebih dahulu.')
      return
    }

    if (poItems.some((item) => !item.product_id || Number(item.pack_qty) <= 0)) {
      showFeedback('error', 'Pastikan semua item produk telah dipilih dan jumlahnya lebih dari 0.')
      return
    }

    setIsSubmitting(true)
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      const activeCompanyId = companyId || (await getCompanyId())
      if (!activeCompanyId) throw new Error('Company ID tidak ditemukan.')

      const now = new Date()
      const poNumber = `PO-${now.getFullYear()}${(now.getMonth() + 1)
        .toString()
        .padStart(2, '0')}-${Math.floor(1000 + Math.random() * 9000)}`
      const totalAmount = calculateTotal()

      const isTempo = paymentType === 'tempo'
      const dpNumeric = isTempo
        ? Math.min(totalAmount, Math.max(0, Number(downPayment) || 0))
        : totalAmount
      const payStatus = dpNumeric >= totalAmount ? 'paid' : dpNumeric > 0 ? 'partial' : 'unpaid'

      const { data: poData, error: poError } = await supabase
        .from('purchase_orders')
        .insert([
          {
            company_id: activeCompanyId,
            po_number: poNumber,
            supplier_id: selectedSupplier,
            outlet_id: selectedOutlet,
            status: 'ordered',
            total_amount: totalAmount,
            paid_amount: dpNumeric,
            payment_type: paymentType,
            payment_status: payStatus,
            due_date: isTempo ? dueDate : null,
            supplier_invoice_no: supplierInvoiceNo.trim() || null,
            notes: poNotes.trim(),
            created_by: session?.user.id,
          },
        ])
        .select('id')
        .single()

      if (poError || !poData) throw poError || new Error('Gagal menyimpan dokumen PO.')

      const itemsToInsert = poItems.map((item) => {
        const effectiveConv =
          item.purchase_unit === 'dus' ? Math.max(1, Number(item.conversion_rate) || 1) : 1
        const totalBaseQty = Math.round(Number(item.pack_qty) * effectiveConv)
        const subtotal = Number(item.pack_qty) * Number(item.pack_price)
        const unitBaseCost = totalBaseQty > 0 ? Math.round(subtotal / totalBaseQty) : 0

        return {
          po_id: poData.id,
          product_id: item.product_id,
          quantity: totalBaseQty,
          unit_cost: unitBaseCost,
          subtotal,
          purchase_unit: item.purchase_unit,
          pack_qty: Number(item.pack_qty),
          conversion_rate: effectiveConv,
          pack_price: Number(item.pack_price),
        }
      })

      const { error: itemsError } = await supabase.from('po_items').insert(itemsToInsert)
      if (itemsError) throw itemsError

      if (dpNumeric > 0) {
        await supabase.from('supplier_payments').insert([
          {
            company_id: activeCompanyId,
            purchase_order_id: poData.id,
            supplier_id: selectedSupplier,
            amount: dpNumeric,
            payment_method: paymentType === 'cash' ? 'cash' : 'transfer',
            payment_date: new Date().toISOString().slice(0, 10),
            notes: isTempo ? 'Uang Muka (DP) saat terbit PO' : 'Pembayaran Lunas saat terbit PO',
          },
        ])
      }

      if (autoUpdateHPP) {
        for (const item of itemsToInsert) {
          if (item.unit_cost > 0) {
            await supabase
              .from('products')
              .update({ cost_price: item.unit_cost })
              .eq('id', item.product_id)
              .eq('company_id', activeCompanyId)
          }
        }
      }

      showFeedback(
        'success',
        `Dokumen ${poNumber} berhasil diterbitkan! Klik "Terima Barang" saat barang tiba di gudang.`
      )
      setIsModalOpen(false)
      resetForm()
      fetchPurchaseOrders(activeCompanyId)
    } catch (err: any) {
      showFeedback('error', `Gagal membuat PO: ${err.message || 'Terjadi kesalahan'}`)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleReceiveGoods = async (po: PurchaseOrder) => {
    if (po.status === 'received') return
    setReceivingId(po.id)
    try {
      const activeCompanyId = companyId || (await getCompanyId())
      const items = po.po_items || []

      for (const item of items) {
        const { data: existingStock } = await supabase
          .from('outlet_stocks')
          .select('id, stock')
          .eq('outlet_id', po.outlet_id)
          .eq('product_id', item.product_id)
          .maybeSingle()

        if (existingStock) {
          const nextStock = Number(
            (Number(existingStock.stock || 0) + Number(item.quantity)).toFixed(4)
          )
          await supabase
            .from('outlet_stocks')
            .update({ stock: nextStock, updated_at: new Date().toISOString() })
            .eq('id', existingStock.id)
        } else {
          await supabase.from('outlet_stocks').insert([
            {
              outlet_id: po.outlet_id,
              product_id: item.product_id,
              stock: Number(item.quantity),
              retail_variants: [],
              min_stock: 3,
            },
          ])
        }
      }

      const updateQuery = supabase
        .from('purchase_orders')
        .update({ status: 'received' })
        .eq('id', po.id)

      const { error } = activeCompanyId
        ? await updateQuery.eq('company_id', activeCompanyId)
        : await updateQuery

      if (error) throw error

      showFeedback(
        'success',
        `Barang dari ${po.po_number} berhasil diterima & stok cabang ${po.outlets?.name || ''} otomatis bertambah!`
      )
      setViewingPO(null)
      if (activeCompanyId) fetchPurchaseOrders(activeCompanyId)
    } catch (err: any) {
      showFeedback('error', `Gagal memproses penerimaan barang: ${err.message}`)
    } finally {
      setReceivingId(null)
    }
  }

  const supplierOptions: SelectOption[] = suppliers.map((s) => ({
    value: s.id,
    badge: s.code,
    label: s.name,
    sublabel: `${s.payment_terms === 'tempo' ? `Tempo ${s.credit_days || 30} Hari` : 'Cash/Lunas'}${
      s.contact_person ? ` • PIC: ${s.contact_person}` : ''
    }`,
  }))

  const outletOptions: SelectOption[] = outlets.map((o) => ({
    value: o.id,
    label: o.name,
  }))

  const productOptions: SelectOption[] = products.map((p) => ({
    value: p.id,
    badge: p.sku,
    label: p.name,
    sublabel: `Satuan Stok: ${p.unit} • HPP: Rp ${Number(p.cost_price || 0).toLocaleString('id-ID')}`,
  }))

  const filteredPOs = purchaseOrders.filter((po) => {
    const matchesStatus =
      statusFilter === 'ALL' ||
      (statusFilter === 'received' ? po.status === 'received' : po.status !== 'received')
    const q = searchQuery.toLowerCase()
    const matchesQuery =
      (po.po_number || '').toLowerCase().includes(q) ||
      (po.suppliers?.name || '').toLowerCase().includes(q) ||
      (po.outlets?.name || '').toLowerCase().includes(q) ||
      (po.supplier_invoice_no || '').toLowerCase().includes(q)
    return matchesStatus && matchesQuery
  })

  return (
    <div className="p-3 min-[375px]:p-4 sm:p-6 lg:p-8 pb-24 md:pb-8 max-w-7xl mx-auto space-y-5 sm:space-y-7">
      {/* PAGE HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg min-[375px]:text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <FileText className="w-5 h-5 sm:w-6 sm:h-6 text-blue-600 shrink-0" />
            <span>Purchase Order (PO)</span>
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-1">
            Buat &amp; pantau dokumen pemesanan stok per Dus atau satuan ecer ke Supplier untuk setiap cabang.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="w-full sm:w-auto px-4 py-2.5 bg-blue-600 hover:bg-blue-500 active:scale-[0.99] text-white font-semibold text-xs rounded-2xl transition inline-flex items-center justify-center gap-1.5 shadow-md shadow-blue-600/20 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Buat PO Baru</span>
        </button>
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

      {/* SEARCH & STATUS FILTER BAR */}
      <div className="bg-white border border-slate-200/80 rounded-3xl p-3.5 sm:p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-col min-[480px]:flex-row gap-2.5 flex-1">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Cari No. PO, No. Faktur, Supplier, atau Cabang..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 transition"
            />
          </div>

          <select
            aria-label="Filter Status PO"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ordered' | 'received')}
            className="bg-slate-50 border border-slate-200 rounded-2xl px-3.5 py-2.5 text-xs font-semibold text-slate-700 focus:outline-none focus:bg-white focus:border-blue-500 transition cursor-pointer"
          >
            <option value="ALL">Semua Status</option>
            <option value="ordered">Dikirim ke Gudang</option>
            <option value="received">Selesai (Diterima)</option>
          </select>
        </div>

        <div className="text-[11px] font-semibold text-slate-500 shrink-0">
          Total: <span className="text-blue-600 font-bold">{filteredPOs.length}</span> dokumen
        </div>
      </div>

      {/* DAFTAR DOKUMEN PO */}
      <div className="bg-white border border-slate-200/80 rounded-3xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-5 space-y-3 animate-pulse">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-16 bg-slate-100 rounded-2xl" />
            ))}
          </div>
        ) : filteredPOs.length === 0 ? (
          <div className="py-14 px-4 text-center space-y-1.5">
            <FileText className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs sm:text-sm font-semibold text-slate-600">
              {purchaseOrders.length === 0
                ? 'Belum ada dokumen Purchase Order'
                : 'Dokumen PO tidak ditemukan'}
            </p>
            <p className="text-[11px] text-slate-400">
              {purchaseOrders.length === 0
                ? 'Klik tombol "Buat PO Baru" untuk memesan barang dari Supplier.'
                : 'Coba ubah kata kunci pencarian atau filter status.'}
            </p>
          </div>
        ) : (
          <>
            {/* MOBILE CARD LIST */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredPOs.map((po) => {
                const remainingDebt = Math.max(
                  0,
                  Number(po.total_amount || 0) - Number(po.paid_amount || 0)
                )
                return (
                  <div key={po.id} className="p-3.5 min-[375px]:p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setViewingPO(po)}
                        className="font-mono text-xs font-bold text-slate-900 hover:text-blue-600 flex items-center gap-1.5 truncate cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <span className="truncate">{po.po_number}</span>
                      </button>

                      {po.status === 'received' ? (
                        <span className="px-2.5 py-0.5 bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold rounded-xl inline-flex items-center gap-1 shrink-0">
                          <CheckCircle2 className="w-3 h-3" /> Selesai
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-bold rounded-xl inline-flex items-center gap-1 shrink-0">
                          <Clock className="w-3 h-3" /> Proses Gudang
                        </span>
                      )}
                    </div>

                    <div className="space-y-1 text-[11px] text-slate-600">
                      <p className="flex items-center gap-1.5 truncate">
                        <Truck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="font-medium truncate">
                          {po.suppliers?.name || 'Vendor Luar'}
                        </span>
                      </p>
                      <p className="flex items-center gap-1.5 truncate">
                        <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{po.outlets?.name || 'Gudang Utama'}</span>
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                      <div>
                        <span className="font-extrabold text-xs sm:text-sm text-blue-600 block">
                          Rp {Number(po.total_amount || 0).toLocaleString('id-ID')}
                        </span>
                        {remainingDebt > 0 ? (
                          <span className="text-[10px] font-bold text-rose-600">
                            Utang: Rp {remainingDebt.toLocaleString('id-ID')}
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold text-emerald-600">Lunas</span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {po.status !== 'received' && (
                          <button
                            type="button"
                            disabled={receivingId === po.id}
                            onClick={() => handleReceiveGoods(po)}
                            className="px-2.5 py-1.5 bg-emerald-600 text-white rounded-xl text-[10px] font-bold cursor-pointer"
                          >
                            Terima
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setViewingPO(po)}
                          className="px-2.5 py-1.5 bg-slate-100 text-slate-700 rounded-xl text-[10px] font-semibold cursor-pointer"
                        >
                          Detail
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* DESKTOP TABLE */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold text-slate-500 uppercase">
                    <th className="py-3.5 px-4">No. PO</th>
                    <th className="py-3.5 px-4">Supplier / Vendor</th>
                    <th className="py-3.5 px-4">Cabang Tujuan</th>
                    <th className="py-3.5 px-4 text-right">Total Biaya</th>
                    <th className="py-3.5 px-4">Pembayaran</th>
                    <th className="py-3.5 px-4">Status PO</th>
                    <th className="py-3.5 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700 text-xs">
                  {filteredPOs.map((po) => {
                    const remainingDebt = Math.max(
                      0,
                      Number(po.total_amount || 0) - Number(po.paid_amount || 0)
                    )
                    return (
                      <tr key={po.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setViewingPO(po)}
                            className="font-mono font-bold text-slate-900 hover:text-blue-600 inline-flex items-center gap-2 cursor-pointer"
                          >
                            <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                            <span>{po.po_number}</span>
                          </button>
                          <div className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            <span>
                              {new Date(po.created_at).toLocaleDateString('id-ID', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </span>
                            {po.supplier_invoice_no && <span>• SJ: {po.supplier_invoice_no}</span>}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-medium text-slate-800 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5">
                            <Truck className="w-3.5 h-3.5 text-slate-400" />
                            {po.suppliers?.name || 'Vendor Luar'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-slate-400" />
                            {po.outlets?.name || 'Gudang Utama'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-bold text-blue-600 whitespace-nowrap">
                          Rp {Number(po.total_amount || 0).toLocaleString('id-ID')}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {po.payment_status === 'paid' || remainingDebt <= 0 ? (
                            <span className="px-2.5 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl text-[10px] font-bold">
                              Lunas ({(po.payment_type || 'cash').toUpperCase()})
                            </span>
                          ) : (
                            <div>
                              <span className="px-2.5 py-0.5 bg-rose-50 text-rose-700 border border-rose-200 rounded-xl text-[10px] font-bold">
                                Utang: Rp {remainingDebt.toLocaleString('id-ID')}
                              </span>
                              {po.due_date && (
                                <p className="text-[10px] text-slate-400 mt-0.5">
                                  Tempo: {new Date(po.due_date).toLocaleDateString('id-ID')}
                                </p>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {po.status === 'received' ? (
                            <span className="px-2.5 py-1 bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold rounded-xl inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" /> Selesai (Diterima)
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 bg-amber-50 border border-amber-200 text-amber-700 text-[11px] font-bold rounded-xl inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" /> Dikirim ke Gudang
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-1.5">
                          {po.status !== 'received' && (
                            <button
                              type="button"
                              disabled={receivingId === po.id}
                              onClick={() => handleReceiveGoods(po)}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-[11px] font-bold inline-flex items-center gap-1 transition disabled:opacity-50 cursor-pointer"
                            >
                              {receivingId === po.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <PackageCheck className="w-3 h-3" />
                              )}
                              <span>Terima Barang</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setViewingPO(po)}
                            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-[11px] font-semibold transition cursor-pointer"
                          >
                            Detail / Cetak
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

      {/* MODAL FORM BUAT PO BARU */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 min-[375px]:p-4">
          <div className="bg-white border border-slate-200 p-4 min-[375px]:p-5 sm:p-6 rounded-3xl w-full max-w-4xl shadow-2xl space-y-4 max-h-[92dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                <FileText className="w-4 h-4 sm:w-5 sm:h-5 text-blue-600 shrink-0" />
                <span>Buat Purchase Order (PO) Baru</span>
              </h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-100 transition cursor-pointer"
                aria-label="Tutup modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitPO} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Pilih Vendor Supplier *
                  </label>
                  <SearchableSelect
                    options={supplierOptions}
                    value={selectedSupplier}
                    onChange={handleSelectSupplier}
                    placeholder="-- Pilih Supplier --"
                    searchPlaceholder="Ketik nama PT atau kode SUP..."
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Cabang / Gudang Tujuan *
                  </label>
                  <SearchableSelect
                    options={outletOptions}
                    value={selectedOutlet}
                    onChange={setSelectedOutlet}
                    placeholder="-- Pilih Cabang --"
                    searchPlaceholder="Cari nama cabang..."
                  />
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200/80 p-3.5 rounded-2xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700">
                    Sistem Pembayaran ke Supplier
                  </span>
                  <div className="flex items-center gap-1.5">
                    {[
                      { id: 'tempo', label: 'Tempo / Utang Supplier', icon: Clock },
                      { id: 'transfer', label: 'Lunas Transfer', icon: CreditCard },
                      { id: 'cash', label: 'Lunas Cash', icon: Banknote },
                    ].map((opt) => {
                      const Icon = opt.icon
                      const active = paymentType === opt.id
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setPaymentType(opt.id as any)}
                          className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition inline-flex items-center gap-1 cursor-pointer ${
                            active
                              ? opt.id === 'tempo'
                                ? 'bg-amber-600 text-white border-amber-500'
                                : 'bg-emerald-600 text-white border-emerald-500'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          <Icon className="w-3 h-3" />
                          <span>{opt.label}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      No. Faktur / Surat Jalan Supplier
                    </label>
                    <input
                      type="text"
                      placeholder="Opsional (misal: INV-DLX-092)"
                      value={supplierInvoiceNo}
                      onChange={(e) => setSupplierInvoiceNo(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  {paymentType === 'tempo' && (
                    <>
                      <div>
                        <label className="block text-[11px] font-semibold text-amber-800 mb-1">
                          Tanggal Jatuh Tempo Utang *
                        </label>
                        <input
                          type="date"
                          required
                          value={dueDate}
                          onChange={(e) => setDueDate(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-amber-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:border-amber-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Uang Muka / DP Dibayar (Rp)
                        </label>
                        <input
                          type="number"
                          min="0"
                          max={calculateTotal()}
                          placeholder="0 jika full tempo"
                          value={downPayment}
                          onChange={(e) => setDownPayment(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-500"
                        />
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <Box className="w-4 h-4 text-blue-600" />
                    <span>Daftar Produk yang Dipesan (Beli per Dus atau Ecer)</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleAddItemRow}
                    className="text-xs text-blue-600 hover:text-blue-500 font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Tambah Baris
                  </button>
                </div>

                <div className="space-y-2.5">
                  {poItems.map((item, index) => {
                    const prod = products.find((p) => p.id === item.product_id)
                    const unitName = prod?.unit || 'unit'
                    const effectiveConv =
                      item.purchase_unit === 'dus'
                        ? Math.max(1, Number(item.conversion_rate) || 1)
                        : 1
                    const totalIncomingStock = Math.round(Number(item.pack_qty) * effectiveConv)
                    const lineSubtotal = Number(item.pack_qty) * Number(item.pack_price)
                    const unitModalPrice =
                      totalIncomingStock > 0 ? Math.round(lineSubtotal / totalIncomingStock) : 0

                    return (
                      <div
                        key={index}
                        className="bg-slate-50 p-3 rounded-2xl border border-slate-200/80 space-y-2.5"
                      >
                        <div className="grid grid-cols-12 gap-2 items-center">
                          <div className="col-span-12 lg:col-span-5">
                            <SearchableSelect
                              options={productOptions}
                              value={item.product_id}
                              onChange={(val) => handleItemChange(index, { product_id: val })}
                              placeholder="-- Pilih Produk (Ketik Nama / SKU) --"
                              searchPlaceholder="Cari nama produk atau SKU..."
                            />
                          </div>

                          <div className="col-span-5 lg:col-span-2">
                            <select
                              value={item.purchase_unit}
                              onChange={(e) =>
                                handleItemChange(index, {
                                  purchase_unit: e.target.value as 'unit' | 'dus',
                                })
                              }
                              className="w-full px-2.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:border-blue-500 cursor-pointer"
                            >
                              <option value="dus">Beli per Dus</option>
                              <option value="unit">Ecer ({unitName})</option>
                            </select>
                          </div>

                          <div className="col-span-3 lg:col-span-2">
                            <div className="relative">
                              <input
                                type="number"
                                min="1"
                                required
                                placeholder="Qty"
                                value={item.pack_qty || ''}
                                onChange={(e) =>
                                  handleItemChange(index, { pack_qty: Number(e.target.value) })
                                }
                                className="w-full px-2.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-500"
                              />
                              <span className="hidden sm:inline absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-slate-400">
                                {item.purchase_unit === 'dus' ? 'Dus' : unitName}
                              </span>
                            </div>
                          </div>

                          <div className="col-span-3 lg:col-span-2">
                            <input
                              type="number"
                              min="0"
                              required
                              placeholder={
                                item.purchase_unit === 'dus' ? 'Harga / Dus' : `Harga / ${unitName}`
                              }
                              value={item.pack_price || ''}
                              onChange={(e) =>
                                handleItemChange(index, { pack_price: Number(e.target.value) })
                              }
                              className="w-full px-2.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-500"
                            />
                          </div>

                          <div className="col-span-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() => handleRemoveItemRow(index)}
                              disabled={poItems.length === 1}
                              className="p-2 text-slate-400 hover:text-rose-600 disabled:opacity-30 transition rounded-lg hover:bg-rose-50 cursor-pointer"
                              aria-label="Hapus baris produk"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {item.purchase_unit === 'dus' && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 text-[11px]">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-slate-600">Isi per 1 Dus:</span>
                              <input
                                type="number"
                                min="1"
                                value={item.conversion_rate}
                                onChange={(e) =>
                                  handleItemChange(index, {
                                    conversion_rate: Math.max(1, Number(e.target.value) || 1),
                                  })
                                }
                                className="w-16 px-2 py-1 bg-white border border-indigo-200 rounded-lg text-xs font-bold text-indigo-700 text-center focus:outline-none focus:border-indigo-500"
                              />
                              <span className="text-slate-500 font-medium">{unitName}</span>
                            </div>

                            <div className="flex flex-wrap items-center gap-3 text-slate-600">
                              <span>
                                Stok Masuk:{' '}
                                <strong className="text-emerald-700">
                                  +{totalIncomingStock} {unitName}
                                </strong>
                              </span>
                              <span>•</span>
                              <span>
                                Modal HPP/{unitName}:{' '}
                                <strong className="text-slate-900">
                                  Rp {unitModalPrice.toLocaleString('id-ID')}
                                </strong>
                              </span>
                              <span>•</span>
                              <span>
                                Subtotal:{' '}
                                <strong className="text-blue-600">
                                  Rp {lineSubtotal.toLocaleString('id-ID')}
                                </strong>
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoUpdateHPP}
                  onChange={(e) => setAutoUpdateHPP(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Otomatis perbarui Harga Pokok (HPP) master produk mengikuti harga PO ini</span>
              </label>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Catatan Tambahan
                </label>
                <textarea
                  rows={2}
                  placeholder="Keterangan pengiriman, spesifikasi warna, termin pembayaran, dll..."
                  value={poNotes}
                  onChange={(e) => setPoNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 transition"
                />
              </div>

              <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-2xl flex items-center justify-between gap-2 text-xs font-bold text-blue-700">
                <div>
                  <span>TOTAL ESTIMASI PEMBELIAN:</span>
                  {paymentType === 'tempo' && (
                    <p className="text-[11px] text-amber-700 font-semibold mt-0.5">
                      Sisa Utang ke Supplier: Rp{' '}
                      {Math.max(0, calculateTotal() - (Number(downPayment) || 0)).toLocaleString(
                        'id-ID'
                      )}
                    </p>
                  )}
                </div>
                <span className="text-sm sm:text-base font-extrabold text-blue-900 whitespace-nowrap">
                  Rp {calculateTotal().toLocaleString('id-ID')}
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-semibold rounded-2xl transition cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 active:scale-[0.99] text-white text-xs font-semibold rounded-2xl transition inline-flex items-center gap-1.5 disabled:opacity-50 shadow-md shadow-blue-600/20 cursor-pointer"
                >
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Terbitkan Dokumen PO</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DETAIL & CETAK PO */}
      {viewingPO && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl p-5 sm:p-6 max-w-2xl w-full space-y-4 shadow-2xl border border-slate-200 max-h-[92dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">Detail Dokumen Purchase Order</h3>
              <button
                type="button"
                onClick={() => setViewingPO(null)}
                className="text-slate-400 hover:text-slate-700 p-1.5 rounded-xl cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="flex justify-between items-start border-b border-slate-200 pb-3">
                <div>
                  <p className="text-base font-black text-slate-900">MATRIXPAINT</p>
                  <p className="text-slate-500">Dokumen Pemesanan Barang (Purchase Order)</p>
                </div>
                <div className="text-right">
                  <p className="font-mono font-bold text-sm text-blue-600">{viewingPO.po_number}</p>
                  <p className="text-slate-500">
                    Tanggal: {new Date(viewingPO.created_at).toLocaleDateString('id-ID')}
                  </p>
                  {viewingPO.due_date && (
                    <p className="text-rose-600 font-semibold">
                      Jatuh Tempo: {new Date(viewingPO.due_date).toLocaleDateString('id-ID')}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 bg-slate-50 p-3.5 rounded-2xl border border-slate-200/70">
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Kepada Vendor:</p>
                  <p className="font-bold text-slate-900 mt-0.5">{viewingPO.suppliers?.name}</p>
                  {viewingPO.suppliers?.contact_person && (
                    <p className="text-slate-600">PIC: {viewingPO.suppliers.contact_person}</p>
                  )}
                  {viewingPO.suppliers?.bank_info && (
                    <p className="text-indigo-700 font-medium mt-0.5">
                      Rek: {viewingPO.suppliers.bank_info}
                    </p>
                  )}
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Kirim ke Gudang:</p>
                  <p className="font-bold text-slate-900 mt-0.5">{viewingPO.outlets?.name}</p>
                  <p className="text-slate-600 mt-1">
                    Pembayaran:{' '}
                    <strong className="uppercase">{viewingPO.payment_type || 'cash'}</strong> (
                    {viewingPO.payment_status === 'paid' ? 'LUNAS' : 'TEMPO / BELUM LUNAS'})
                  </p>
                </div>
              </div>

              <table className="w-full text-left border-collapse text-xs border border-slate-200">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-600">
                    <th className="py-2 px-3">Produk</th>
                    <th className="py-2 px-3">Kemasan Beli</th>
                    <th className="py-2 px-3 text-right">Stok Masuk</th>
                    <th className="py-2 px-3 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(viewingPO.po_items || []).map((item) => {
                    const rowSub =
                      item.subtotal && Number(item.subtotal) > 0
                        ? Number(item.subtotal)
                        : Number(item.quantity) * Number(item.unit_cost)
                    return (
                      <tr key={item.id}>
                        <td className="py-2 px-3 font-semibold text-slate-900">
                          {item.products?.name || '-'}
                        </td>
                        <td className="py-2 px-3 text-slate-600">
                          {item.purchase_unit === 'dus'
                            ? `${item.pack_qty} Dus (isi ${item.conversion_rate} ${
                                item.products?.unit || 'unit'
                              })`
                            : `${item.quantity} ${item.products?.unit || 'unit'}`}
                        </td>
                        <td className="py-2 px-3 text-right font-bold text-emerald-700">
                          +{item.quantity} {item.products?.unit || 'unit'}
                        </td>
                        <td className="py-2 px-3 text-right font-bold text-slate-900">
                          Rp {rowSub.toLocaleString('id-ID')}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>

              <div className="flex justify-between items-center pt-2 border-t border-slate-200 font-bold text-sm">
                <span>TOTAL PEMBELIAN</span>
                <span className="text-blue-600">
                  Rp {Number(viewingPO.total_amount || 0).toLocaleString('id-ID')}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
              {viewingPO.status !== 'received' && (
                <button
                  type="button"
                  disabled={receivingId === viewingPO.id}
                  onClick={() => handleReceiveGoods(viewingPO)}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <PackageCheck className="w-3.5 h-3.5" />
                  <span>Konfirmasi Terima Barang</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-2xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak / Simpan PDF</span>
              </button>
              <button
                type="button"
                onClick={() => setViewingPO(null)}
                className="px-4 py-2 bg-slate-100 text-slate-700 rounded-2xl text-xs font-semibold cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
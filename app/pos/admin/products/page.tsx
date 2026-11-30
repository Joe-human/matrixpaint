'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import * as XLSX from 'xlsx'
import {
  Boxes,
  Plus,
  Search,
  Pencil,
  Trash2,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  AlertTriangle,
  Package,
  FileSpreadsheet,
  Upload,
  Download,
  Scale,
} from 'lucide-react'

interface ProductMaster {
  id: string
  sku: string
  name: string
  brand: string
  category: string
  price: number
  cost_price: number
  unit: string
}

interface Outlet {
  id: string
  name: string
}

export interface RetailVariant {
  label: string
  qty: number
  price: number
}

interface RetailVariantDraft {
  label: string
  qty: string
  price: string
}

const CATEGORIES = [
  'Cat & Coating',
  'Perlengkapan & Alat Cat',
  'Thinner & Cairan Kimia',
  'Semen & Kompon',
  'Aksesoris & Keamanan',
  'Lain-lain',
]

const UNITS = [
  { value: 'pcs', label: 'Pcs / Buah' },
  { value: 'kg', label: 'Kilogram (kg) — 1 Stok = 1 kg (Bisa Ecer)' },
  { value: 'liter', label: 'Liter (L) — 1 Stok = 1 L / 1000 ml (Bisa Ecer)' },
  { value: 'meter', label: 'Meter (m) — 1 Stok = 1 m / 100 cm (Bisa Ecer)' },
  { value: 'gram', label: 'Gram (gr)' },
  { value: 'ml', label: 'Mililiter (ml)' },
  { value: 'kaleng', label: 'Kaleng' },
  { value: 'galon', label: 'Galon' },
  { value: 'pail', label: 'Pail (20L)' },
  { value: 'sak', label: 'Sak (20kg)' },
  { value: 'botol', label: 'Botol' },
  { value: 'roll', label: 'Roll' },
]

function isFractionUnit(unitValue: string): boolean {
  const norm = unitValue.trim().toLowerCase()
  return norm === 'kg' || norm === 'liter' || norm === 'meter' || norm === 'm'
}

function inferQtyFromLabel(rawLabel: string, unit: string): string {
  const clean = rawLabel.trim().toLowerCase()
  if (!clean) return ''

  const normUnit = unit.toLowerCase()

  const fractionMatch = clean.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/)
  if (fractionMatch) {
    const num = parseFloat(fractionMatch[1])
    const den = parseFloat(fractionMatch[2])
    if (den > 0) {
      return String(Number((num / den).toFixed(4)))
    }
  }

  const numMatch = clean.match(/^(\d+(?:[.,]\d+)?)\s*(ml|l|liter|gr|gram|g|kg|cm|mm|meter|m)?/)
  if (numMatch) {
    const val = parseFloat(numMatch[1].replace(',', '.'))
    const suffix = numMatch[2] || ''

    if (!Number.isNaN(val) && val > 0) {
      if (normUnit === 'liter') {
        if (suffix === 'l' || suffix === 'liter') {
          return String(Number(val.toFixed(4)))
        }
        return String(Number((val / 1000).toFixed(4)))
      }

      if (normUnit === 'kg') {
        if (suffix === 'gr' || suffix === 'gram' || suffix === 'g') {
          return String(Number((val / 1000).toFixed(4)))
        }
        return String(Number(val.toFixed(4)))
      }

      if (normUnit === 'meter' || normUnit === 'm') {
        if (suffix === 'cm') {
          return String(Number((val / 100).toFixed(4)))
        }
        if (suffix === 'mm') {
          return String(Number((val / 1000).toFixed(4)))
        }
        return String(Number(val.toFixed(4)))
      }

      return String(Number(val.toFixed(4)))
    }
  }

  return ''
}

function sanitizeVariants(drafts: RetailVariantDraft[] = []): RetailVariant[] {
  return drafts
    .map((v) => ({
      label: v.label.trim(),
      qty: Number(v.qty) || 0,
      price: Math.max(0, Math.round(Number(v.price) || 0)),
    }))
    .filter((v) => v.label !== '' && v.qty > 0 && v.price > 0)
}

export default function MasterProductsPage() {
  const [companyId, setCompanyId] = useState<string | null>(null)
  const [products, setProducts] = useState<ProductMaster[]>([])
  const [outlets, setOutlets] = useState<Outlet[]>([])
  const [loading, setLoading] = useState(true)

  const [searchQuery, setSearchQuery] = useState('')
  const [filterCategory, setFilterCategory] = useState('ALL')

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  )

  // State Form Produk Baru
  const [sku, setSku] = useState('')
  const [name, setName] = useState('')
  const [brand, setBrand] = useState('')
  const [category, setCategory] = useState('Cat & Coating')
  const [price, setPrice] = useState('')
  const [costPrice, setCostPrice] = useState('')
  const [unit, setUnit] = useState('kaleng')

  const [initialStocks, setInitialStocks] = useState<Record<string, number>>({})
  const [initialOutletPrices, setInitialOutletPrices] = useState<Record<string, string>>({})
  const [initialVariants, setInitialVariants] = useState<Record<string, RetailVariantDraft[]>>({})
  const [submitting, setSubmitting] = useState(false)

  // State Import Excel
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [importing, setImporting] = useState(false)

  // State Modal Edit Produk
  const [editingProduct, setEditingProduct] = useState<ProductMaster | null>(null)
  const [editSku, setEditSku] = useState('')
  const [editName, setEditName] = useState('')
  const [editBrand, setEditBrand] = useState('')
  const [editCategory, setEditCategory] = useState('Cat & Coating')
  const [editPrice, setEditPrice] = useState('')
  const [editCostPrice, setEditCostPrice] = useState('')
  const [editUnit, setEditUnit] = useState('kaleng')
  const [editStocks, setEditStocks] = useState<Record<string, number>>({})
  const [editOutletPrices, setEditOutletPrices] = useState<Record<string, string>>({})
  const [editVariants, setEditVariants] = useState<Record<string, RetailVariantDraft[]>>({})
  const [updating, setUpdating] = useState(false)

  // State Konfirmasi Hapus
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; name: string } | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const showFeedback = useCallback((type: 'success' | 'error', message: string) => {
    setFeedback({ type, message })
    setTimeout(() => {
      setFeedback((prev) => (prev?.message === message ? null : prev))
    }, 5000)
  }, [])

  const resolveCompanyId = useCallback(
    async (forceRefresh = false): Promise<string> => {
      if (!forceRefresh && companyId) return companyId

      const {
        data: { user },
        error: authErr,
      } = await supabase.auth.getUser()

      if (authErr || !user) {
        throw new Error('Sesi login tidak ditemukan, silakan login ulang.')
      }

      let resolvedId: string | null = null

      const { data: profileById } = await supabase
        .from('users')
        .select('company_id')
        .eq('id', user.id)
        .maybeSingle()

      if (profileById?.company_id) {
        resolvedId = profileById.company_id
      } else if (user.email) {
        const { data: profileByEmail } = await supabase
          .from('users')
          .select('company_id')
          .ilike('email', user.email)
          .maybeSingle()
        resolvedId = profileByEmail?.company_id || null
      }

      if (!resolvedId) {
        throw new Error('Company ID tidak ditemukan pada profil akun Admin ini.')
      }

      setCompanyId(resolvedId)
      return resolvedId
    },
    [companyId]
  )

  const fetchMasterData = useCallback(async () => {
    try {
      setLoading(true)
      const activeCompanyId = await resolveCompanyId()

      const [outletRes, prodRes] = await Promise.all([
        supabase
          .from('outlets')
          .select('id, name')
          .eq('company_id', activeCompanyId)
          .order('name', { ascending: true }),
        supabase
          .from('products')
          .select('*')
          .eq('company_id', activeCompanyId)
          .order('created_at', { ascending: false }),
      ])

      if (outletRes.error) throw outletRes.error
      if (prodRes.error) throw prodRes.error

      setOutlets(outletRes.data || [])
      setProducts((prodRes.data as ProductMaster[]) || [])
    } catch (err: any) {
      console.error('Gagal mengambil katalog master:', err)
      showFeedback('error', err.message || 'Gagal memuat data katalog perusahaan.')
    } finally {
      setLoading(false)
    }
  }, [resolveCompanyId, showFeedback])

  useEffect(() => {
    fetchMasterData()
  }, [fetchMasterData])

  const handleUnitChange = (nextUnit: string) => {
    setUnit(nextUnit)
    if (!isFractionUnit(nextUnit)) {
      setInitialVariants({})
    }
  }

  const handleEditUnitChange = (nextUnit: string) => {
    setEditUnit(nextUnit)
    if (!isFractionUnit(nextUnit)) {
      setEditVariants({})
    }
  }

  const handleStockChange = (outletId: string, value: string) => {
    setInitialStocks((prev) => ({
      ...prev,
      [outletId]: Math.max(0, Number(value) || 0),
    }))
  }

  const handleOutletPriceChange = (outletId: string, value: string) => {
    setInitialOutletPrices((prev) => ({
      ...prev,
      [outletId]: value,
    }))
  }

  const handleEditStockChange = (outletId: string, value: string) => {
    setEditStocks((prev) => ({
      ...prev,
      [outletId]: Math.max(0, Number(value) || 0),
    }))
  }

  const handleEditOutletPriceChange = (outletId: string, value: string) => {
    setEditOutletPrices((prev) => ({
      ...prev,
      [outletId]: value,
    }))
  }

  const addVariantRow = (
    setter: React.Dispatch<React.SetStateAction<Record<string, RetailVariantDraft[]>>>,
    outletId: string
  ) => {
    setter((prev) => ({
      ...prev,
      [outletId]: [...(prev[outletId] || []), { label: '', qty: '', price: '' }],
    }))
  }

  const updateVariantRow = (
    setter: React.Dispatch<React.SetStateAction<Record<string, RetailVariantDraft[]>>>,
    outletId: string,
    index: number,
    field: keyof RetailVariantDraft,
    value: string,
    activeUnit: string
  ) => {
    setter((prev) => {
      const list = [...(prev[outletId] || [])]
      const current = { ...list[index], [field]: value }
      if (field === 'label' && isFractionUnit(activeUnit)) {
        const inferred = inferQtyFromLabel(value, activeUnit)
        if (inferred) {
          current.qty = inferred
        }
      }
      list[index] = current
      return { ...prev, [outletId]: list }
    })
  }

  const removeVariantRow = (
    setter: React.Dispatch<React.SetStateAction<Record<string, RetailVariantDraft[]>>>,
    outletId: string,
    index: number
  ) => {
    setter((prev) => ({
      ...prev,
      [outletId]: (prev[outletId] || []).filter((_, idx) => idx !== index),
    }))
  }

  const handleDownloadTemplate = () => {
    const sampleRow: Record<string, any> = {
      SKU: 'CAT-OPL-KG',
      Nama_Produk: 'Cat Tembok Oplosan Kiloan Putih',
      Kategori: 'Cat & Coating',
      Brand: 'Nippon Paint',
      Satuan: 'kg',
      Harga_Jual_Default: 35000,
      HPP_Modal: 24000,
    }
    outlets.forEach((o) => {
      sampleRow[`Stok_${o.name}`] = 25
      sampleRow[`Harga_${o.name}`] = ''
    })

    const worksheet = XLSX.utils.json_to_sheet([sampleRow])
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Template_Katalog')
    XLSX.writeFile(workbook, 'Template_Import_Katalog_MatrixPaint.xlsx')
  }

  const handleExportExcel = async () => {
    try {
      const outletIds = outlets.map((o) => o.id)

      const { data: allStocks, error: stockErr } =
        outletIds.length > 0
          ? await supabase
              .from('outlet_stocks')
              .select('product_id, outlet_id, stock, selling_price')
              .in('outlet_id', outletIds)
          : { data: [], error: null }

      if (stockErr) throw stockErr

      const stockLookup: Record<string, { stock: number; selling_price: number | null }> = {}
      if (allStocks) {
        allStocks.forEach((s: any) => {
          stockLookup[`${s.product_id}_${s.outlet_id}`] = {
            stock: Number(s.stock || 0),
            selling_price: s.selling_price !== null ? Number(s.selling_price) : null,
          }
        })
      }

      const rows = products.map((p) => {
        const row: Record<string, any> = {
          SKU: p.sku,
          Nama_Produk: p.name,
          Kategori: p.category || 'Cat & Coating',
          Brand: p.brand || '',
          Satuan: p.unit || 'pcs',
          Harga_Jual_Default: Number(p.price || 0),
          HPP_Modal: Number(p.cost_price || 0),
        }
        outlets.forEach((o) => {
          const info = stockLookup[`${p.id}_${o.id}`]
          row[`Stok_${o.name}`] = info ? info.stock : 0
          row[`Harga_${o.name}`] = info?.selling_price ?? ''
        })
        return row
      })

      const worksheet = XLSX.utils.json_to_sheet(rows)
      const workbook = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Katalog_MatrixPaint')
      XLSX.writeFile(workbook, `Katalog_MatrixPaint_${new Date().toISOString().slice(0, 10)}.xlsx`)
      showFeedback('success', `Berhasil export ${products.length} produk ke file Excel!`)
    } catch (err: any) {
      showFeedback('error', `Gagal export Excel: ${err.message}`)
    }
  }

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setImporting(true)
    setFeedback(null)

    try {
      const activeCompanyId = await resolveCompanyId()
      const buffer = await file.arrayBuffer()
      const workbook = XLSX.read(buffer, { type: 'array' })
      const sheetName = workbook.SheetNames[0]
      const rawRows = XLSX.utils.sheet_to_json<Record<string, any>>(workbook.Sheets[sheetName])

      if (!rawRows || rawRows.length === 0) {
        throw new Error('File Excel kosong atau tidak memiliki baris data.')
      }

      let successCount = 0

      for (const row of rawRows) {
        const rawSku = String(row.SKU || row.sku || '').trim().toUpperCase()
        const rawName = String(
          row.Nama_Produk || row.nama_produk || row.Name || row.name || ''
        ).trim()
        if (!rawSku || !rawName) continue

        const rawCategory = String(row.Kategori || row.category || 'Cat & Coating').trim()
        const rawBrand = String(row.Brand || row.brand || '').trim()
        const rawUnit = String(row.Satuan || row.unit || 'pcs').trim().toLowerCase()
        const rawPrice = Number(row.Harga_Jual_Default ?? row.Harga_Jual ?? row.price ?? 0) || 0
        const rawCost = Number(row.HPP_Modal ?? row.HPP ?? row.cost_price ?? 0) || 0

        const { data: existingProd } = await supabase
          .from('products')
          .select('id')
          .eq('company_id', activeCompanyId)
          .eq('sku', rawSku)
          .maybeSingle()

        let productId = existingProd?.id

        if (productId) {
          const { error: updErr } = await supabase
            .from('products')
            .update({
              name: rawName,
              category: rawCategory,
              brand: rawBrand,
              unit: rawUnit,
              price: rawPrice,
              cost_price: rawCost,
            })
            .eq('id', productId)
            .eq('company_id', activeCompanyId)

          if (updErr) throw updErr
        } else {
          const { data: insertedProd, error: insErr } = await supabase
            .from('products')
            .insert([
              {
                company_id: activeCompanyId,
                sku: rawSku,
                name: rawName,
                category: rawCategory,
                brand: rawBrand,
                unit: rawUnit,
                price: rawPrice,
                cost_price: rawCost,
              },
            ])
            .select('id')
            .single()

          if (insErr) {
            if (insErr.code === '23505') {
              throw new Error(`Kode SKU "${rawSku}" sudah digunakan di database. Gunakan SKU unik.`)
            }
            throw insErr
          }
          productId = insertedProd.id
        }

        for (const outlet of outlets) {
          const stockColKey = Object.keys(row).find(
            (k) => k.toLowerCase() === `stok_${outlet.name.toLowerCase()}`
          )
          const priceColKey = Object.keys(row).find(
            (k) => k.toLowerCase() === `harga_${outlet.name.toLowerCase()}`
          )

          const parsedStock =
            stockColKey !== undefined && row[stockColKey] !== ''
              ? Math.max(0, Number(row[stockColKey]) || 0)
              : null
          const parsedOutletPrice =
            priceColKey !== undefined && row[priceColKey] !== '' && Number(row[priceColKey]) > 0
              ? Number(row[priceColKey])
              : null

          const { data: existingOutletStock } = await supabase
            .from('outlet_stocks')
            .select('id, stock, selling_price')
            .eq('outlet_id', outlet.id)
            .eq('product_id', productId)
            .maybeSingle()

          if (existingOutletStock) {
            const { error: stUpdErr } = await supabase
              .from('outlet_stocks')
              .update({
                stock: parsedStock !== null ? parsedStock : existingOutletStock.stock,
                selling_price:
                  priceColKey !== undefined ? parsedOutletPrice : existingOutletStock.selling_price,
              })
              .eq('id', existingOutletStock.id)

            if (stUpdErr) throw stUpdErr
          } else {
            const { error: stInsErr } = await supabase.from('outlet_stocks').insert([
              {
                outlet_id: outlet.id,
                product_id: productId,
                stock: parsedStock ?? 0,
                selling_price: parsedOutletPrice,
                retail_variants: [],
                min_stock: 3,
              },
            ])
            if (stInsErr) throw stInsErr
          }
        }

        successCount++
      }

      showFeedback('success', `Import selesai! ${successCount} produk berhasil diproses dari Excel.`)
      await fetchMasterData()
    } catch (err: any) {
      showFeedback('error', `Gagal import Excel: ${err.message || 'Format file tidak sesuai'}`)
    } finally {
      setImporting(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  // 1. TAMBAH PRODUK BARU
  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setFeedback(null)

    try {
      const activeCompanyId = await resolveCompanyId()
      const supportsFraction = isFractionUnit(unit)
      const cleanSku = sku.trim().toUpperCase()

      const { data: newProd, error: prodError } = await supabase
        .from('products')
        .insert([
          {
            company_id: activeCompanyId,
            sku: cleanSku,
            name: name.trim(),
            brand: brand.trim(),
            category,
            price: Number(price) || 0,
            cost_price: Number(costPrice) || 0,
            unit,
          },
        ])
        .select()
        .single()

      if (prodError) {
        if (prodError.code === '23505') {
          throw new Error(`Kode SKU "${cleanSku}" sudah terdaftar. Gunakan kode SKU lain.`)
        }
        throw prodError
      }

      if (newProd && outlets.length > 0) {
        const stockRows = outlets.map((outlet) => {
          const customPriceStr = initialOutletPrices[outlet.id]
          const customPriceVal =
            customPriceStr && Number(customPriceStr) > 0 ? Number(customPriceStr) : null
          const cleanVariants = supportsFraction
            ? sanitizeVariants(initialVariants[outlet.id])
            : []

          return {
            outlet_id: outlet.id,
            product_id: newProd.id,
            stock: initialStocks[outlet.id] || 0,
            selling_price: customPriceVal,
            retail_variants: cleanVariants,
            min_stock: 3,
          }
        })

        const { error: stockError } = await supabase.from('outlet_stocks').insert(stockRows)
        if (stockError) throw stockError
      }

      showFeedback('success', `Produk "${name.trim()}" & alokasi stok cabang berhasil ditambahkan!`)
      setSku('')
      setName('')
      setBrand('')
      setCategory('Cat & Coating')
      setPrice('')
      setCostPrice('')
      setUnit('kaleng')
      setInitialStocks({})
      setInitialOutletPrices({})
      setInitialVariants({})
      await fetchMasterData()
    } catch (err: any) {
      showFeedback('error', `Gagal menambah produk: ${err.message || 'Terjadi kesalahan'}`)
    } finally {
      setSubmitting(false)
    }
  }

  // 2. BUKA MODAL EDIT PRODUK
  const handleOpenEdit = async (prod: ProductMaster) => {
    setEditingProduct(prod)
    setEditSku(prod.sku || '')
    setEditName(prod.name || '')
    setEditBrand(prod.brand || '')
    setEditCategory(prod.category || 'Cat & Coating')
    setEditPrice(String(prod.price ?? 0))
    setEditCostPrice(String(prod.cost_price ?? 0))
    setEditUnit(prod.unit || 'kaleng')

    const outletIds = outlets.map((o) => o.id)
    const { data: stockData, error: stockErr } =
      outletIds.length > 0
        ? await supabase
            .from('outlet_stocks')
            .select('outlet_id, stock, selling_price, retail_variants')
            .eq('product_id', prod.id)
            .in('outlet_id', outletIds)
        : { data: [], error: null }

    if (stockErr) {
      console.error('Gagal memuat stok cabang produk:', stockErr)
    }

    const stockMap: Record<string, number> = {}
    const priceMap: Record<string, string> = {}
    const variantMap: Record<string, RetailVariantDraft[]> = {}

    if (stockData) {
      stockData.forEach((s: any) => {
        stockMap[s.outlet_id] = Number(s.stock || 0)
        priceMap[s.outlet_id] =
          s.selling_price !== null && s.selling_price !== undefined ? String(s.selling_price) : ''
        const rawVars = Array.isArray(s.retail_variants) ? s.retail_variants : []
        variantMap[s.outlet_id] = rawVars.map((v: any) => ({
          label: String(v.label || ''),
          qty: String(v.qty ?? ''),
          price: String(v.price ?? ''),
        }))
      })
    }
    setEditStocks(stockMap)
    setEditOutletPrices(priceMap)
    setEditVariants(variantMap)
  }

  // 3. SIMPAN UPDATE PRODUK
  const handleUpdateProduct = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingProduct) return

    try {
      setUpdating(true)
      const activeCompanyId = await resolveCompanyId()
      const supportsFraction = isFractionUnit(editUnit)
      const cleanEditSku = editSku.trim().toUpperCase()

      const { error: updateError } = await supabase
        .from('products')
        .update({
          sku: cleanEditSku,
          name: editName.trim(),
          brand: editBrand.trim(),
          category: editCategory,
          price: Number(editPrice) || 0,
          cost_price: Number(editCostPrice) || 0,
          unit: editUnit,
        })
        .eq('id', editingProduct.id)
        .eq('company_id', activeCompanyId)

      if (updateError) {
        if (updateError.code === '23505') {
          throw new Error(`Kode SKU "${cleanEditSku}" sudah digunakan produk lain.`)
        }
        throw updateError
      }

      for (const outlet of outlets) {
        const newStockQty = editStocks[outlet.id] ?? 0
        const customPriceStr = editOutletPrices[outlet.id]
        const customPriceVal =
          customPriceStr && Number(customPriceStr) > 0 ? Number(customPriceStr) : null
        const cleanVariants = supportsFraction ? sanitizeVariants(editVariants[outlet.id]) : []

        const { data: existingStock } = await supabase
          .from('outlet_stocks')
          .select('id')
          .eq('outlet_id', outlet.id)
          .eq('product_id', editingProduct.id)
          .maybeSingle()

        if (existingStock) {
          const { error: stUpdErr } = await supabase
            .from('outlet_stocks')
            .update({
              stock: newStockQty,
              selling_price: customPriceVal,
              retail_variants: cleanVariants,
            })
            .eq('id', existingStock.id)

          if (stUpdErr) throw stUpdErr
        } else {
          const { error: stInsErr } = await supabase.from('outlet_stocks').insert([
            {
              outlet_id: outlet.id,
              product_id: editingProduct.id,
              stock: newStockQty,
              selling_price: customPriceVal,
              retail_variants: cleanVariants,
              min_stock: 3,
            },
          ])

          if (stInsErr) throw stInsErr
        }
      }

      showFeedback('success', `Data produk "${editName.trim()}" & harga/varian cabang diperbarui!`)
      setEditingProduct(null)
      await fetchMasterData()
    } catch (err: any) {
      showFeedback('error', `Gagal memperbarui produk: ${err.message || 'Terjadi kesalahan'}`)
    } finally {
      setUpdating(false)
    }
  }

  // 4. HAPUS PRODUK
  const executeDeleteProduct = async () => {
    if (!confirmDelete) return
    const { id: prodId, name: prodName } = confirmDelete

    setDeletingId(prodId)
    try {
      const activeCompanyId = await resolveCompanyId()
      await supabase.from('outlet_stocks').delete().eq('product_id', prodId)

      const { error } = await supabase
        .from('products')
        .delete()
        .eq('id', prodId)
        .eq('company_id', activeCompanyId)

      if (error) {
        if (error.code === '23503') {
          throw new Error(
            'Produk tidak dapat dihapus karena sudah memiliki riwayat transaksi penjualan.'
          )
        }
        throw error
      }

      showFeedback('success', `Produk "${prodName}" berhasil dihapus dari katalog.`)
      setConfirmDelete(null)
      await fetchMasterData()
    } catch (err: any) {
      showFeedback('error', `Gagal menghapus produk: ${err.message}`)
      setConfirmDelete(null)
    } finally {
      setDeletingId(null)
    }
  }

  const filteredProducts = products.filter((p) => {
    const matchesCat = filterCategory === 'ALL' || (p.category || 'Cat & Coating') === filterCategory
    const q = searchQuery.toLowerCase()
    const matchesQuery =
      (p.sku || '').toLowerCase().includes(q) ||
      (p.name || '').toLowerCase().includes(q) ||
      (p.brand || '').toLowerCase().includes(q)
    return matchesCat && matchesQuery
  })

  const isAddFractionUnit = isFractionUnit(unit)
  const isEditFractionUnit = isFractionUnit(editUnit)

  const getStockLabel = (u: string) => {
    const norm = u.toLowerCase()
    if (norm === 'liter') return 'Stok (1 = 1L / 1000ml)'
    if (norm === 'kg') return 'Stok (1 = 1kg)'
    if (norm === 'meter' || norm === 'm') return 'Stok (1 = 1m / 100cm)'
    return `Stok (${u})`
  }

  const getFractionHelperText = (u: string) => {
    const norm = u.toLowerCase()
    if (norm === 'liter') {
      return 'Satuan LITER aktif (1 Stok = 1 Liter / 1000ml): ketik varian misal 100ml (potong 0.1 stok), 250ml (potong 0.25 stok), 500ml (potong 0.5 stok).'
    }
    if (norm === 'meter' || norm === 'm') {
      return 'Satuan METER aktif (1 Stok = 1 Meter / 100cm): ketik varian misal 25cm (potong 0.25 stok), 50cm (potong 0.5 stok), 1/2 (potong 0.5 stok).'
    }
    return 'Satuan KG aktif (1 Stok = 1kg): ketik varian misal 1/8 (potong 0.125 stok), 1/4 (potong 0.25 stok), 1/2 (potong 0.5 stok).'
  }

  const getVariantLabelPlaceholder = (u: string) => {
    const norm = u.toLowerCase()
    if (norm === 'kg') return '1/8'
    if (norm === 'meter' || norm === 'm') return '50cm'
    return '100ml'
  }

  const getVariantQtyPlaceholder = (u: string) => {
    const norm = u.toLowerCase()
    if (norm === 'kg') return '0.125'
    if (norm === 'meter' || norm === 'm') return '0.5'
    return '0.1'
  }

  return (
    <div className="p-3 min-[375px]:p-4 sm:p-6 lg:p-8 pb-24 md:pb-8 max-w-7xl mx-auto space-y-5 sm:space-y-7">
      {/* HEADER + EXCEL IMPORT/EXPORT ACTIONS */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        <div>
          <h1 className="text-lg min-[375px]:text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Boxes className="w-5 h-5 sm:w-6 sm:h-6 text-blue-600 shrink-0" />
            <span>Katalog Produk Master &amp; Alokasi Stok</span>
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-1">
            Kelola katalog terpusat, satuan kiloan/liter/meter eceran bebas per cabang (1 stok = 1 liter / 1 kg / 1 meter), harga khusus cabang, dan import/export Excel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="px-3.5 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-2xl text-xs font-semibold transition inline-flex items-center gap-1.5 shadow-2xs cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500" />
            <span>Template Excel</span>
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            className="px-3.5 py-2.5 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-700 rounded-2xl text-xs font-semibold transition inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleImportExcel}
            className="hidden"
          />
          <button
            type="button"
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl text-xs font-semibold transition inline-flex items-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer"
          >
            {importing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
            )}
            <span>{importing ? 'Mengimpor...' : 'Import Excel'}</span>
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

      {/* FORM TAMBAH PRODUK BARU */}
      <form
        onSubmit={handleAddProduct}
        className="bg-white p-4 sm:p-6 border border-slate-200/80 rounded-3xl shadow-sm space-y-5"
      >
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <Plus className="w-4 h-4 text-blue-600 shrink-0" />
          <h2 className="text-sm font-bold text-slate-900">Tambah Produk Baru</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Kode SKU *</label>
            <input
              type="text"
              required
              placeholder="DW-NPP-01"
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 uppercase placeholder:normal-case placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 transition"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-2">
            <label className="block text-xs font-semibold text-slate-600 mb-1">Nama Produk *</label>
            <input
              type="text"
              required
              placeholder="Cat Tembok Oplosan / Thinner A Special"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 transition"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Kategori Produk *
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500 transition"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Brand / Merek</label>
            <input
              type="text"
              placeholder="Eterna / Nippon Paint"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 transition"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Harga Jual Default (per 1 {unit}) *
            </label>
            <input
              type="number"
              min="0"
              required
              placeholder="100000"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 transition"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Harga Pokok / HPP (Rp) *
            </label>
            <input
              type="number"
              min="0"
              required
              placeholder="85000"
              value={costPrice}
              onChange={(e) => setCostPrice(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 transition"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Satuan Jual / Kemasan *
            </label>
            <select
              value={unit}
              onChange={(e) => handleUnitChange(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500 transition"
            >
              {UNITS.map((u) => (
                <option key={u.value} value={u.value}>
                  {u.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Input Alokasi Stok Awal, Harga Khusus & Varian Pecahan Per Cabang */}
        {outlets.length > 0 && (
          <div className="bg-slate-50 border border-slate-200/70 p-3.5 sm:p-4 rounded-2xl space-y-3">
            <div>
              <p className="text-xs font-bold text-slate-700">
                Alokasi Stok Awal, Harga Cabang &amp; Takaran Eceran:
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {isAddFractionUnit
                  ? getFractionHelperText(unit)
                  : 'Kosongkan kolom harga cabang jika ingin mengikuti Harga Jual Default di atas.'}
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {outlets.map((outlet) => {
                const branchVariants = initialVariants[outlet.id] || []
                return (
                  <div
                    key={outlet.id}
                    className="bg-white border border-slate-200/80 p-3.5 rounded-2xl space-y-2.5"
                  >
                    <p className="text-xs font-bold text-slate-800 truncate">{outlet.name}</p>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-medium text-slate-500 mb-1">
                          {getStockLabel(unit)}
                        </label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          placeholder="0"
                          value={initialStocks[outlet.id] || ''}
                          onChange={(e) => handleStockChange(outlet.id, e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-xl text-xs bg-slate-50 text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500 transition"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-medium text-slate-500 mb-1">
                          Harga/{unit}
                        </label>
                        <input
                          type="number"
                          min="0"
                          placeholder="Ikut default"
                          value={initialOutletPrices[outlet.id] || ''}
                          onChange={(e) => handleOutletPriceChange(outlet.id, e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-xl text-xs bg-slate-50 text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500 transition"
                        />
                      </div>
                    </div>

                    {isAddFractionUnit && (
                      <div className="pt-2 border-t border-slate-100 space-y-2">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold text-indigo-700 flex items-center gap-1">
                            <Scale className="w-3 h-3" />
                            <span>Varian Eceran ({unit})</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => addVariantRow(setInitialVariants, outlet.id)}
                            className="text-[10px] font-bold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-2 py-0.5 rounded-lg transition cursor-pointer"
                          >
                            + Tambah Varian
                          </button>
                        </div>

                        {branchVariants.length === 0 ? (
                          <p className="text-[10px] text-slate-400 italic">
                            Belum ada varian (klik + Tambah Varian)
                          </p>
                        ) : (
                          <div className="space-y-1.5">
                            <div className="grid grid-cols-12 gap-1 text-[9px] font-semibold text-slate-400 px-0.5">
                              <span className="col-span-4">Label</span>
                              <span className="col-span-3">Potong Stok</span>
                              <span className="col-span-4">Harga (Rp)</span>
                              <span className="col-span-1"></span>
                            </div>
                            {branchVariants.map((variant, idx) => (
                              <div key={idx} className="grid grid-cols-12 gap-1 items-center">
                                <input
                                  type="text"
                                  placeholder={getVariantLabelPlaceholder(unit)}
                                  value={variant.label}
                                  onChange={(e) =>
                                    updateVariantRow(
                                      setInitialVariants,
                                      outlet.id,
                                      idx,
                                      'label',
                                      e.target.value,
                                      unit
                                    )
                                  }
                                  className="col-span-4 px-1.5 py-1 border border-slate-200 rounded-lg text-[11px] bg-slate-50 text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500"
                                />
                                <input
                                  type="number"
                                  step="any"
                                  min="0"
                                  placeholder={getVariantQtyPlaceholder(unit)}
                                  value={variant.qty}
                                  onChange={(e) =>
                                    updateVariantRow(
                                      setInitialVariants,
                                      outlet.id,
                                      idx,
                                      'qty',
                                      e.target.value,
                                      unit
                                    )
                                  }
                                  className="col-span-3 px-1.5 py-1 border border-slate-200 rounded-lg text-[11px] bg-slate-50 text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500"
                                />
                                <input
                                  type="number"
                                  min="0"
                                  placeholder="20000"
                                  value={variant.price}
                                  onChange={(e) =>
                                    updateVariantRow(
                                      setInitialVariants,
                                      outlet.id,
                                      idx,
                                      'price',
                                      e.target.value,
                                      unit
                                    )
                                  }
                                  className="col-span-4 px-1.5 py-1 border border-slate-200 rounded-lg text-[11px] bg-slate-50 text-slate-800 font-semibold focus:outline-none focus:bg-white focus:border-blue-500"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    removeVariantRow(setInitialVariants, outlet.id, idx)
                                  }
                                  className="col-span-1 text-slate-400 hover:text-rose-600 flex justify-center cursor-pointer"
                                  title="Hapus varian"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full sm:w-auto px-5 py-2.5 bg-blue-600 text-white rounded-2xl text-xs font-semibold hover:bg-blue-500 active:scale-[0.99] transition disabled:opacity-50 shadow-md shadow-blue-600/20 inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          {submitting ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Menyimpan...</span>
            </>
          ) : (
            <>
              <Plus className="w-3.5 h-3.5" />
              <span>Simpan Produk &amp; Distribusi Stok</span>
            </>
          )}
        </button>
      </form>

      {/* FILTER & SEARCH BAR KATALOG */}
      <div className="bg-white border border-slate-200/80 rounded-3xl p-3.5 sm:p-4 shadow-sm flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Cari kode SKU, nama produk, atau merek..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 rounded-2xl pl-9 pr-3.5 py-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 transition"
          />
        </div>

        <select
          aria-label="Filter Kategori"
          value={filterCategory}
          onChange={(e) => setFilterCategory(e.target.value)}
          className="bg-slate-50 border border-slate-200 rounded-2xl px-3.5 py-2.5 text-xs font-semibold text-slate-700 focus:outline-none focus:bg-white focus:border-blue-500 transition cursor-pointer"
        >
          <option value="ALL">Semua Kategori</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {/* DAFTAR KATALOG MASTER */}
      <div className="bg-white border border-slate-200/80 rounded-3xl shadow-sm overflow-hidden">
        <div className="p-4 sm:px-6 border-b border-slate-100 flex items-center justify-between gap-2">
          <span className="font-bold text-xs sm:text-sm text-slate-800">
            Daftar Master Produk Perusahaan
          </span>
          <span className="text-[11px] font-semibold text-slate-400 shrink-0">
            {filteredProducts.length} produk
          </span>
        </div>

        {loading ? (
          <div className="p-5 space-y-3 animate-pulse">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-16 bg-slate-100 rounded-2xl" />
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="text-center py-14 px-4 space-y-1.5">
            <Package className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs sm:text-sm font-semibold text-slate-600">
              {products.length === 0 ? 'Belum ada produk terdaftar' : 'Produk tidak ditemukan'}
            </p>
            <p className="text-[11px] text-slate-400">
              {products.length === 0
                ? 'Tambahkan produk pertama Anda menggunakan formulir di atas atau Import Excel.'
                : 'Coba ubah kata kunci pencarian atau pilih kategori lain.'}
            </p>
          </div>
        ) : (
          <>
            {/* TAMPILAN MOBILE (< 768px): CARD LIST */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredProducts.map((p) => (
                <div key={p.id} className="p-3.5 min-[375px]:p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-lg">
                          {p.sku}
                        </span>
                        <span className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded-lg text-[10px] font-semibold">
                          {p.category || 'Cat & Coating'}
                        </span>
                      </div>
                      <h3 className="font-bold text-xs sm:text-sm text-slate-900 mt-1.5 break-words">
                        {p.name}
                      </h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Brand: <span className="font-medium text-slate-700">{p.brand || '-'}</span> •{' '}
                        <span className="uppercase font-semibold">{p.unit || 'pcs'}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 bg-slate-50 p-2.5 rounded-2xl text-[11px]">
                    <div>
                      <p className="text-[10px] text-slate-400">Harga Default</p>
                      <p className="font-bold text-slate-900 mt-0.5">
                        Rp {Number(p.price).toLocaleString('id-ID')}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] text-slate-400">Modal HPP</p>
                      <p className="font-semibold text-slate-600 mt-0.5">
                        Rp {Number(p.cost_price).toLocaleString('id-ID')}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(p)}
                      className="flex-1 inline-flex items-center justify-center gap-1 py-2 bg-amber-50 text-amber-700 border border-amber-200 rounded-2xl font-semibold text-xs hover:bg-amber-100 active:scale-[0.98] transition cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit Harga &amp; Stok</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete({ id: p.id, name: p.name })}
                      className="inline-flex items-center justify-center gap-1 px-3.5 py-2 bg-rose-50 text-rose-600 border border-rose-200 rounded-2xl font-semibold text-xs hover:bg-rose-100 active:scale-[0.98] transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* TAMPILAN DESKTOP / TABLET (>= 768px): TABEL */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold text-slate-500 uppercase">
                    <th className="py-3.5 px-5">SKU</th>
                    <th className="py-3.5 px-5">Nama Produk</th>
                    <th className="py-3.5 px-5">Kategori</th>
                    <th className="py-3.5 px-5">Brand</th>
                    <th className="py-3.5 px-5 text-right">Harga Default</th>
                    <th className="py-3.5 px-5 text-right">HPP</th>
                    <th className="py-3.5 px-5 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700 text-xs">
                  {filteredProducts.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-5 font-mono text-slate-500 whitespace-nowrap">
                        {p.sku}
                      </td>
                      <td className="py-3.5 px-5 font-bold text-slate-900">
                        <div>{p.name}</div>
                        <span className="text-[10px] font-medium text-slate-400 uppercase">
                          Satuan: {p.unit || 'pcs'}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 whitespace-nowrap">
                        <span className="px-2.5 py-1 bg-slate-100 text-slate-700 rounded-xl text-[11px] font-semibold border border-slate-200">
                          {p.category || 'Cat & Coating'}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-slate-600 whitespace-nowrap">
                        {p.brand || '-'}
                      </td>
                      <td className="py-3.5 px-5 text-right font-bold text-slate-900 whitespace-nowrap">
                        Rp {Number(p.price).toLocaleString('id-ID')}
                      </td>
                      <td className="py-3.5 px-5 text-right text-slate-500 whitespace-nowrap">
                        Rp {Number(p.cost_price).toLocaleString('id-ID')}
                      </td>
                      <td className="py-3.5 px-5 text-center space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(p)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-amber-50 text-amber-700 border border-amber-200 rounded-xl font-semibold text-xs hover:bg-amber-100 transition cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete({ id: p.id, name: p.name })}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-rose-50 text-rose-600 border border-rose-200 rounded-xl font-semibold text-xs hover:bg-rose-100 transition cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Hapus</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* MODAL EDIT PRODUK */}
      {editingProduct && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 min-[375px]:p-4 z-50">
          <div className="bg-white rounded-3xl p-4 min-[375px]:p-5 sm:p-6 max-w-4xl w-full space-y-4 shadow-xl max-h-[92dvh] overflow-y-auto border border-slate-200">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                Edit Master Produk, Harga &amp; Varian Eceran Cabang
              </h3>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="text-slate-400 hover:text-slate-700 p-1.5 rounded-xl hover:bg-slate-100 transition cursor-pointer"
                aria-label="Tutup modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUpdateProduct} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Kode SKU *
                  </label>
                  <input
                    type="text"
                    value={editSku}
                    onChange={(e) => setEditSku(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 uppercase focus:outline-none focus:bg-white focus:border-blue-500 transition"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Nama Produk *
                  </label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500 transition"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Kategori *
                  </label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500 transition"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Brand / Merek
                  </label>
                  <input
                    type="text"
                    value={editBrand}
                    onChange={(e) => setEditBrand(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500 transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Satuan Kemasan *
                  </label>
                  <select
                    value={editUnit}
                    onChange={(e) => handleEditUnitChange(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500 transition"
                  >
                    {UNITS.map((u) => (
                      <option key={u.value} value={u.value}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Harga Jual Default (per 1 {editUnit}) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500 transition"
                    required
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Harga Pokok / HPP Baru (Rp) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={editCostPrice}
                    onChange={(e) => setEditCostPrice(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500 transition"
                    required
                  />
                </div>
              </div>

              {/* Edit Stok, Harga Khusus & Varian Pecahan per Cabang */}
              {outlets.length > 0 && (
                <div className="bg-slate-50 border border-slate-200/70 p-3.5 sm:p-4 rounded-2xl space-y-3">
                  <div>
                    <p className="text-xs font-bold text-slate-700">
                      Penyesuaian Stok, Harga Jual &amp; Varian Eceran per Cabang:
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {isEditFractionUnit
                        ? getFractionHelperText(editUnit)
                        : 'Kosongkan harga cabang jika ingin mengikuti Harga Jual Default.'}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {outlets.map((outlet) => {
                      const branchVariants = editVariants[outlet.id] || []
                      return (
                        <div
                          key={outlet.id}
                          className="bg-white border border-slate-200/80 p-3.5 rounded-2xl space-y-2.5"
                        >
                          <p className="text-xs font-bold text-slate-800 truncate">{outlet.name}</p>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[10px] font-medium text-slate-500 mb-1">
                                {getStockLabel(editUnit)}
                              </label>
                              <input
                                type="number"
                                step="any"
                                min="0"
                                value={editStocks[outlet.id] ?? 0}
                                onChange={(e) => handleEditStockChange(outlet.id, e.target.value)}
                                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-xl text-xs bg-slate-50 text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500 transition"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-medium text-slate-500 mb-1">
                                Harga/{editUnit}
                              </label>
                              <input
                                type="number"
                                min="0"
                                placeholder="Default"
                                value={editOutletPrices[outlet.id] ?? ''}
                                onChange={(e) =>
                                  handleEditOutletPriceChange(outlet.id, e.target.value)
                                }
                                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-xl text-xs bg-slate-50 text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500 transition"
                              />
                            </div>
                          </div>

                          {isEditFractionUnit && (
                            <div className="pt-2 border-t border-slate-100 space-y-2">
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-[10px] font-bold text-indigo-700 flex items-center gap-1">
                                  <Scale className="w-3 h-3" />
                                  <span>Varian Eceran ({editUnit})</span>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => addVariantRow(setEditVariants, outlet.id)}
                                  className="text-[10px] font-bold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-2 py-0.5 rounded-lg transition cursor-pointer"
                                >
                                  + Tambah Varian
                                </button>
                              </div>

                              {branchVariants.length === 0 ? (
                                <p className="text-[10px] text-slate-400 italic">
                                  Belum ada varian (klik + Tambah Varian)
                                </p>
                              ) : (
                                <div className="space-y-1.5">
                                  <div className="grid grid-cols-12 gap-1 text-[9px] font-semibold text-slate-400 px-0.5">
                                    <span className="col-span-4">Label</span>
                                    <span className="col-span-3">Potong Stok</span>
                                    <span className="col-span-4">Harga (Rp)</span>
                                    <span className="col-span-1"></span>
                                  </div>
                                  {branchVariants.map((variant, idx) => (
                                    <div key={idx} className="grid grid-cols-12 gap-1 items-center">
                                      <input
                                        type="text"
                                        placeholder={getVariantLabelPlaceholder(editUnit)}
                                        value={variant.label}
                                        onChange={(e) =>
                                          updateVariantRow(
                                            setEditVariants,
                                            outlet.id,
                                            idx,
                                            'label',
                                            e.target.value,
                                            editUnit
                                          )
                                        }
                                        className="col-span-4 px-1.5 py-1 border border-slate-200 rounded-lg text-[11px] bg-slate-50 text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500"
                                      />
                                      <input
                                        type="number"
                                        step="any"
                                        min="0"
                                        placeholder={getVariantQtyPlaceholder(editUnit)}
                                        value={variant.qty}
                                        onChange={(e) =>
                                          updateVariantRow(
                                            setEditVariants,
                                            outlet.id,
                                            idx,
                                            'qty',
                                            e.target.value,
                                            editUnit
                                          )
                                        }
                                        className="col-span-3 px-1.5 py-1 border border-slate-200 rounded-lg text-[11px] bg-slate-50 text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500"
                                      />
                                      <input
                                        type="number"
                                        min="0"
                                        placeholder="20000"
                                        value={variant.price}
                                        onChange={(e) =>
                                          updateVariantRow(
                                            setEditVariants,
                                            outlet.id,
                                            idx,
                                            'price',
                                            e.target.value,
                                            editUnit
                                          )
                                        }
                                        className="col-span-4 px-1.5 py-1 border border-slate-200 rounded-lg text-[11px] bg-slate-50 text-slate-800 font-semibold focus:outline-none focus:bg-white focus:border-blue-500"
                                      />
                                      <button
                                        type="button"
                                        onClick={() =>
                                          removeVariantRow(setEditVariants, outlet.id, idx)
                                        }
                                        className="col-span-1 text-slate-400 hover:text-rose-600 flex justify-center cursor-pointer"
                                        title="Hapus varian"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  disabled={updating}
                  className="flex-1 py-2.5 bg-blue-600 text-white rounded-2xl text-xs font-semibold hover:bg-blue-500 active:scale-[0.99] transition shadow-md shadow-blue-600/20 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {updating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{updating ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="px-4 py-2.5 bg-slate-100 text-slate-600 rounded-2xl text-xs font-semibold hover:bg-slate-200 transition cursor-pointer"
                >
                  Batal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL KONFIRMASI HAPUS PRODUK */}
      {confirmDelete && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 min-[375px]:p-4 z-50">
          <div className="bg-white rounded-3xl p-4 min-[375px]:p-5 sm:p-6 max-w-sm w-full space-y-4 shadow-xl border border-slate-200">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900">Hapus Produk dari Katalog?</h3>
                <p className="text-xs text-slate-500 mt-1 break-words">
                  Produk <span className="font-bold text-slate-800">{confirmDelete.name}</span> dan
                  alokasi stoknya di semua cabang akan dihapus permanen.
                </p>
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={executeDeleteProduct}
                disabled={deletingId === confirmDelete.id}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-500 active:scale-[0.99] text-white rounded-2xl text-xs font-semibold transition disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {deletingId === confirmDelete.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{deletingId === confirmDelete.id ? 'Menghapus...' : 'Ya, Hapus Produk'}</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                disabled={deletingId === confirmDelete.id}
                className="px-4 py-2.5 bg-slate-100 text-slate-600 rounded-2xl text-xs font-semibold hover:bg-slate-200 transition cursor-pointer"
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
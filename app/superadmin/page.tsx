'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import {
  ShieldCheck,
  Store,
  Building2,
  Users,
  Package,
  Search,
  CheckCircle2,
  XCircle,
  AlertCircle,
  X,
  Eye,
  EyeOff,
  Power,
  Crown,
  Calendar,
  Loader2,
  RefreshCw,
  Mail,
  Phone,
  MapPin,
  Plus,
  Edit3,
  Trash2,
  AlertTriangle,
  KeyRound,
} from 'lucide-react'

interface CompanyTenant {
  id: string
  name: string
  owner_email: string
  is_active: boolean
  subscription_plan: string
  max_outlets: number
  created_at: string
  outlets_count: number
  users_count: number
  products_count: number
  owner_name: string
}

interface TenantDetail {
  outlets: { id: string; name: string; address?: string | null; phone?: string | null }[]
  users: { id: string; name?: string | null; email: string; role: string }[]
}

export default function SuperadminDashboardPage() {
  const router = useRouter()
  const [authorized, setAuthorized] = useState(false)
  const [loading, setLoading] = useState(true)
  const [tenants, setTenants] = useState<CompanyTenant[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'SUSPENDED'>('ALL')
  const [planFilter, setPlanFilter] = useState<'ALL' | 'starter' | 'pro' | 'enterprise'>('ALL')
  const [updatingId, setUpdatingId] = useState<string | null>(null)

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  )

  // Modal Detail Tenant
  const [selectedTenant, setSelectedTenant] = useState<CompanyTenant | null>(null)
  const [tenantDetail, setTenantDetail] = useState<TenantDetail>({ outlets: [], users: [] })
  const [loadingDetail, setLoadingDetail] = useState(false)

  // Modal Reset Password User + Master PIN
  const [resetTargetUser, setResetTargetUser] = useState<{
    id: string
    name?: string | null
    email: string
    role: string
  } | null>(null)
  const [newPasswordInput, setNewPasswordInput] = useState('')
  const [masterPinInput, setMasterPinInput] = useState('')
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showMasterPin, setShowMasterPin] = useState(false)
  const [resettingPassword, setResettingPassword] = useState(false)

  // Modal Create Merchant Baru
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [creatingTenant, setCreatingTenant] = useState(false)
  const [createForm, setCreateForm] = useState({
    companyName: '',
    ownerName: '',
    ownerEmail: '',
    ownerPassword: '',
    outletName: 'Cabang Pusat',
    outletAddress: '',
    outletPhone: '',
    plan: 'pro',
    maxOutlets: 5,
  })

  // Modal Edit Tenant
  const [editingTenant, setEditingTenant] = useState<CompanyTenant | null>(null)
  const [savingEdit, setSavingEdit] = useState(false)
  const [editForm, setEditForm] = useState({
    name: '',
    subscription_plan: 'pro',
    max_outlets: 5,
  })

  // Modal Delete Tenant (Konfirmasi Ketik Nama)
  const [deletingTenant, setDeletingTenant] = useState<CompanyTenant | null>(null)
  const [deleteConfirmText, setDeleteConfirmText] = useState('')
  const [isDeleting, setIsDeleting] = useState(false)

  const showFeedback = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message })
    setTimeout(() => {
      setFeedback((prev) => (prev?.message === message ? null : prev))
    }, 5500)
  }

  const verifyAndLoadData = useCallback(async () => {
    try {
      setLoading(true)
      const {
        data: { session },
      } = await supabase.auth.getSession()

      if (!session?.user?.email) {
        router.replace('/login')
        return
      }

      const { data: me, error: meError } = await supabase
        .from('users')
        .select('role')
        .eq('email', session.user.email)
        .maybeSingle()

      if (meError || me?.role !== 'superadmin') {
        router.replace('/pos')
        return
      }

      setAuthorized(true)

      const [compRes, outRes, userRes, prodRes] = await Promise.all([
        supabase.from('companies').select('*').order('created_at', { ascending: false }),
        supabase.from('outlets').select('id, company_id'),
        supabase.from('users').select('id, company_id, email, name, role'),
        supabase.from('products').select('id, company_id'),
      ])

      if (compRes.error) throw compRes.error

      const companies = compRes.data || []
      const outlets = outRes.data || []
      const users = userRes.data || []
      const products = prodRes.data || []

      const enriched: CompanyTenant[] = companies.map((comp: any) => {
        const compOutlets = outlets.filter((o: any) => o.company_id === comp.id)
        const compUsers = users.filter((u: any) => u.company_id === comp.id)
        const compProds = products.filter((p: any) => p.company_id === comp.id)
        const owner =
          compUsers.find((u: any) => u.role === 'owner') ||
          compUsers.find((u: any) => u.role === 'admin') ||
          compUsers[0]

        return {
          id: comp.id,
          name: comp.name || 'Tanpa Nama',
          owner_email: comp.owner_email || owner?.email || '-',
          is_active: comp.is_active !== false,
          subscription_plan: comp.subscription_plan || 'pro',
          max_outlets: comp.max_outlets || 5,
          created_at: comp.created_at,
          outlets_count: compOutlets.length,
          users_count: compUsers.length,
          products_count: compProds.length,
          owner_name: owner?.name || comp.owner_email?.split('@')[0] || '-',
        }
      })

      setTenants(enriched)
    } catch (err: any) {
      showFeedback('error', err.message || 'Gagal memuat data Superadmin.')
    } finally {
      setLoading(false)
    }
  }, [router])

  useEffect(() => {
    verifyAndLoadData()
  }, [verifyAndLoadData])

  // CREATE MERCHANT BARU
  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault()
    setCreatingTenant(true)
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session?.access_token) throw new Error('Sesi login tidak ditemukan.')

      const res = await fetch('/api/superadmin/tenants', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify(createForm),
      })

      const result = await res.json()
      if (!res.ok) throw new Error(result.error || 'Gagal mendaftarkan merchant.')

      showFeedback('success', result.message)
      setIsCreateOpen(false)
      setCreateForm({
        companyName: '',
        ownerName: '',
        ownerEmail: '',
        ownerPassword: '',
        outletName: 'Cabang Pusat',
        outletAddress: '',
        outletPhone: '',
        plan: 'pro',
        maxOutlets: 5,
      })
      verifyAndLoadData()
    } catch (err: any) {
      showFeedback('error', err.message)
    } finally {
      setCreatingTenant(false)
    }
  }

  // EDIT MERCHANT
  const openEditModal = (tenant: CompanyTenant) => {
    setEditingTenant(tenant)
    setEditForm({
      name: tenant.name,
      subscription_plan: tenant.subscription_plan,
      max_outlets: tenant.max_outlets,
    })
  }

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingTenant) return
    setSavingEdit(true)
    try {
      const { error } = await supabase
        .from('companies')
        .update({
          name: editForm.name.trim(),
          subscription_plan: editForm.subscription_plan,
          max_outlets: Math.max(1, Number(editForm.max_outlets) || 1),
        })
        .eq('id', editingTenant.id)

      if (error) throw error

      showFeedback('success', `Data merchant "${editForm.name}" berhasil diperbarui.`)
      setEditingTenant(null)
      verifyAndLoadData()
    } catch (err: any) {
      showFeedback('error', `Gagal menyimpan perubahan: ${err.message}`)
    } finally {
      setSavingEdit(false)
    }
  }

  // SUSPEND / AKTIFKAN
  const handleToggleActive = async (tenant: CompanyTenant) => {
    const nextStatus = !tenant.is_active
    setUpdatingId(tenant.id)
    try {
      const { error } = await supabase
        .from('companies')
        .update({ is_active: nextStatus })
        .eq('id', tenant.id)

      if (error) throw error

      setTenants((prev) =>
        prev.map((t) => (t.id === tenant.id ? { ...t, is_active: nextStatus } : t))
      )
      showFeedback(
        'success',
        `Merchant "${tenant.name}" berhasil ${nextStatus ? 'diaktifkan kembali' : 'disuspend'}.`
      )
    } catch (err: any) {
      showFeedback('error', `Gagal mengubah status merchant: ${err.message}`)
    } finally {
      setUpdatingId(null)
    }
  }

  // UBAH PAKET CEPAT
  const handleChangePlan = async (tenant: CompanyTenant, newPlan: string) => {
    const maxMap: Record<string, number> = {
      starter: 1,
      pro: 5,
      enterprise: 99,
    }
    const nextMaxOutlets = maxMap[newPlan] || 5

    setUpdatingId(tenant.id)
    try {
      const { error } = await supabase
        .from('companies')
        .update({
          subscription_plan: newPlan,
          max_outlets: nextMaxOutlets,
        })
        .eq('id', tenant.id)

      if (error) throw error

      setTenants((prev) =>
        prev.map((t) =>
          t.id === tenant.id
            ? { ...t, subscription_plan: newPlan, max_outlets: nextMaxOutlets }
            : t
        )
      )
      showFeedback('success', `Paket "${tenant.name}" diperbarui ke ${newPlan.toUpperCase()}.`)
    } catch (err: any) {
      showFeedback('error', `Gagal mengubah paket: ${err.message}`)
    } finally {
      setUpdatingId(null)
    }
  }

  // DELETE PERMANEN TENANT
  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!deletingTenant) return
    if (deleteConfirmText.trim() !== deletingTenant.name.trim()) {
      showFeedback('error', 'Nama merchant konfirmasi tidak sesuai.')
      return
    }

    setIsDeleting(true)
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session?.access_token) throw new Error('Sesi login tidak ditemukan.')

      const res = await fetch(`/api/superadmin/tenants?companyId=${deletingTenant.id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      })

      const result = await res.json()
      if (!res.ok) throw new Error(result.error || 'Gagal menghapus merchant.')

      showFeedback('success', result.message)
      setDeletingTenant(null)
      setDeleteConfirmText('')
      verifyAndLoadData()
    } catch (err: any) {
      showFeedback('error', err.message)
    } finally {
      setIsDeleting(false)
    }
  }

  // RESET PASSWORD USER + MASTER PIN
  const openResetPasswordModal = (u: {
    id: string
    name?: string | null
    email: string
    role: string
  }) => {
    setResetTargetUser(u)
    setNewPasswordInput('')
    setMasterPinInput('')
    setShowNewPassword(false)
    setShowMasterPin(false)
  }

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!resetTargetUser) return

    setResettingPassword(true)
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session?.access_token) throw new Error('Sesi login tidak ditemukan.')

      const res = await fetch('/api/superadmin/reset-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          targetUserId: resetTargetUser.id,
          newPassword: newPasswordInput,
          masterPin: masterPinInput,
        }),
      })

      const result = await res.json()
      if (!res.ok) throw new Error(result.error || 'Gagal mereset password.')

      showFeedback(
        'success',
        `Password untuk ${resetTargetUser.email} (${resetTargetUser.role}) berhasil direset.`
      )
      setResetTargetUser(null)
      setNewPasswordInput('')
      setMasterPinInput('')
    } catch (err: any) {
      showFeedback('error', err.message)
    } finally {
      setResettingPassword(false)
    }
  }

  // DETAIL TENANT
  const handleOpenDetail = async (tenant: CompanyTenant) => {
    setSelectedTenant(tenant)
    setLoadingDetail(true)
    try {
      const [outRes, userRes] = await Promise.all([
        supabase
          .from('outlets')
          .select('id, name, address, phone')
          .eq('company_id', tenant.id)
          .order('name'),
        supabase
          .from('users')
          .select('id, name, email, role')
          .eq('company_id', tenant.id)
          .order('role'),
      ])
      setTenantDetail({
        outlets: outRes.data || [],
        users: userRes.data || [],
      })
    } finally {
      setLoadingDetail(false)
    }
  }

  if (!authorized && loading) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-slate-50">
        <div className="flex items-center gap-2.5 text-xs font-semibold text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
          <span>Memverifikasi Akses Superadmin MatrixPaint...</span>
        </div>
      </div>
    )
  }

  if (!authorized) return null

  const totalOutlets = tenants.reduce((sum, t) => sum + t.outlets_count, 0)
  const totalUsers = tenants.reduce((sum, t) => sum + t.users_count, 0)
  const totalProducts = tenants.reduce((sum, t) => sum + t.products_count, 0)
  const activeCount = tenants.filter((t) => t.is_active).length

  const filteredTenants = tenants.filter((t) => {
    if (statusFilter === 'ACTIVE' && !t.is_active) return false
    if (statusFilter === 'SUSPENDED' && t.is_active) return false
    if (planFilter !== 'ALL' && t.subscription_plan !== planFilter) return false

    const q = searchQuery.toLowerCase().trim()
    if (!q) return true

    return (
      t.name.toLowerCase().includes(q) ||
      t.owner_email.toLowerCase().includes(q) ||
      t.owner_name.toLowerCase().includes(q)
    )
  })

  return (
    <div className="p-3 min-[375px]:p-4 sm:p-6 lg:p-8 pb-24 md:pb-8 max-w-7xl mx-auto space-y-5 sm:space-y-6">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-[10px] font-bold uppercase tracking-wider mb-1.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>MatrixPaint HQ • Principal Authority</span>
          </div>
          <h1 className="text-lg min-[375px]:text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Superadmin Command Center
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
            Otoritas penuh pengelolaan tenant: registrasi klien baru, kuota cabang, paket langganan, suspend, hingga terminasi akun.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={verifyAndLoadData}
            disabled={loading}
            className="px-3.5 py-2.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold transition inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 active:scale-[0.99] text-white rounded-xl text-xs font-bold transition inline-flex items-center justify-center gap-1.5 shadow-md shadow-blue-600/20 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Daftarkan Merchant Baru</span>
          </button>
        </div>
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

      {/* KPI GLOBAL */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 mb-1.5">
            <span className="text-[11px] font-bold uppercase text-slate-500">Total Merchant</span>
            <Store className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">{tenants.length}</p>
          <p className="text-[11px] text-emerald-600 font-semibold mt-0.5">
            {activeCount} aktif • {tenants.length - activeCount} suspend
          </p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 mb-1.5">
            <span className="text-[11px] font-bold uppercase text-slate-500">Total Cabang</span>
            <Building2 className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">{totalOutlets}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">Outlet terhubung ke cloud</p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 mb-1.5">
            <span className="text-[11px] font-bold uppercase text-slate-500">Total Akun Staf</span>
            <Users className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">{totalUsers}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">Owner, Admin, Kasir, Gudang</p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 mb-1.5">
            <span className="text-[11px] font-bold uppercase text-slate-500">Total SKU Produk</span>
            <Package className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">
            {totalProducts.toLocaleString('id-ID')}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">Katalog lintas merchant</p>
        </div>
      </div>

      {/* FILTER & SEARCH */}
      <div className="bg-white border border-slate-200/90 p-3.5 sm:p-4 rounded-2xl shadow-sm flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Cari nama toko/perusahaan atau email owner..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            {[
              { id: 'ALL', label: 'Semua' },
              { id: 'ACTIVE', label: 'Aktif' },
              { id: 'SUSPENDED', label: 'Suspend' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id as any)}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter Paket Langganan"
            value={planFilter}
            onChange={(e) => setPlanFilter(e.target.value as any)}
            className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:border-blue-500"
          >
            <option value="ALL">Semua Paket</option>
            <option value="starter">Paket Starter</option>
            <option value="pro">Paket Pro</option>
            <option value="enterprise">Paket Enterprise</option>
          </select>
        </div>
      </div>

      {/* TABEL DAFTAR MERCHANT */}
      <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-14 bg-slate-100 rounded-xl" />
            ))}
          </div>
        ) : filteredTenants.length === 0 ? (
          <div className="py-16 px-4 text-center space-y-1.5">
            <Store className="w-9 h-9 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-600">Tidak ada merchant ditemukan</p>
            <p className="text-xs text-slate-400">
              Klik tombol &ldquo;Daftarkan Merchant Baru&rdquo; untuk menambah klien toko baru.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase">
                  <th className="py-3.5 px-4">Merchant / Toko</th>
                  <th className="py-3.5 px-4">Owner / Kontak</th>
                  <th className="py-3.5 px-4">Paket Langganan</th>
                  <th className="py-3.5 px-4 text-center">Kapasitas &amp; Data</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Kontrol Otoritas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTenants.map((tenant) => (
                  <tr key={tenant.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3.5 px-4">
                      <p className="font-bold text-slate-900">{tenant.name}</p>
                      <p className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
                        <Calendar className="w-3 h-3" />
                        <span>
                          Terdaftar:{' '}
                          {tenant.created_at
                            ? new Date(tenant.created_at).toLocaleDateString('id-ID', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })
                            : '-'}
                        </span>
                      </p>
                    </td>

                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-slate-800">{tenant.owner_name}</p>
                      <p className="text-[11px] text-slate-500">{tenant.owner_email}</p>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        <select
                          aria-label={`Paket langganan ${tenant.name}`}
                          disabled={updatingId === tenant.id}
                          value={tenant.subscription_plan}
                          onChange={(e) => handleChangePlan(tenant, e.target.value)}
                          className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-700 uppercase focus:outline-none focus:border-blue-500 cursor-pointer"
                        >
                          <option value="starter">Starter (1 Cabang)</option>
                          <option value="pro">Pro (5 Cabang)</option>
                          <option value="enterprise">Enterprise (Unlimited)</option>
                        </select>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded-md font-bold text-[11px]">
                        {tenant.outlets_count}/{tenant.max_outlets} Cabang
                      </span>{' '}
                      <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded-md font-semibold text-[11px]">
                        {tenant.users_count} Staf
                      </span>{' '}
                      <span className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded-md font-semibold text-[11px]">
                        {tenant.products_count} SKU
                      </span>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {tenant.is_active ? (
                        <span className="px-2.5 py-1 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-full text-[11px] font-bold inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> Aktif
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 bg-rose-50 border border-rose-200 text-rose-700 rounded-full text-[11px] font-bold inline-flex items-center gap-1">
                          <XCircle className="w-3 h-3" /> Suspend
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleOpenDetail(tenant)}
                          title="Inspeksi Cabang & Staf"
                          className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditModal(tenant)}
                          title="Edit Profil & Kuota Cabang"
                          className="p-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200/80 rounded-lg transition cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          disabled={updatingId === tenant.id}
                          onClick={() => handleToggleActive(tenant)}
                          title={tenant.is_active ? 'Suspend Merchant' : 'Aktifkan Merchant'}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition disabled:opacity-50 cursor-pointer ${
                            tenant.is_active
                              ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                              : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                          }`}
                        >
                          <Power className="w-3 h-3" />
                          <span>{tenant.is_active ? 'Suspend' : 'Aktifkan'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setDeletingTenant(tenant)
                            setDeleteConfirmText('')
                          }}
                          title="Hapus Permanen Merchant"
                          className="p-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* MODAL 1: DAFTARKAN MERCHANT BARU (ONBOARDING KLIEN)               */}
      {/* ================================================================= */}
      {isCreateOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl p-5 sm:p-6 max-w-lg w-full space-y-4 shadow-2xl border border-slate-200 max-h-[92dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Store className="w-4 h-4 text-blue-600" />
                  <span>Daftarkan Merchant / Klien Baru</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Otomatis membuat Perusahaan, Cabang Pusat, dan Akun Login Owner.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateTenant} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Nama Perusahaan / Toko Cat *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Toko Cat Warna Abadi"
                  value={createForm.companyName}
                  onChange={(e) => setCreateForm({ ...createForm, companyName: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:bg-white focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Nama Lengkap Owner *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Bpk. Hendra"
                    value={createForm.ownerName}
                    onChange={(e) => setCreateForm({ ...createForm, ownerName: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:bg-white focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Email Login Owner *
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="owner@tokocat.com"
                    value={createForm.ownerEmail}
                    onChange={(e) => setCreateForm({ ...createForm, ownerEmail: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:bg-white focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1">
                  <KeyRound className="w-3.5 h-3.5 text-slate-400" />
                  <span>Password Awal Owner (Minimal 6 Karakter) *</span>
                </label>
                <input
                  type="text"
                  required
                  minLength={6}
                  placeholder="Buat password awal untuk diserahkan ke klien"
                  value={createForm.ownerPassword}
                  onChange={(e) => setCreateForm({ ...createForm, ownerPassword: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-blue-500"
                />
              </div>

              <div className="bg-slate-50 border border-slate-200/80 p-3 rounded-xl space-y-3">
                <p className="text-[11px] font-bold text-slate-500 uppercase">
                  Cabang Pertama &amp; Paket Langganan
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Nama Cabang Pusat *
                    </label>
                    <input
                      type="text"
                      required
                      value={createForm.outletName}
                      onChange={(e) => setCreateForm({ ...createForm, outletName: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">No. Telepon</label>
                    <input
                      type="text"
                      placeholder="0812xxxxxxxx"
                      value={createForm.outletPhone}
                      onChange={(e) => setCreateForm({ ...createForm, outletPhone: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Alamat Cabang</label>
                  <input
                    type="text"
                    placeholder="Jl. Raya Utama No. 12..."
                    value={createForm.outletAddress}
                    onChange={(e) => setCreateForm({ ...createForm, outletAddress: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Paket</label>
                    <select
                      value={createForm.plan}
                      onChange={(e) => {
                        const p = e.target.value
                        const map: Record<string, number> = { starter: 1, pro: 5, enterprise: 99 }
                        setCreateForm({
                          ...createForm,
                          plan: p,
                          maxOutlets: map[p] || 5,
                        })
                      }}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-bold text-slate-800 uppercase focus:outline-none focus:border-blue-500"
                    >
                      <option value="starter">Starter</option>
                      <option value="pro">Pro</option>
                      <option value="enterprise">Enterprise</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Kuota Maks. Cabang
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={createForm.maxOutlets}
                      onChange={(e) =>
                        setCreateForm({
                          ...createForm,
                          maxOutlets: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-bold text-slate-900 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={creatingTenant}
                  className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-bold inline-flex items-center gap-1.5 shadow-md shadow-blue-600/20 disabled:opacity-50 cursor-pointer"
                >
                  {creatingTenant && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{creatingTenant ? 'Membuat Akun...' : 'Buat Merchant & Owner'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 2: EDIT PROFIL & KUOTA CABANG MERCHANT                      */}
      {/* ================================================================= */}
      {editingTenant && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl p-5 sm:p-6 max-w-md w-full space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">Edit Pengaturan Merchant</h3>
              <button
                type="button"
                onClick={() => setEditingTenant(null)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Nama Perusahaan / Toko
                </label>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:bg-white focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Paket Langganan</label>
                  <select
                    value={editForm.subscription_plan}
                    onChange={(e) =>
                      setEditForm({ ...editForm, subscription_plan: e.target.value })
                    }
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 uppercase focus:outline-none focus:border-blue-500"
                  >
                    <option value="starter">Starter</option>
                    <option value="pro">Pro</option>
                    <option value="enterprise">Enterprise</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Kuota Maks. Cabang
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={editForm.max_outlets}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        max_outlets: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingTenant(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {savingEdit && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Simpan Perubahan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 3: HAPUS PERMANEN MERCHANT (KONFIRMASI NAMA TOKO)           */}
      {/* ================================================================= */}
      {deletingTenant && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl p-5 sm:p-6 max-w-md w-full space-y-4 shadow-2xl border border-rose-200">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Hapus Permanen Merchant?</h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Seluruh data milik <strong className="text-slate-900">{deletingTenant.name}</strong>{' '}
                  (cabang, stok, transaksi, PO, supplier, serta akun login Owner &amp; seluruh staf) akan dihapus permanen dan tidak dapat dipulihkan.
                </p>
              </div>
            </div>

            <form onSubmit={handleConfirmDelete} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Ketik <span className="font-mono font-bold text-rose-600">{deletingTenant.name}</span> untuk mengonfirmasi:
                </label>
                <input
                  type="text"
                  required
                  placeholder={deletingTenant.name}
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-rose-200 rounded-xl text-slate-900 focus:outline-none focus:bg-white focus:border-rose-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDeletingTenant(null)}
                  disabled={isDeleting}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={
                    isDeleting || deleteConfirmText.trim() !== deletingTenant.name.trim()
                  }
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl font-bold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                >
                  {isDeleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isDeleting ? 'Menghapus...' : 'Hapus Permanen'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 4: INSPEKSI DETAIL CABANG & AKUN USER (READ-ONLY)           */}
      {/* ================================================================= */}
      {selectedTenant && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl p-5 sm:p-6 max-w-xl w-full space-y-4 shadow-2xl border border-slate-200 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-900">{selectedTenant.name}</h3>
                  <span className="px-2 py-0.5 bg-amber-50 border border-amber-200 text-amber-700 rounded text-[10px] font-bold uppercase">
                    {selectedTenant.subscription_plan}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Company ID: <span className="font-mono text-slate-700">{selectedTenant.id}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTenant(null)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {loadingDetail ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                <span>Memuat rincian cabang dan pengguna...</span>
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                <div>
                  <p className="text-[11px] font-bold text-slate-500 uppercase mb-2">
                    Daftar Cabang ({tenantDetail.outlets.length} / {selectedTenant.max_outlets})
                  </p>
                  {tenantDetail.outlets.length === 0 ? (
                    <p className="text-slate-400 italic bg-slate-50 p-3 rounded-xl border border-slate-100">
                      Belum ada cabang terdaftar pada merchant ini.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {tenantDetail.outlets.map((o) => (
                        <div
                          key={o.id}
                          className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl flex items-start justify-between gap-2"
                        >
                          <div className="space-y-0.5">
                            <p className="font-bold text-slate-800">{o.name}</p>
                            {o.address && (
                              <p className="text-[11px] text-slate-500 flex items-center gap-1">
                                <MapPin className="w-3 h-3 shrink-0" />
                                <span>{o.address}</span>
                              </p>
                            )}
                          </div>
                          {o.phone && (
                            <span className="text-[11px] text-slate-600 font-medium flex items-center gap-1 shrink-0">
                              <Phone className="w-3 h-3 text-slate-400" />
                              {o.phone}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <p className="text-[11px] font-bold text-slate-500 uppercase mb-2">
                    Akun Pengguna Terdaftar ({tenantDetail.users.length})
                  </p>
                  {tenantDetail.users.length === 0 ? (
                    <p className="text-slate-400 italic bg-slate-50 p-3 rounded-xl border border-slate-100">
                      Belum ada akun pengguna terdaftar.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {tenantDetail.users.map((u) => (
                        <div
                          key={u.id}
                          className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-slate-800 truncate">
                              {u.name || u.email}
                            </p>
                            <p className="text-[11px] text-slate-500 flex items-center gap-1 truncate">
                              <Mail className="w-3 h-3 shrink-0" />
                              <span>{u.email}</span>
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="px-2 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 rounded-md text-[10px] font-bold uppercase">
                              {u.role}
                            </span>
                            <button
                              type="button"
                              onClick={() => openResetPasswordModal(u)}
                              className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                            >
                              <KeyRound className="w-3 h-3" />
                              <span>Reset Pass</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSelectedTenant(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 5: RESET PASSWORD USER + MASTER PIN SUPERADMIN              */}
      {/* ================================================================= */}
      {resetTargetUser && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl p-5 sm:p-6 max-w-md w-full space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4 text-amber-600" />
                  <span>Reset Password Akun</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  <strong className="text-slate-800">{resetTargetUser.email}</strong> (
                  <span className="uppercase">{resetTargetUser.role}</span>)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetTargetUser(null)}
                disabled={resettingPassword}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleResetPassword} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Password Baru (Minimal 6 Karakter) *
                </label>
                <div className="relative">
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    placeholder="Masukkan password baru"
                    value={newPasswordInput}
                    onChange={(e) => setNewPasswordInput(e.target.value)}
                    className="w-full px-3.5 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                    aria-label="Lihat atau sembunyikan password baru"
                  >
                    {showNewPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Master PIN Superadmin *
                </label>
                <div className="relative">
                  <input
                    type={showMasterPin ? 'text' : 'password'}
                    required
                    placeholder="Masukkan Master PIN Superadmin"
                    value={masterPinInput}
                    onChange={(e) => setMasterPinInput(e.target.value)}
                    className="w-full px-3.5 pr-10 py-2.5 bg-slate-50 border border-amber-200 rounded-xl font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-amber-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowMasterPin((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                    aria-label="Lihat atau sembunyikan Master PIN"
                  >
                    {showMasterPin ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setResetTargetUser(null)}
                  disabled={resettingPassword}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={resettingPassword}
                  className="px-5 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {resettingPassword && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{resettingPassword ? 'Mereset...' : 'Reset Password'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
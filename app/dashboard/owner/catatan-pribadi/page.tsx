'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import {
  NotebookPen,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  Trash2,
  X,
  Loader2,
  Wallet,
  Phone,
  Calendar,
  AlertCircle,
  Users,
  UserPlus,
  ChevronDown,
  ChevronUp,
  StickyNote,
} from 'lucide-react'

interface PersonalNote {
  id: string
  company_id: string
  owner_id: string
  person_name: string
  phone?: string | null
  note_type: 'piutang' | 'catatan'
  amount: number
  paid_amount: number
  status: 'unpaid' | 'paid'
  description?: string | null
  due_date?: string | null
  created_at: string
}

interface BorrowerSummary {
  key: string
  personName: string
  phone: string | null
  entries: PersonalNote[]
  totalAmount: number
  totalPaid: number
  totalRemaining: number
  latestDueDate: string | null
}

function normalizePhone(phone?: string | null): string {
  const digits = (phone || '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('62')) return `0${digits.slice(2)}`
  return digits
}

function normalizePersonKey(name: string, phone?: string | null): string {
  const cleanName = name.trim().toLowerCase().replace(/\s+/g, ' ')
  const cleanPhone = normalizePhone(phone)
  return cleanPhone ? `${cleanName}__${cleanPhone}` : cleanName
}

export default function OwnerCatatanPribadiPage() {
  const router = useRouter()
  const [authorized, setAuthorized] = useState(false)
  const [loading, setLoading] = useState(true)
  const [notes, setNotes] = useState<PersonalNote[]>([])
  const [ownerProfile, setOwnerProfile] = useState<{
    id: string
    companyId: string
    name: string
  } | null>(null)

  const [searchQuery, setSearchQuery] = useState('')
  const [sectionFilter, setSectionFilter] = useState<'ALL' | 'piutang' | 'catatan'>('ALL')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'unpaid' | 'paid'>('ALL')
  const [expandedBorrowers, setExpandedBorrowers] = useState<Record<string, boolean>>({})

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  )

  // Modal Tambah Catatan / Piutang
  const [isAddOpen, setIsAddOpen] = useState(false)
  const [savingNote, setSavingNote] = useState(false)
  const [personMode, setPersonMode] = useState<'existing' | 'new'>('new')
  const [personSearch, setPersonSearch] = useState('')
  const [selectedBorrowerKey, setSelectedBorrowerKey] = useState<string>('')
  const [formData, setFormData] = useState({
    person_name: '',
    phone: '',
    note_type: 'piutang' as 'piutang' | 'catatan',
    amount: '',
    description: '',
    due_date: '',
  })

  // Modal Bayar / Cicil Piutang
  const [payingNote, setPayingNote] = useState<PersonalNote | null>(null)
  const [payAmountInput, setPayAmountInput] = useState('')
  const [savingPay, setSavingPay] = useState(false)

  const showFeedback = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message })
    setTimeout(() => {
      setFeedback((prev) => (prev?.message === message ? null : prev))
    }, 4500)
  }

  const loadNotes = useCallback(async () => {
    try {
      setLoading(true)
      const {
        data: { session },
      } = await supabase.auth.getSession()

      if (!session?.user?.email) {
        router.replace('/login')
        return
      }

      const { data: userRow, error: userErr } = await supabase
        .from('users')
        .select('id, name, role, company_id')
        .eq('email', session.user.email)
        .maybeSingle()

      if (userErr || !userRow || userRow.role !== 'owner') {
        router.replace('/pos')
        return
      }

      setAuthorized(true)
      setOwnerProfile({
        id: userRow.id,
        companyId: userRow.company_id,
        name: userRow.name || 'Owner',
      })

      const { data: notesData, error: notesErr } = await supabase
        .from('owner_personal_notes')
        .select('*')
        .eq('owner_id', userRow.id)
        .order('created_at', { ascending: false })

      if (notesErr) throw notesErr

      setNotes((notesData || []) as PersonalNote[])
    } catch (err: any) {
      showFeedback('error', err.message || 'Gagal memuat catatan pribadi.')
    } finally {
      setLoading(false)
    }
  }, [router])

  useEffect(() => {
    loadNotes()
  }, [loadNotes])

  // Daftar orang yang sudah pernah punya piutang (untuk dropdown + search)
  const existingBorrowers = useMemo<BorrowerSummary[]>(() => {
    const map = new Map<string, BorrowerSummary>()

    notes
      .filter((n) => n.note_type === 'piutang')
      .forEach((n) => {
        const key = normalizePersonKey(n.person_name, n.phone)
        const existing = map.get(key)
        const remaining = n.status === 'paid' ? 0 : Math.max(0, Number(n.amount || 0) - Number(n.paid_amount || 0))

        if (!existing) {
          map.set(key, {
            key,
            personName: n.person_name,
            phone: n.phone || null,
            entries: [n],
            totalAmount: Number(n.amount || 0),
            totalPaid: Number(n.paid_amount || 0),
            totalRemaining: remaining,
            latestDueDate: n.due_date || null,
          })
        } else {
          existing.entries.push(n)
          existing.totalAmount += Number(n.amount || 0)
          existing.totalPaid += Number(n.paid_amount || 0)
          existing.totalRemaining += remaining
          if (!existing.phone && n.phone) existing.phone = n.phone
          if (n.due_date && (!existing.latestDueDate || n.due_date > existing.latestDueDate)) {
            existing.latestDueDate = n.due_date
          }
        }
      })

    return Array.from(map.values()).sort((a, b) =>
      a.personName.localeCompare(b.personName, 'id')
    )
  }, [notes])

  const filteredBorrowerOptions = useMemo(() => {
    const q = personSearch.trim().toLowerCase()
    if (!q) return existingBorrowers
    return existingBorrowers.filter(
      (b) =>
        b.personName.toLowerCase().includes(q) ||
        normalizePhone(b.phone).includes(normalizePhone(q) || q)
    )
  }, [existingBorrowers, personSearch])

  const handleSelectBorrower = useCallback(
    (key: string) => {
      setSelectedBorrowerKey(key)
      const found = existingBorrowers.find((b) => b.key === key)
      if (found) {
        setFormData((prev) => ({
          ...prev,
          person_name: found.personName,
          phone: found.phone || '',
        }))
      } else {
        setFormData((prev) => ({
          ...prev,
          person_name: '',
          phone: '',
        }))
      }
    },
    [existingBorrowers]
  )

  const openAddModal = () => {
    const hasBorrowers = existingBorrowers.length > 0
    const first = hasBorrowers ? existingBorrowers[0] : null
    setPersonMode(hasBorrowers ? 'existing' : 'new')
    setPersonSearch('')
    setSelectedBorrowerKey(first?.key || '')
    setFormData({
      person_name: first?.personName || '',
      phone: first?.phone || '',
      note_type: 'piutang',
      amount: '',
      description: '',
      due_date: '',
    })
    setIsAddOpen(true)
  }

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!ownerProfile) return

    const isPiutang = formData.note_type === 'piutang'
    const numericAmount = isPiutang ? Math.max(0, Math.round(Number(formData.amount) || 0)) : 0
    const personOrTitle = formData.person_name.trim()

    if (!personOrTitle) {
      showFeedback(
        'error',
        isPiutang
          ? personMode === 'existing'
            ? 'Pilih orang yang sudah pernah minjam atau pindah ke tab Orang Baru.'
            : 'Nama orang wajib diisi.'
          : 'Judul catatan pribadi wajib diisi.'
      )
      return
    }
    if (isPiutang && numericAmount <= 0) {
      showFeedback('error', 'Nominal piutang harus lebih dari Rp 0.')
      return
    }

    setSavingNote(true)
    try {
      const { error } = await supabase.from('owner_personal_notes').insert([
        {
          company_id: ownerProfile.companyId,
          owner_id: ownerProfile.id,
          person_name: personOrTitle,
          phone: isPiutang ? formData.phone.trim() || null : null,
          note_type: formData.note_type,
          amount: numericAmount,
          paid_amount: 0,
          status: isPiutang ? 'unpaid' : 'paid',
          description: formData.description.trim() || null,
          due_date: isPiutang ? formData.due_date || null : null,
        },
      ])

      if (error) throw error

      showFeedback(
        'success',
        isPiutang
          ? `Piutang untuk ${personOrTitle} berhasil ditambahkan.`
          : 'Catatan pribadi berhasil disimpan.'
      )
      setIsAddOpen(false)
      await loadNotes()
    } catch (err: any) {
      showFeedback('error', `Gagal menyimpan catatan: ${err.message}`)
    } finally {
      setSavingNote(false)
    }
  }

  const openPayModal = (note: PersonalNote) => {
    const remaining = Math.max(0, Number(note.amount || 0) - Number(note.paid_amount || 0))
    setPayingNote(note)
    setPayAmountInput(String(remaining))
  }

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!payingNote) return

    const remaining = Math.max(
      0,
      Number(payingNote.amount || 0) - Number(payingNote.paid_amount || 0)
    )
    const addPay = Math.round(Number(payAmountInput) || 0)

    if (addPay <= 0 || addPay > remaining) {
      showFeedback(
        'error',
        `Nominal bayar harus antara Rp 1 sampai Rp ${remaining.toLocaleString('id-ID')}.`
      )
      return
    }

    setSavingPay(true)
    try {
      const nextPaid = Number(payingNote.paid_amount || 0) + addPay
      const nextStatus: 'unpaid' | 'paid' = nextPaid >= Number(payingNote.amount || 0) ? 'paid' : 'unpaid'

      const { error } = await supabase
        .from('owner_personal_notes')
        .update({
          paid_amount: nextPaid,
          status: nextStatus,
          updated_at: new Date().toISOString(),
        })
        .eq('id', payingNote.id)

      if (error) throw error

      showFeedback(
        'success',
        nextStatus === 'paid'
          ? `Piutang ${payingNote.person_name} sudah lunas.`
          : `Pembayaran Rp ${addPay.toLocaleString('id-ID')} dari ${payingNote.person_name} tercatat.`
      )
      setPayingNote(null)
      setPayAmountInput('')
      await loadNotes()
    } catch (err: any) {
      showFeedback('error', `Gagal update pembayaran: ${err.message}`)
    } finally {
      setSavingPay(false)
    }
  }

  const handleDeleteNote = async (note: PersonalNote) => {
    try {
      const { error } = await supabase
        .from('owner_personal_notes')
        .delete()
        .eq('id', note.id)

      if (error) throw error

      setNotes((prev) => prev.filter((item) => item.id !== note.id))
      showFeedback('success', `Catatan "${note.person_name}" dihapus.`)
    } catch (err: any) {
      showFeedback('error', `Gagal menghapus catatan: ${err.message}`)
    }
  }

  if (!authorized && loading) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-slate-50">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
          <span>Memuat Catatan Pribadi Owner...</span>
        </div>
      </div>
    )
  }

  if (!authorized) return null

  const piutangNotes = notes.filter((n) => n.note_type === 'piutang')
  const personalNotes = notes.filter((n) => n.note_type === 'catatan')

  const totalPiutangBelumLunas = piutangNotes
    .filter((n) => n.status === 'unpaid')
    .reduce((sum, n) => sum + Math.max(0, Number(n.amount || 0) - Number(n.paid_amount || 0)), 0)

  const totalSudahDiterima = piutangNotes.reduce((sum, n) => sum + Number(n.paid_amount || 0), 0)

  const q = searchQuery.trim().toLowerCase()

  const filteredBorrowers = existingBorrowers
    .map((b) => {
      const matchingEntries = b.entries.filter((n) => {
        if (statusFilter !== 'ALL' && n.status !== statusFilter) return false
        if (!q) return true
        return (
          n.person_name.toLowerCase().includes(q) ||
          (n.description || '').toLowerCase().includes(q) ||
          (n.phone || '').toLowerCase().includes(q)
        )
      })
      return { ...b, visibleEntries: matchingEntries }
    })
    .filter((b) => b.visibleEntries.length > 0)

  const filteredPersonalNotes = personalNotes.filter((n) => {
    if (!q) return true
    return (
      n.person_name.toLowerCase().includes(q) ||
      (n.description || '').toLowerCase().includes(q)
    )
  })

  return (
    <div className="p-3 min-[375px]:p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-5">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
            <NotebookPen className="w-5 h-5 text-blue-600" />
            <span>Catatan Pribadi</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Catatan keuangan pribadi {ownerProfile?.name || 'Owner'} — piutang per orang dan memo pribadi.
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-md shadow-blue-600/20 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Catatan Pribadi</span>
        </button>
      </div>

      {/* FEEDBACK */}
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

      {/* RINGKASAN PIUTANG */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-bold uppercase">Sisa Piutang ke Kamu</span>
            <Wallet className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-xl font-black text-amber-700">
            Rp {totalPiutangBelumLunas.toLocaleString('id-ID')}
          </p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-bold uppercase">Total Sudah Dikembalikan</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-xl font-black text-emerald-700">
            Rp {totalSudahDiterima.toLocaleString('id-ID')}
          </p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-bold uppercase">Memo Pribadi</span>
            <StickyNote className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-xl font-black text-slate-900">{personalNotes.length} Catatan</p>
        </div>
      </div>

      {/* SEARCH & FILTER */}
      <div className="bg-white border border-slate-200/90 p-3.5 rounded-2xl shadow-sm flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Cari nama orang, judul memo, atau keterangan..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            {[
              { id: 'ALL', label: 'Semua' },
              { id: 'piutang', label: 'Piutang' },
              { id: 'catatan', label: 'Memo Pribadi' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSectionFilter(tab.id as any)}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                  sectionFilter === tab.id
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {sectionFilter !== 'catatan' && (
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
              {[
                { id: 'ALL', label: 'Semua Status' },
                { id: 'unpaid', label: 'Belum Lunas' },
                { id: 'paid', label: 'Lunas' },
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
          )}
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-3 animate-pulse">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-16 bg-slate-100 rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="space-y-5">
          {/* BAGIAN 1: PIUTANG PER ORANG (TERGABUNG) */}
          {sectionFilter !== 'catatan' && (
            <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
                <h2 className="text-xs font-bold uppercase tracking-wide text-slate-700 flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-600" />
                  <span>Orang yang Berutang ke Kamu</span>
                </h2>
                <span className="text-[11px] font-semibold text-slate-500">
                  {filteredBorrowers.length} orang
                </span>
              </div>

              {filteredBorrowers.length === 0 ? (
                <div className="py-10 px-4 text-center text-xs text-slate-400">
                  Belum ada data piutang yang cocok.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {filteredBorrowers.map((borrower) => {
                    const isExpanded = !!expandedBorrowers[borrower.key]
                    const isAllPaid = borrower.totalRemaining === 0
                    const oldestUnpaid = [...borrower.entries]
                      .reverse()
                      .find((e) => e.status === 'unpaid')

                    return (
                      <div key={borrower.key} className="p-4 space-y-3 text-xs">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-sm text-slate-900">
                                {borrower.personName}
                              </span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600">
                                {borrower.entries.length} transaksi
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 ${
                                  isAllPaid
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                                }`}
                              >
                                {isAllPaid ? (
                                  <>
                                    <CheckCircle2 className="w-3 h-3" /> Lunas
                                  </>
                                ) : (
                                  <>
                                    <Clock className="w-3 h-3" /> Belum Lunas
                                  </>
                                )}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                              {borrower.phone && (
                                <span className="inline-flex items-center gap-1">
                                  <Phone className="w-3 h-3" /> {borrower.phone}
                                </span>
                              )}
                              {borrower.latestDueDate && (
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="w-3 h-3" /> Jatuh tempo terakhir:{' '}
                                  {borrower.latestDueDate}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex sm:flex-col items-end justify-between gap-2 shrink-0">
                            <div className="text-right">
                              <p className="text-[11px] text-slate-500">
                                Total: Rp {borrower.totalAmount.toLocaleString('id-ID')} • Terbayar: Rp{' '}
                                {borrower.totalPaid.toLocaleString('id-ID')}
                              </p>
                              <p className="font-black text-sm text-amber-700">
                                Sisa: Rp {borrower.totalRemaining.toLocaleString('id-ID')}
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5">
                              {oldestUnpaid && (
                                <button
                                  type="button"
                                  onClick={() => openPayModal(oldestUnpaid)}
                                  className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[11px] font-bold transition cursor-pointer"
                                >
                                  Catat Bayar
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedBorrowers((prev) => ({
                                    ...prev,
                                    [borrower.key]: !prev[borrower.key],
                                  }))
                                }
                                className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer"
                              >
                                <span>Riwayat</span>
                                {isExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="bg-slate-50 border border-slate-200/70 rounded-xl divide-y divide-slate-200/60">
                            {borrower.visibleEntries.map((entry) => {
                              const rem = Math.max(
                                0,
                                Number(entry.amount || 0) - Number(entry.paid_amount || 0)
                              )
                              return (
                                <div
                                  key={entry.id}
                                  className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]"
                                >
                                  <div className="space-y-0.5">
                                    <p className="font-semibold text-slate-800">
                                      {entry.description || 'Pinjaman'}
                                    </p>
                                    <p className="text-slate-400">
                                      {new Date(entry.created_at).toLocaleDateString('id-ID')}
                                      {entry.due_date ? ` • Tempo: ${entry.due_date}` : ''}
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span className="font-bold text-slate-900">
                                      Rp {Number(entry.amount || 0).toLocaleString('id-ID')}
                                    </span>
                                    <span className="text-slate-500">
                                      (Sisa Rp {rem.toLocaleString('id-ID')})
                                    </span>
                                    {entry.status === 'unpaid' && rem > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => openPayModal(entry)}
                                        className="px-2 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-md font-bold cursor-pointer"
                                      >
                                        Bayar
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteNote(entry)}
                                      aria-label="Hapus riwayat piutang"
                                      className="p-1 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 rounded-md cursor-pointer"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* BAGIAN 2: CATATAN KEUANGAN PRIBADI (MEMO, BUKAN PIUTANG) */}
          {sectionFilter !== 'piutang' && (
            <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
                <h2 className="text-xs font-bold uppercase tracking-wide text-slate-700 flex items-center gap-2">
                  <StickyNote className="w-4 h-4 text-blue-600" />
                  <span>Catatan Keuangan Pribadi</span>
                </h2>
                <span className="text-[11px] font-semibold text-slate-500">
                  {filteredPersonalNotes.length} memo
                </span>
              </div>

              {filteredPersonalNotes.length === 0 ? (
                <div className="py-10 px-4 text-center text-xs text-slate-400">
                  Belum ada catatan keuangan pribadi.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {filteredPersonalNotes.map((note) => (
                    <div
                      key={note.id}
                      className="p-4 flex items-start justify-between gap-3 hover:bg-slate-50/70 text-xs"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-slate-900">
                            {note.person_name}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                            Memo
                          </span>
                        </div>
                        {note.description && (
                          <p className="text-slate-600 break-words">{note.description}</p>
                        )}
                        <p className="text-[11px] text-slate-400">
                          {new Date(note.created_at).toLocaleDateString('id-ID')}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteNote(note)}
                        aria-label="Hapus memo"
                        className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 rounded-lg transition cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* MODAL TAMBAH CATATAN / PIUTANG */}
      {isAddOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl p-5 max-w-md w-full space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">Tambah Catatan Pribadi</h3>
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateNote} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Jenis Catatan</label>
                <select
                  value={formData.note_type}
                  onChange={(e) => {
                    const nextType = e.target.value as 'piutang' | 'catatan'
                    if (nextType === 'catatan') {
                      setFormData((prev) => ({
                        ...prev,
                        note_type: 'catatan',
                        amount: '',
                        person_name: '',
                        phone: '',
                        due_date: '',
                      }))
                    } else {
                      const hasBorrowers = existingBorrowers.length > 0
                      const target =
                        existingBorrowers.find((b) => b.key === selectedBorrowerKey) ||
                        existingBorrowers[0]
                      setPersonMode(hasBorrowers ? 'existing' : 'new')
                      setFormData((prev) => ({
                        ...prev,
                        note_type: 'piutang',
                        person_name: hasBorrowers ? target?.personName || '' : '',
                        phone: hasBorrowers ? target?.phone || '' : '',
                      }))
                    }
                  }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-800"
                >
                  <option value="piutang">Piutang (Orang Utang ke Kamu)</option>
                  <option value="catatan">Catatan Keuangan Pribadi (Memo)</option>
                </select>
              </div>

              {formData.note_type === 'piutang' ? (
                <>
                  <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => {
                        setPersonMode('existing')
                        if (existingBorrowers.length > 0) {
                          const target =
                            existingBorrowers.find((b) => b.key === selectedBorrowerKey) ||
                            existingBorrowers[0]
                          handleSelectBorrower(target.key)
                        } else {
                          setFormData((prev) => ({ ...prev, person_name: '', phone: '' }))
                        }
                      }}
                      className={`flex-1 py-1.5 rounded-lg font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        personMode === 'existing'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600'
                      }`}
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>Sudah Pernah Minjam</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPersonMode('new')
                        setFormData((prev) => ({ ...prev, person_name: '', phone: '' }))
                      }}
                      className={`flex-1 py-1.5 rounded-lg font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        personMode === 'new'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600'
                      }`}
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Orang Baru</span>
                    </button>
                  </div>

                  {personMode === 'existing' ? (
                    <div className="space-y-1.5">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          placeholder="Cari nama atau no. HP yang sudah pernah minjam..."
                          value={personSearch}
                          onChange={(e) => setPersonSearch(e.target.value)}
                          className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
                        />
                      </div>
                      <select
                        value={selectedBorrowerKey}
                        onChange={(e) => handleSelectBorrower(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900"
                      >
                        {filteredBorrowerOptions.length === 0 ? (
                          <option value="">Tidak ada nama yang cocok</option>
                        ) : (
                          filteredBorrowerOptions.map((b) => (
                            <option key={b.key} value={b.key}>
                              {b.personName}
                              {b.phone ? ` (${b.phone})` : ''} — Sisa Rp{' '}
                              {b.totalRemaining.toLocaleString('id-ID')}
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                  ) : (
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Nama Orang *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="Contoh: Budianto"
                        value={formData.person_name}
                        onChange={(e) => setFormData({ ...formData, person_name: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Nominal Piutang (Rp) *
                      </label>
                      <input
                        type="number"
                        min="1"
                        required
                        placeholder="100000"
                        value={formData.amount}
                        onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">No. HP / WA</label>
                      <input
                        type="text"
                        placeholder="0812..."
                        value={formData.phone}
                        onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Target Tanggal Kembali
                    </label>
                    <input
                      type="date"
                      value={formData.due_date}
                      onChange={(e) => setFormData({ ...formData, due_date: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Judul Catatan Pribadi *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Rencana beli kompresor bulan depan"
                    value={formData.person_name}
                    onChange={(e) => setFormData({ ...formData, person_name: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
                  />
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Keterangan</label>
                <textarea
                  rows={2}
                  placeholder={
                    formData.note_type === 'piutang'
                      ? 'Contoh: nambah utang'
                      : 'Detail catatan pribadi...'
                  }
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingNote}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {savingNote && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Simpan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CATAT BAYAR / CICILAN */}
      {payingNote && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl p-5 max-w-sm w-full space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                Catat Pembayaran — {payingNote.person_name}
              </h3>
              <button
                type="button"
                onClick={() => setPayingNote(null)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSavePayment} className="space-y-3 text-xs">
              <p className="text-slate-600">
                Sisa pinjaman ini:{' '}
                <strong className="text-amber-700">
                  Rp{' '}
                  {Math.max(
                    0,
                    Number(payingNote.amount || 0) - Number(payingNote.paid_amount || 0)
                  ).toLocaleString('id-ID')}
                </strong>
              </p>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Nominal Diterima (Rp) *
                </label>
                <input
                  type="number"
                  min="1"
                  max={Math.max(
                    1,
                    Number(payingNote.amount || 0) - Number(payingNote.paid_amount || 0)
                  )}
                  required
                  value={payAmountInput}
                  onChange={(e) => setPayAmountInput(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPayingNote(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingPay}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {savingPay && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Simpan Bayar</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
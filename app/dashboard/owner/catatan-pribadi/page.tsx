'use client'

import { useState, useEffect, useCallback } from 'react'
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
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'unpaid' | 'paid'>('ALL')

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  )

  // Modal Tambah Catatan Pribadi
  const [isAddOpen, setIsAddOpen] = useState(false)
  const [savingNote, setSavingNote] = useState(false)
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

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!ownerProfile) return

    const numericAmount = Math.max(0, Math.round(Number(formData.amount) || 0))
    if (!formData.person_name.trim()) {
      showFeedback('error', 'Nama orang / judul catatan wajib diisi.')
      return
    }
    if (formData.note_type === 'piutang' && numericAmount <= 0) {
      showFeedback('error', 'Nominal piutang harus lebih dari Rp 0.')
      return
    }

    setSavingNote(true)
    try {
      const { error } = await supabase.from('owner_personal_notes').insert([
        {
          company_id: ownerProfile.companyId,
          owner_id: ownerProfile.id,
          person_name: formData.person_name.trim(),
          phone: formData.phone.trim() || null,
          note_type: formData.note_type,
          amount: numericAmount,
          paid_amount: 0,
          status: formData.note_type === 'catatan' && numericAmount === 0 ? 'paid' : 'unpaid',
          description: formData.description.trim() || null,
          due_date: formData.due_date || null,
        },
      ])

      if (error) throw error

      showFeedback('success', 'Catatan pribadi berhasil disimpan.')
      setIsAddOpen(false)
      setFormData({
        person_name: '',
        phone: '',
        note_type: 'piutang',
        amount: '',
        description: '',
        due_date: '',
      })
      await loadNotes()
    } catch (err: any) {
      showFeedback('error', `Gagal menyimpan catatan: ${err.message}`)
    } finally {
      setSavingNote(false)
    }
  }

  const openPayModal = (note: PersonalNote) => {
    const remaining = Math.max(0, note.amount - note.paid_amount)
    setPayingNote(note)
    setPayAmountInput(String(remaining))
  }

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!payingNote) return

    const remaining = Math.max(0, payingNote.amount - payingNote.paid_amount)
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
      const nextPaid = payingNote.paid_amount + addPay
      const nextStatus: 'unpaid' | 'paid' = nextPaid >= payingNote.amount ? 'paid' : 'unpaid'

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

  const totalPiutangBelumLunas = notes
    .filter((n) => n.status === 'unpaid')
    .reduce((sum, n) => sum + Math.max(0, n.amount - n.paid_amount), 0)

  const totalSudahDiterima = notes.reduce((sum, n) => sum + Number(n.paid_amount || 0), 0)

  const filteredNotes = notes.filter((n) => {
    if (statusFilter !== 'ALL' && n.status !== statusFilter) return false
    const q = searchQuery.trim().toLowerCase()
    if (!q) return true
    return (
      n.person_name.toLowerCase().includes(q) ||
      (n.description || '').toLowerCase().includes(q) ||
      (n.phone || '').toLowerCase().includes(q)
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
            Catatan keuangan pribadi {ownerProfile?.name || 'Owner'} — orang yang berutang ke kamu, cicilan, dan catatan pribadi.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsAddOpen(true)}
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

      {/* RINGKASAN */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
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
      </div>

      {/* SEARCH & FILTER */}
      <div className="bg-white border border-slate-200/90 p-3.5 rounded-2xl shadow-sm flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Cari nama orang atau keterangan catatan..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500"
          />
        </div>

        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl self-start sm:self-auto">
          {[
            { id: 'ALL', label: 'Semua' },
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
      </div>

      {/* DAFTAR CATATAN */}
      <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-16 bg-slate-100 rounded-xl" />
            ))}
          </div>
        ) : filteredNotes.length === 0 ? (
          <div className="py-14 px-4 text-center space-y-1">
            <NotebookPen className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs sm:text-sm font-semibold text-slate-600">
              Belum ada catatan pribadi
            </p>
            <p className="text-[11px] text-slate-400">
              Klik &ldquo;Tambah Catatan Pribadi&rdquo; untuk mencatat utang teman/kenalan ke kamu.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredNotes.map((note) => {
              const remaining = Math.max(0, note.amount - note.paid_amount)
              return (
                <div
                  key={note.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-slate-900">{note.person_name}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 ${
                          note.status === 'paid'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                        }`}
                      >
                        {note.status === 'paid' ? (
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

                    {note.description && (
                      <p className="text-slate-600 break-words">{note.description}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                      {note.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3 h-3" /> {note.phone}
                        </span>
                      )}
                      {note.due_date && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3" /> Jatuh tempo: {note.due_date}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex sm:flex-col items-end justify-between gap-2 shrink-0">
                    <div className="text-right">
                      <p className="font-black text-sm text-slate-900">
                        Rp {note.amount.toLocaleString('id-ID')}
                      </p>
                      {note.amount > 0 && (
                        <p className="text-[11px] text-slate-500">
                          Terbayar: Rp {note.paid_amount.toLocaleString('id-ID')} • Sisa:{' '}
                          <strong className="text-amber-700">
                            Rp {remaining.toLocaleString('id-ID')}
                          </strong>
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {note.status === 'unpaid' && remaining > 0 && (
                        <button
                          type="button"
                          onClick={() => openPayModal(note)}
                          className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[11px] font-bold transition cursor-pointer"
                        >
                          Catat Bayar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteNote(note)}
                        aria-label="Hapus catatan"
                        className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 rounded-lg transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* MODAL TAMBAH CATATAN PRIBADI */}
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
                  onChange={(e) =>
                    setFormData({ ...formData, note_type: e.target.value as 'piutang' | 'catatan' })
                  }
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-800"
                >
                  <option value="piutang">Piutang (Orang Utang ke Kamu)</option>
                  <option value="catatan">Catatan Keuangan Pribadi</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Nama Orang / Judul *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Budi (pinjam pribadi)"
                  value={formData.person_name}
                  onChange={(e) => setFormData({ ...formData, person_name: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Nominal (Rp) {formData.note_type === 'piutang' ? '*' : ''}
                  </label>
                  <input
                    type="number"
                    min="0"
                    required={formData.note_type === 'piutang'}
                    placeholder="500000"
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

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Keterangan</label>
                <textarea
                  rows={2}
                  placeholder="Catatan tambahan..."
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
                Sisa piutang:{' '}
                <strong className="text-amber-700">
                  Rp{' '}
                  {Math.max(0, payingNote.amount - payingNote.paid_amount).toLocaleString('id-ID')}
                </strong>
              </p>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Nominal Diterima (Rp) *
                </label>
                <input
                  type="number"
                  min="1"
                  max={Math.max(1, payingNote.amount - payingNote.paid_amount)}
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
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

async function verifySuperadmin(req: NextRequest) {
  const authHeader = req.headers.get('authorization')
  if (!authHeader?.startsWith('Bearer ')) {
    return { error: 'Token autentikasi tidak ditemukan.', status: 401 }
  }

  const token = authHeader.replace('Bearer ', '').trim()
  const anonClient = createClient(supabaseUrl, supabaseAnonKey)
  const {
    data: { user },
    error: userErr,
  } = await anonClient.auth.getUser(token)

  if (userErr || !user?.email) {
    return { error: 'Sesi tidak valid atau telah berakhir.', status: 401 }
  }

  const adminClient = createClient(supabaseUrl, supabaseServiceKey)
  const { data: profile } = await adminClient
    .from('users')
    .select('role')
    .eq('email', user.email)
    .maybeSingle()

  if (profile?.role !== 'superadmin') {
    return { error: 'Akses ditolak. Hanya Superadmin yang memiliki otoritas ini.', status: 403 }
  }

  return { adminClient }
}

// POST: Onboarding Merchant Baru (Company + Outlet Pusat + Akun Owner)
export async function POST(req: NextRequest) {
  try {
    if (!supabaseServiceKey) {
      return NextResponse.json(
        { error: 'SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di environment server.' },
        { status: 500 }
      )
    }

    const authCheck = await verifySuperadmin(req)
    if ('error' in authCheck) {
      return NextResponse.json({ error: authCheck.error }, { status: authCheck.status })
    }
    const { adminClient } = authCheck

    const body = await req.json()
    const companyName = String(body.companyName || '').trim()
    const ownerName = String(body.ownerName || '').trim()
    const ownerEmail = String(body.ownerEmail || '').trim().toLowerCase()
    const ownerPassword = String(body.ownerPassword || '')
    const outletName = String(body.outletName || 'Cabang Pusat').trim()
    const outletAddress = String(body.outletAddress || '').trim()
    const outletPhone = String(body.outletPhone || '').trim()
    const plan = ['starter', 'pro', 'enterprise'].includes(body.plan) ? body.plan : 'pro'

    const maxMap: Record<string, number> = {
      starter: 1,
      pro: 5,
      enterprise: 99,
    }
    const maxOutlets = Number(body.maxOutlets) > 0 ? Number(body.maxOutlets) : maxMap[plan]

    if (!companyName || !ownerEmail || ownerPassword.length < 6) {
      return NextResponse.json(
        { error: 'Nama perusahaan, email owner, dan password minimal 6 karakter wajib diisi.' },
        { status: 400 }
      )
    }

    // 1. Buat akun login Owner di Supabase Auth
    const { data: authCreated, error: authCreateErr } = await adminClient.auth.admin.createUser({
      email: ownerEmail,
      password: ownerPassword,
      email_confirm: true,
      user_metadata: { name: ownerName || companyName },
    })

    if (authCreateErr || !authCreated.user) {
      return NextResponse.json(
        { error: `Gagal membuat akun Auth owner: ${authCreateErr?.message || 'Email mungkin sudah terdaftar'}` },
        { status: 400 }
      )
    }

    const newAuthUserId = authCreated.user.id

    // 2. Buat record di tabel companies
    const { data: compData, error: compErr } = await adminClient
      .from('companies')
      .insert([
        {
          name: companyName,
          owner_email: ownerEmail,
          is_active: true,
          subscription_plan: plan,
          max_outlets: maxOutlets,
        },
      ])
      .select('id')
      .single()

    if (compErr || !compData) {
      await adminClient.auth.admin.deleteUser(newAuthUserId)
      return NextResponse.json(
        { error: `Gagal membuat data perusahaan: ${compErr?.message}` },
        { status: 500 }
      )
    }

    // 3. Buat Cabang Pertama di tabel outlets
    const { data: outletData, error: outletErr } = await adminClient
      .from('outlets')
      .insert([
        {
          company_id: compData.id,
          name: outletName,
          address: outletAddress || null,
          phone: outletPhone || null,
        },
      ])
      .select('id')
      .single()

    if (outletErr) {
      await adminClient.from('companies').delete().eq('id', compData.id)
      await adminClient.auth.admin.deleteUser(newAuthUserId)
      return NextResponse.json(
        { error: `Gagal membuat cabang pusat: ${outletErr.message}` },
        { status: 500 }
      )
    }

    // 4. Daftarkan Owner di tabel users
    const { error: userProfileErr } = await adminClient.from('users').insert([
      {
        id: newAuthUserId,
        company_id: compData.id,
        outlet_id: outletData?.id || null,
        name: ownerName || `Owner ${companyName}`,
        email: ownerEmail,
        role: 'owner',
      },
    ])

    if (userProfileErr) {
      await adminClient.from('outlets').delete().eq('company_id', compData.id)
      await adminClient.from('companies').delete().eq('id', compData.id)
      await adminClient.auth.admin.deleteUser(newAuthUserId)
      return NextResponse.json(
        { error: `Gagal menyimpan profil owner: ${userProfileErr.message}` },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      companyId: compData.id,
      message: `Merchant "${companyName}" & akun owner (${ownerEmail}) berhasil dibuat.`,
    })
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Terjadi kesalahan internal server.' },
      { status: 500 }
    )
  }
}

// DELETE: Hapus Permanen Merchant beserta seluruh data & akun staf terkait
export async function DELETE(req: NextRequest) {
  try {
    if (!supabaseServiceKey) {
      return NextResponse.json(
        { error: 'SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di environment server.' },
        { status: 500 }
      )
    }

    const authCheck = await verifySuperadmin(req)
    if ('error' in authCheck) {
      return NextResponse.json({ error: authCheck.error }, { status: authCheck.status })
    }
    const { adminClient } = authCheck

    const { searchParams } = new URL(req.url)
    const companyId = searchParams.get('companyId')

    if (!companyId) {
      return NextResponse.json({ error: 'Parameter companyId wajib disertakan.' }, { status: 400 })
    }

    // Ambil daftar ID anak sebelum dihapus agar pembersihan foreign key bersih
    const [outletsRes, usersRes, poRes, txRes, salesRes] = await Promise.all([
      adminClient.from('outlets').select('id').eq('company_id', companyId),
      adminClient.from('users').select('id, role').eq('company_id', companyId),
      adminClient.from('purchase_orders').select('id').eq('company_id', companyId),
      adminClient.from('transactions').select('id').eq('company_id', companyId),
      adminClient.from('sales').select('id').eq('company_id', companyId),
    ])

    // Proteksi agar tidak menghapus akun superadmin
    if ((usersRes.data || []).some((u: any) => u.role === 'superadmin')) {
      return NextResponse.json(
        { error: 'Tidak dapat menghapus entitas yang terhubung dengan akun Superadmin.' },
        { status: 403 }
      )
    }

    const outletIds = (outletsRes.data || []).map((o: any) => o.id)
    const userIds = (usersRes.data || []).map((u: any) => u.id)
    const poIds = (poRes.data || []).map((p: any) => p.id)
    const txIds = (txRes.data || []).map((t: any) => t.id)
    const saleIds = (salesRes.data || []).map((s: any) => s.id)

    // Hapus tabel anak secara berurutan (leaf -> parent)
    if (poIds.length > 0) {
      await adminClient.from('supplier_payments').delete().in('purchase_order_id', poIds)
      await adminClient.from('po_items').delete().in('po_id', poIds)
    }
    await adminClient.from('supplier_payments').delete().eq('company_id', companyId)
    await adminClient.from('purchase_orders').delete().eq('company_id', companyId)

    if (txIds.length > 0) {
      await adminClient.from('transaction_items').delete().in('transaction_id', txIds)
    }
    await adminClient.from('transactions').delete().eq('company_id', companyId)

    if (saleIds.length > 0) {
      await adminClient.from('sale_items').delete().in('sale_id', saleIds)
    }
    await adminClient.from('sales').delete().eq('company_id', companyId)

    if (outletIds.length > 0) {
      await adminClient.from('outlet_stocks').delete().in('outlet_id', outletIds)
      await adminClient.from('cashier_shifts').delete().in('outlet_id', outletIds)
    }

    await adminClient.from('stock_adjustments').delete().eq('company_id', companyId)
    await adminClient.from('stock_transfers').delete().eq('company_id', companyId)
    await adminClient.from('operational_expenses').delete().eq('company_id', companyId)
    await adminClient.from('suppliers').delete().eq('company_id', companyId)
    await adminClient.from('products').delete().eq('company_id', companyId)
    await adminClient.from('categories').delete().eq('company_id', companyId)

    // Hapus users publik & akun Supabase Auth milik staf/owner tenant ini
    await adminClient.from('users').delete().eq('company_id', companyId)
    for (const uid of userIds) {
      await adminClient.auth.admin.deleteUser(uid)
    }

    await adminClient.from('outlets').delete().eq('company_id', companyId)
    const { error: delCompErr } = await adminClient.from('companies').delete().eq('id', companyId)

    if (delCompErr) {
      return NextResponse.json(
        { error: `Gagal menghapus perusahaan: ${delCompErr.message}` },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      message: 'Merchant beserta seluruh data cabang, stok, transaksi, dan akun staf telah dihapus permanen.',
    })
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Gagal menghapus tenant.' },
      { status: 500 }
    )
  }
}
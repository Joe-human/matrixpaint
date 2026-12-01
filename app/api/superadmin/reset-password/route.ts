import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const superadminMasterPin = process.env.SUPERADMIN_MASTER_PIN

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

export async function POST(req: NextRequest) {
  try {
    if (!supabaseServiceKey) {
      return NextResponse.json(
        { error: 'SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di environment server.' },
        { status: 500 }
      )
    }

    if (!superadminMasterPin) {
      return NextResponse.json(
        { error: 'SUPERADMIN_MASTER_PIN belum dikonfigurasi di environment server.' },
        { status: 500 }
      )
    }

    const authCheck = await verifySuperadmin(req)
    if ('error' in authCheck) {
      return NextResponse.json({ error: authCheck.error }, { status: authCheck.status })
    }
    const { adminClient } = authCheck

    const body = await req.json()
    const targetUserId = String(body.targetUserId || '').trim()
    const newPassword = String(body.newPassword || '')
    const masterPin = String(body.masterPin || '')

    if (!masterPin || masterPin !== superadminMasterPin) {
      return NextResponse.json(
        { error: 'Master PIN Superadmin salah.' },
        { status: 403 }
      )
    }

    if (!targetUserId) {
      return NextResponse.json(
        { error: 'ID target user wajib disertakan.' },
        { status: 400 }
      )
    }

    if (newPassword.length < 6) {
      return NextResponse.json(
        { error: 'Password baru minimal 6 karakter.' },
        { status: 400 }
      )
    }

    const { error: updateErr } = await adminClient.auth.admin.updateUserById(targetUserId, {
      password: newPassword,
    })

    if (updateErr) {
      return NextResponse.json(
        { error: `Gagal mereset password: ${updateErr.message}` },
        { status: 400 }
      )
    }

    return NextResponse.json({
      success: true,
      message: 'Password akun berhasil direset.',
    })
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Terjadi kesalahan internal server.' },
      { status: 500 }
    )
  }
}
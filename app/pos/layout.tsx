'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import {
  ShoppingCart,
  LayoutDashboard,
  Boxes,
  Truck,
  ClipboardList,
  ArrowLeftRight,
  Warehouse,
  BarChart3,
  LogOut,
} from 'lucide-react'

const ADMIN_TABS = [
  { href: '/pos/admin', label: 'Ringkasan', icon: LayoutDashboard },
  { href: '/pos/admin/products', label: 'Produk', icon: Boxes },
  { href: '/pos/admin/stocks', label: 'Stok Cabang', icon: Warehouse },
  { href: '/pos/admin/purchase-orders', label: 'Barang Masuk (PO)', icon: ClipboardList },
  { href: '/pos/admin/transfers', label: 'Mutasi Cabang', icon: ArrowLeftRight },
  { href: '/pos/admin/suppliers', label: 'Supplier', icon: Truck },
  { href: '/pos/admin/reports', label: 'Laporan', icon: BarChart3 },
]

export default function POSLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const [authorized, setAuthorized] = useState(false)

  const isAdminArea = pathname?.startsWith('/pos/admin')

  useEffect(() => {
    let isMounted = true

    const checkAccess = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession()

        if (!session) {
          if (isMounted) router.replace('/login')
          return
        }

        const { data: userData, error } = await supabase
          .from('users')
          .select('role')
          .eq('email', session.user.email)
          .single()

        if (!isMounted) return

        if (error || !userData) {
          router.replace('/login')
          return
        }

        const role = userData.role?.toLowerCase().trim()

        // Cashier & Admin lama masuk ke workspace yang sama
        if (role !== 'cashier' && role !== 'admin') {
          if (role === 'owner') router.replace('/dashboard/owner')
          else if (role === 'inventory') router.replace('/inventory')
          else router.replace('/login')
          return
        }

        setAuthorized(true)
      } catch {
        if (isMounted) router.replace('/login')
      }
    }

    checkAccess()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' && isMounted) {
        setAuthorized(false)
        router.replace('/login')
      }
    })

    return () => {
      isMounted = false
      subscription.unsubscribe()
    }
  }, [router])

  const handleLogout = async () => {
    await supabase.auth.signOut()
    router.replace('/login')
  }

  if (!authorized) {
    return (
      <div className="min-h-dvh w-full flex flex-col items-center justify-center bg-slate-50 text-slate-800 font-sans space-y-3 px-4">
        <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-xs font-semibold tracking-wide text-slate-500 text-center">
          Menyiapkan Workspace Kasir &amp; Admin...
        </p>
      </div>
    )
  }

  return (
    <div className="min-h-dvh flex flex-col bg-slate-50">
      {/* Top Workspace Switcher Bar */}
      <header className="bg-slate-900 text-white border-b border-slate-800 px-3 sm:px-5 py-2 flex items-center justify-between gap-2 shrink-0 z-30">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <Link
            href="/pos"
            className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition shrink-0 ${
              !isAdminArea
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            <span>Terminal POS</span>
          </Link>

          <Link
            href="/pos/admin"
            className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition shrink-0 ${
              isAdminArea
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
            <span>Menu Admin</span>
          </Link>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-rose-300 hover:bg-rose-500/15 hover:text-rose-200 inline-flex items-center gap-1.5 transition shrink-0 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Keluar</span>
        </button>
      </header>

      {/* Sub-Navbar Khusus Saat Berada di Menu Admin */}
      {isAdminArea && (
        <nav className="bg-white border-b border-slate-200 px-3 sm:px-5 py-2 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {ADMIN_TABS.map((tab) => {
            const Icon = tab.icon
            const active = pathname === tab.href
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition shrink-0 ${
                  active
                    ? 'bg-blue-50 text-blue-700 border border-blue-200'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </Link>
            )
          })}
        </nav>
      )}

      {/* Konten Utama */}
      <div className="flex-1 min-h-0">{children}</div>
    </div>
  )
}
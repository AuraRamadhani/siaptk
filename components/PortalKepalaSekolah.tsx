'use client';
/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/set-state-in-effect -- bentuk respons API belum punya tipe bersama; ditandai untuk dirapikan bertahap. */

import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  FolderArchive,
  ClipboardCheck,
  GraduationCap,
  AlertCircle,
  Clock,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import PanelKelompok from '@/components/PanelKelompok';
import PanelArsip from '@/components/PanelArsip';
import PanelAlumni from '@/components/PanelAlumni';
import PanelDaftarUlangKepalaSekolah from '@/components/PanelDaftarUlangKepalaSekolah';

type Dashboard = {
  siswa: { total: number; aktif: number; pendaftar: number };
  keuangan: {
    totalSaldo: number;
    totalTagihan: number;
    tunggakan: number;
    persenTertagih: number;
    tagihanLunas: number;
  };
  bulanIni: { setor: number; tarik: number; jumlahTransaksi: number; antreanVerifikasi: number };
  perJenis: { jenis: string; jumlah: number; lunas: number; nominal: number }[];
};

const rp = (n: number) => `Rp${Number(n || 0).toLocaleString('id-ID')}`;

type Tab = 'dashboard' | 'verifikasi_berkas' | 'daftar_ulang' | 'kelompok' | 'arsip' | 'alumni';

const TABS: { id: Tab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'verifikasi_berkas', label: 'Verifikasi Berkas', icon: ClipboardCheck },
  { id: 'daftar_ulang', label: 'Verifikasi Lanjut Kelas', icon: UserCheck },
  { id: 'kelompok', label: 'Pengelompokan Rombel', icon: Users },
  { id: 'arsip', label: 'Arsip Digital Siswa', icon: FolderArchive },
  { id: 'alumni', label: 'Data Alumni (DB 2)', icon: GraduationCap },
];

const TAB_INFO: Record<Tab, { title: string; desc: string }> = {
  dashboard: {
    title: 'Dashboard Kepala Sekolah',
    desc: 'Rekapitulasi keuangan sekolah, statistik siswa aktif, dan arus kas tabungan berjalan.',
  },
  verifikasi_berkas: {
    title: 'Verifikasi Berkas Calon Siswa Baru',
    desc: 'Periksa keabsahan berkas persyaratan calon siswa (Akta, Foto, KIA, KK, KTP). Setelah disetujui, tagihan pendaftaran dapat dibayar oleh orang tua.',
  },
  daftar_ulang: {
    title: 'Verifikasi Daftar Ulang & Lanjut Kelompok',
    desc: 'Persetujuan siswa lama yang mengajukan lanjut ke kelompok berikutnya (KB ke TK A, TK A ke TK B). Setelah disetujui, tagihan daftar ulang diterbitkan oleh Bendahara.',
  },
  kelompok: {
    title: 'Pengelompokan Rombongan Belajar',
    desc: 'Atur dan pantau pembagian rombongan belajar (KB, TK A, TK B) berdasarkan usia siswa.',
  },
  arsip: {
    title: 'Arsip Digital Siswa Terdaftar',
    desc: 'Pusat arsip berkas lengkap, dokumen identitas, dan riwayat kelompok bagi seluruh siswa aktif yang terdaftar.',
  },
  alumni: {
    title: 'Kelulusan Siswa & Data Alumni (Database 2)',
    desc: 'Pengelolaan siswa lulus dan pencatatan riwayat alumni yang disimpan ke database sekunder (alumni_siaptk).',
  },
};

export default function PortalKepalaSekolah() {
  const [tab, setTab] = useState<Tab>('dashboard');
  const [data, setData] = useState<Dashboard | null>(null);
  const [jumlahBerkasPending, setJumlahBerkasPending] = useState<number>(0);
  const [jumlahLanjutKelasPending, setJumlahLanjutKelasPending] = useState<number>(0);
  const [pesan, setPesan] = useState('');
  const [loading, setLoading] = useState(true);

  const muat = async () => {
    setLoading(true);
    try {
      const [d, bRes, duRes] = await Promise.all([
        fetch('/api/dashboard', { cache: 'no-store' }).then((x) => x.json()).catch(() => ({ data: null })),
        fetch('/api/arsip?status=PENDAFTAR&perluVerifikasi=1', { cache: 'no-store' }).then((x) => x.json()).catch(() => ({ data: [] })),
        fetch('/api/daftar-ulang?status=MENUNGGU_VERIFIKASI_KEPALA_SEKOLAH', { cache: 'no-store' }).then((x) => x.json()).catch(() => ({ data: { pengajuan: [] } })),
      ]);
      setData(d.data || null);
      setJumlahBerkasPending(Array.isArray(bRes.data) ? bRes.data.length : 0);
      const listDu = duRes.data?.pengajuan || duRes.data || [];
      setJumlahLanjutKelasPending(
        Array.isArray(listDu)
          ? listDu.filter((x: any) => x.status === 'MENUNGGU_VERIFIKASI_KEPALA_SEKOLAH').length
          : 0
      );
    } catch {
      setPesan('Gagal memuat dashboard.');
    }
    setLoading(false);
  };

  useEffect(() => {
    muat();
  }, []);

  const kpi = [
    { label: 'Siswa Aktif', nilai: String(data?.siswa.aktif ?? 0), sub: `${data?.siswa.pendaftar ?? 0} calon pendaftar`, icon: Users },
    { label: 'Saldo Tabungan', nilai: rp(data?.keuangan.totalSaldo ?? 0), sub: 'seluruh siswa terdaftar', icon: GraduationCap },
    { label: 'Tunggakan', nilai: rp(data?.keuangan.tunggakan ?? 0), sub: `${data?.keuangan.persenTertagih ?? 0}% tertagih`, icon: AlertCircle },
    {
      label: 'Antrean Verifikasi',
      nilai: String(data?.bulanIni.antreanVerifikasi ?? 0),
      sub: 'transaksi menunggu',
      icon: Clock,
    },
  ];

  return (
    <div className="w-full px-4 sm:px-6 md:px-10 py-6 md:py-8">
      <div className="flex flex-col lg:flex-row gap-6">
        {/* SIDEBAR NAVIGATION */}
        <div className="w-full lg:w-64 space-y-4 shrink-0">
          <div className="bg-white p-4 rounded-3xl border border-slate-200 shadow-xs space-y-1">
            <div className="px-3 py-2 text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-[#095c51]" />
              <span>MENU PORTAL</span>
            </div>

            {TABS.map((t) => {
              const Icon = t.icon;
              const isActive = tab === t.id;

              let badgeCount = 0;
              let badgeColor = 'bg-teal-100 text-[#095c51]';

              if (t.id === 'verifikasi_berkas') {
                badgeCount = jumlahBerkasPending;
                badgeColor = 'bg-amber-100 text-amber-800';
              } else if (t.id === 'daftar_ulang') {
                badgeCount = jumlahLanjutKelasPending;
                badgeColor = 'bg-amber-100 text-amber-800';
              }

              return (
                <button
                  key={t.id}
                  onClick={() => {
                    setTab(t.id);
                    muat();
                  }}
                  className={`w-full flex items-center justify-between px-4 py-3 rounded-2xl text-xs font-medium transition cursor-pointer ${
                    isActive
                      ? 'bg-teal-50 text-[#095c51] font-bold border-l-4 border-[#095c51]'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span className="flex items-center space-x-3">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{t.label}</span>
                  </span>
                  {badgeCount > 0 && (
                    <span className={`px-2 py-0.5 text-[10px] rounded-full font-bold transition ${badgeColor}`}>
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* INFO BADGE CARD */}
          <div className="bg-white p-4 rounded-3xl border border-slate-200 shadow-xs flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-teal-100 text-[#095c51] flex items-center justify-center font-bold text-sm">
              KS
            </div>
            <div className="min-w-0">
              <div className="font-bold text-xs text-slate-900 truncate">Kepala Sekolah</div>
              <div className="text-[10px] text-slate-400">Pimpinan & Otorisasi</div>
            </div>
          </div>
        </div>

        {/* MAIN CONTENT AREA */}
        <div className="flex-1 min-w-0 space-y-6">
          {/* HEADER CARD */}
          <div className="bg-white p-6 sm:p-8 rounded-3xl border border-slate-200 shadow-xs flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900">{TAB_INFO[tab].title}</h1>
              <p className="text-xs text-slate-500 mt-1">{TAB_INFO[tab].desc}</p>
            </div>
            <button
              onClick={muat}
              disabled={loading}
              className="px-4 py-2.5 rounded-2xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold transition flex items-center gap-2 cursor-pointer shadow-xs disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Muat Ulang</span>
            </button>
          </div>

          {pesan && (
            <div className="text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-2xl px-5 py-3 flex items-center justify-between">
              <span>{pesan}</span>
              <button
                onClick={() => setPesan('')}
                className="text-amber-800 font-bold hover:underline cursor-pointer text-[11px]"
              >
                Tutup
              </button>
            </div>
          )}

          {tab === 'verifikasi_berkas' && <PanelArsip mode="verifikasi_pendaftaran" />}
          {tab === 'daftar_ulang' && <PanelDaftarUlangKepalaSekolah />}
          {tab === 'kelompok' && <PanelKelompok />}
          {tab === 'arsip' && <PanelArsip mode="arsip_aktif" />}
          {tab === 'alumni' && <PanelAlumni />}

          {tab === 'dashboard' && (
            <>
              {/* KPI Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {kpi.map((k) => {
                  const Icon = k.icon;
                  return (
                    <div key={k.label} className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">{k.label}</span>
                        <div className="w-7 h-7 rounded-xl bg-teal-50 text-[#095c51] flex items-center justify-center">
                          <Icon className="w-3.5 h-3.5" />
                        </div>
                      </div>
                      <div className="text-xl font-extrabold text-slate-900 mt-2">{k.nilai}</div>
                      <div className="text-[11px] text-slate-500 mt-1">{k.sub}</div>
                    </div>
                  );
                })}
              </div>

              <div className="grid lg:grid-cols-2 gap-6">
                {/* Penerimaan per jenis tagihan */}
                <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-6 space-y-4">
                  <h2 className="text-sm font-bold text-slate-900">Penerimaan per Jenis Tagihan</h2>
                  {(data?.perJenis || []).map((j) => {
                    const persen = j.jumlah > 0 ? Math.round((j.lunas / j.jumlah) * 100) : 0;
                    return (
                      <div key={j.jenis} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-semibold text-slate-700">{j.jenis}</span>
                          <span className="text-slate-500">
                            {j.lunas}/{j.jumlah} lunas · {rp(j.nominal)}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div className="h-full rounded-full bg-[#095c51]" style={{ width: `${persen}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Arus tabungan bulan berjalan */}
                <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-6 space-y-4">
                  <h2 className="text-sm font-bold text-slate-900">Arus Tabungan Bulan Ini</h2>
                  <div className="grid grid-cols-3 gap-3 text-center">
                    <div className="rounded-2xl bg-emerald-50 p-4 border border-emerald-100">
                      <div className="text-[11px] text-emerald-700 font-semibold">Setoran</div>
                      <div className="text-sm font-extrabold text-emerald-800 mt-1">{rp(data?.bulanIni.setor ?? 0)}</div>
                    </div>
                    <div className="rounded-2xl bg-rose-50 p-4 border border-rose-100">
                      <div className="text-[11px] text-rose-700 font-semibold">Penarikan/SPP</div>
                      <div className="text-sm font-extrabold text-rose-800 mt-1">{rp(data?.bulanIni.tarik ?? 0)}</div>
                    </div>
                    <div className="rounded-2xl bg-slate-50 p-4 border border-slate-100">
                      <div className="text-[11px] text-slate-600 font-semibold">Transaksi</div>
                      <div className="text-sm font-extrabold text-slate-800 mt-1">{data?.bulanIni.jumlahTransaksi ?? 0}</div>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Hanya transaksi terverifikasi yang dihitung pada arus bulan berjalan.
                  </p>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

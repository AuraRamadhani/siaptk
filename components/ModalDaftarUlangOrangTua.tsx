'use client';

import React, { useEffect, useState } from 'react';
import {
  X,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Clock,
  GraduationCap,
  Building2,
  Globe,
  Calendar,
  Sparkles,
  ShieldAlert,
} from 'lucide-react';

interface ModalDaftarUlangOrangTuaProps {
  open: boolean;
  onClose: () => void;
  child: {
    id: string;
    name: string;
    nik: string;
    group: string;
    birthDate: string;
    tglLahir?: string;
  } | null;
  onSuccess: () => void;
}

type SlotItem = {
  idSlot: string;
  tanggal: string;
  jam: string;
  kuota: number;
  sisa: number;
};

const formatTanggalSlot = (s: string) =>
  new Date(s).toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

const formatJamSlot = (s: string) =>
  s.includes('T') ? s.slice(11, 16) : s.slice(0, 5);

export default function ModalDaftarUlangOrangTua({
  open,
  onClose,
  child,
  onSuccess,
}: ModalDaftarUlangOrangTuaProps) {
  const [kelompokList, setKelompokList] = useState<any[]>([]);
  const [tahunAjaranList, setTahunAjaranList] = useState<any[]>([]);
  const [slotList, setSlotList] = useState<SlotItem[]>([]);
  const [idKelompokTujuan, setIdKelompokTujuan] = useState('');
  const [idTahunAjaran, setIdTahunAjaran] = useState('');
  const [jalur, setJalur] = useState<'Daring' | 'Onsite'>('Daring');
  const [idSlot, setIdSlot] = useState('');
  const [catatan, setCatatan] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Periksa apakah anak saat ini sudah di TK B (bukan Kelompok Bermain/KB)
  const isTkB = Boolean(
    child &&
      !((child.group || '').toLowerCase().includes('bermain') || (child.group || '').toLowerCase().includes('kb')) &&
      ((child.group || '').toLowerCase().includes('tk b') ||
        /\bkelompok\s*b\b/i.test(child.group || ''))
  );

  // Muat kelompok, tahun ajaran, dan slot saat modal dibuka
  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setErrorMsg('');
    setIdSlot('');

    Promise.all([
      fetch('/api/daftar-ulang').then((res) => res.json()),
      fetch('/api/slot-jadwal?future=1').then((res) => res.json()).catch(() => ({ success: false, data: [] })),
    ])
      .then(([duRes, slotRes]) => {
        if (slotRes.success && slotRes.data) {
          setSlotList(slotRes.data || []);
        }

        if (duRes.success && duRes.data?.metadata) {
          const kList: any[] = duRes.data.metadata.kelompok || [];
          const tList: any[] = duRes.data.metadata.tahunAjaran || [];
          setKelompokList(kList);
          setTahunAjaranList(tList);

          // Rekomendasikan tahun ajaran aktif atau terbaru
          if (tList.length > 0) {
            const aktif = tList.find((t: any) => t.statusAktif) || tList[0];
            setIdTahunAjaran(aktif.idTahunAjaran);
          }

          // Rekomendasikan kelompok tujuan berdasarkan kelompok sekarang
          if (child && kList.length > 0) {
            const currentName = (child.group || '').toLowerCase();
            let target = null;
            if (currentName.includes('kb') || currentName.includes('bermain')) {
              target = kList.find((k: any) => k.nama.toLowerCase().includes('tk a'));
            } else if (currentName.includes('tk a') || currentName.includes('kelompok a')) {
              target = kList.find((k: any) => k.nama.toLowerCase().includes('tk b'));
            }
            if (!target && kList.length > 0) {
              target = kList[0];
            }
            if (target) {
              setIdKelompokTujuan(target.idKelompok);
            }
          }
        }
      })
      .catch((err) => {
        console.error('Gagal memuat metadata daftar ulang:', err);
        setErrorMsg('Gagal memuat opsi kelompok & jadwal kedatangan.');
      })
      .finally(() => setLoading(false));
  }, [open, child]);

  if (!open || !child) return null;

  // Filter opsi kelompok: hanya jenjang yang lebih tinggi
  const kelompokTersedia = kelompokList.filter((k) => {
    const currentName = (child.group || '').toLowerCase();
    if (currentName.includes('tk a') || currentName.includes('kelompok a')) {
      return k.nama.toLowerCase().includes('tk b');
    }
    if (currentName.includes('kb') || currentName.includes('bermain')) {
      return !k.nama.toLowerCase().includes('kb');
    }
    return true;
  });

  // Hitung usia anak per 1 Juli tahun ajaran target
  const tahunTarget = tahunAjaranList.find((t) => t.idTahunAjaran === idTahunAjaran);
  const kelompokTarget = kelompokList.find((k) => k.idKelompok === idKelompokTujuan);

  let usiaLabel = '-';
  let memenuhiSyarat = true;

  if (child.birthDate || child.tglLahir) {
    const tglLahirDate = new Date(child.tglLahir || child.birthDate);
    if (!isNaN(tglLahirDate.getTime())) {
      let acuanYear = new Date().getFullYear();
      if (tahunTarget?.periode) {
        const match = tahunTarget.periode.match(/\d{4}/);
        if (match) acuanYear = parseInt(match[0], 10);
      }
      const acuan = tahunTarget?.tanggalAcuan
        ? new Date(tahunTarget.tanggalAcuan)
        : new Date(acuanYear, 6, 1);

      let tahun = acuan.getFullYear() - tglLahirDate.getFullYear();
      let bulan = acuan.getMonth() - tglLahirDate.getMonth();
      const hari = acuan.getDate() - tglLahirDate.getDate();
      if (hari < 0) bulan--;
      if (bulan < 0) {
        tahun--;
        bulan += 12;
      }
      usiaLabel = `${tahun} tahun ${bulan} bulan`;

      if (kelompokTarget && kelompokTarget.usiaMin) {
        memenuhiSyarat = tahun >= kelompokTarget.usiaMin;
      }
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isTkB) {
      setErrorMsg('Siswa sudah di jenjang tertinggi (TK B) dan tidak dapat daftar ulang kelompok lagi.');
      return;
    }

    if (!idKelompokTujuan || !idTahunAjaran) {
      setErrorMsg('Harap pilih kelompok tujuan dan tahun ajaran baru.');
      return;
    }

    if (jalur === 'Onsite' && !idSlot) {
      setErrorMsg('Harap pilih slot waktu kedatangan ke sekolah terlebih dahulu.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');

    try {
      const res = await fetch('/api/daftar-ulang', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idAnak: child.id,
          idKelompokTujuan,
          idTahunAjaran,
          jalur,
          idSlot: jalur === 'Onsite' ? idSlot : undefined,
          catatanOrangTua: catatan,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        setErrorMsg(json.error || 'Gagal mengirim pengajuan daftar ulang.');
        setSubmitting(false);
        return;
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || 'Terjadi kesalahan pada server.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header Modal */}
        <div className="px-6 py-5 bg-gradient-to-r from-[#095c51] to-[#0d7a6c] text-white flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 bg-white/10 rounded-2xl backdrop-blur-md">
              <GraduationCap className="w-6 h-6 text-emerald-300" />
            </div>
            <div>
              <h3 className="font-bold text-base leading-tight">Daftar Ulang / Lanjut Kelas</h3>
              <p className="text-xs text-emerald-100/90 mt-0.5">
                Konfirmasi kenaikan kelompok siswa untuk tahun ajaran baru
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-white/80 hover:text-white hover:bg-white/10 rounded-full transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Konten Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto">
          {errorMsg && (
            <div className="p-4 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-2xl flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Perhatian</div>
                <div>{errorMsg}</div>
              </div>
            </div>
          )}

          {/* Alert jika sudah TK B */}
          {isTkB && (
            <div className="p-4 bg-purple-50 border border-purple-200 text-purple-900 rounded-2xl flex items-start gap-3 text-xs">
              <ShieldAlert className="w-5 h-5 text-purple-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Jenjang Tertinggi (TK B)</div>
                <div className="mt-0.5 leading-relaxed">
                  Ananda <strong>{child.name}</strong> saat ini sudah berada di kelompok tertinggi (TK B).
                  Setelah menyelesaikan tahun ajaran di TK B, siswa akan melanjutkan ke jenjang Sekolah Dasar (SD)
                  sebagai alumni dan tidak perlu melakukan daftar ulang kelompok lagi.
                </div>
              </div>
            </div>
          )}

          {/* Kartu Ringkasan Siswa */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-between">
            <div>
              <div className="text-[11px] font-semibold text-slate-400">NAMA SISWA</div>
              <div className="text-sm font-bold text-slate-800">{child.name}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">NIK: {child.nik}</div>
            </div>
            <div className="text-right">
              <div className="text-[11px] font-semibold text-slate-400">KELOMPOK SAAT INI</div>
              <span className="inline-block mt-1 px-3 py-1 bg-amber-100 text-amber-800 rounded-lg text-xs font-bold">
                {child.group || 'Belum Dikelompokkan'}
              </span>
            </div>
          </div>

          {/* ========================================================= */}
          {/* 1. PILIHAN JALUR DI AWAL (DARING ATAU ONSITE)           */}
          {/* ========================================================= */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-2">
              PILIH METODE PENDAFTARAN ULANG <span className="text-rose-500">*</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Opsi Daring */}
              <div
                onClick={() => setJalur('Daring')}
                className={`p-3.5 rounded-2xl border-2 cursor-pointer transition flex items-start space-x-3 ${
                  jalur === 'Daring'
                    ? 'border-[#095c51] bg-teal-50/70 shadow-xs'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div
                  className={`p-2 rounded-xl shrink-0 mt-0.5 ${
                    jalur === 'Daring'
                      ? 'bg-[#095c51] text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  <Globe className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">1. Daring (Online)</span>
                    <input
                      type="radio"
                      name="jalurPilihan"
                      checked={jalur === 'Daring'}
                      onChange={() => setJalur('Daring')}
                      className="accent-[#095c51]"
                    />
                  </div>
                  <p className="text-[10.5px] text-slate-500 mt-1 leading-snug">
                    Langsung isi formulir online dan bayar via transfer bank dari rumah.
                  </p>
                </div>
              </div>

              {/* Opsi Onsite */}
              <div
                onClick={() => setJalur('Onsite')}
                className={`p-3.5 rounded-2xl border-2 cursor-pointer transition flex items-start space-x-3 ${
                  jalur === 'Onsite'
                    ? 'border-[#095c51] bg-teal-50/70 shadow-xs'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div
                  className={`p-2 rounded-xl shrink-0 mt-0.5 ${
                    jalur === 'Onsite'
                      ? 'bg-[#095c51] text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  <Building2 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">2. Onsite (Di Sekolah)</span>
                    <input
                      type="radio"
                      name="jalurPilihan"
                      checked={jalur === 'Onsite'}
                      onChange={() => setJalur('Onsite')}
                      className="accent-[#095c51]"
                    />
                  </div>
                  <p className="text-[10.5px] text-slate-500 mt-1 leading-snug">
                    Pilih slot booking kedatangan &amp; bayar tunai di loket bendahara sekolah.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* ========================================================= */}
          {/* KHUSUS JALUR ONSITE: PILIH SLOT BOOKING KEDATANGAN       */}
          {/* ========================================================= */}
          {jalur === 'Onsite' && (
            <div className="p-4 bg-teal-50/70 border border-teal-200 rounded-2xl space-y-2.5">
              <div className="flex items-center space-x-2 text-xs font-bold text-[#095c51]">
                <Calendar className="w-4 h-4" />
                <span>Pilih Slot Waktu Kedatangan ke Sekolah *</span>
              </div>
              <select
                value={idSlot}
                onChange={(e) => setIdSlot(e.target.value)}
                required={jalur === 'Onsite'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold focus:ring-2 focus:ring-[#095c51] focus:border-transparent bg-white"
              >
                <option value="">— Pilih Jadwal Waktu Kunjungan —</option>
                {slotList.map((s) => (
                  <option key={s.idSlot} value={s.idSlot} disabled={s.sisa === 0}>
                    {formatTanggalSlot(s.tanggal)} · Pukul {formatJamSlot(s.jam)} WIB (Sisa kuota: {s.sisa})
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Jadwal kedatangan ini akan dibooking untuk Anda agar bendahara siap melayani pembayaran dan verifikasi langsung di sekolah.
              </p>
            </div>
          )}

          {/* ========================================================= */}
          {/* FORM ISIAN: TAHUN AJARAN & KELOMPOK TUJUAN                */}
          {/* ========================================================= */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Tahun Ajaran Baru <span className="text-rose-500">*</span>
              </label>
              <select
                value={idTahunAjaran}
                onChange={(e) => setIdTahunAjaran(e.target.value)}
                disabled={isTkB}
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-medium focus:ring-2 focus:ring-[#095c51] focus:border-transparent bg-white disabled:bg-slate-100"
              >
                <option value="">— Pilih Tahun Ajaran —</option>
                {tahunAjaranList.map((t) => (
                  <option key={t.idTahunAjaran} value={t.idTahunAjaran}>
                    {t.periode} {t.statusAktif ? '(Aktif)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Kelompok Tujuan <span className="text-rose-500">*</span>
              </label>
              <select
                value={idKelompokTujuan}
                onChange={(e) => setIdKelompokTujuan(e.target.value)}
                disabled={isTkB}
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-medium focus:ring-2 focus:ring-[#095c51] focus:border-transparent bg-white disabled:bg-slate-100"
              >
                <option value="">— Pilih Kelompok —</option>
                {kelompokTersedia.map((k) => (
                  <option key={k.idKelompok} value={k.idKelompok}>
                    {k.nama} (Usia {k.usiaMin} - {k.usiaMaks} th)
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Banner Validasi Usia Otomatis */}
          {!isTkB && kelompokTarget && (
            <div
              className={`p-4 rounded-2xl border text-xs flex items-start gap-3 transition ${
                memenuhiSyarat
                  ? 'bg-emerald-50/80 border-emerald-200 text-emerald-800'
                  : 'bg-amber-50/80 border-amber-200 text-amber-800'
              }`}
            >
              {memenuhiSyarat ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <div className="font-bold">
                  Validasi Usia per 1 Juli {tahunTarget?.periode?.split('/')[0] || ''}
                </div>
                <div>
                  Perkiraan usia anak saat mulai tahun ajaran baru:{' '}
                  <span className="font-bold underline">{usiaLabel}</span>.
                </div>
                <div className="text-[11px] leading-relaxed">
                  {memenuhiSyarat ? (
                    <span>
                      Siswa memenuhi syarat usia minimal {kelompokTarget.nama} (minimal{' '}
                      {kelompokTarget.usiaMin} tahun).
                    </span>
                  ) : (
                    <span>
                      Perhatian: Usia anak masih di bawah batas normal {kelompokTarget.nama} ({kelompokTarget.usiaMin} tahun).
                      Pengajuan tetap dapat dikirim untuk ditinjau khusus oleh Kepala Sekolah.
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Catatan Tambahan Orang Tua */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Catatan untuk Sekolah (Opsional)
            </label>
            <textarea
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              disabled={isTkB}
              rows={2}
              placeholder={
                jalur === 'Onsite'
                  ? 'Contoh: Akan hadir untuk verifikasi berkas fisik dan bayar tunai di sekolah.'
                  : 'Contoh: Mengajukan lanjut ke jenjang berikutnya, mohon diverifikasi.'
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-[#095c51] focus:border-transparent placeholder:text-slate-400 disabled:bg-slate-100"
            />
          </div>

          {/* Alur Verifikasi Bertingkat */}
          <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 text-[11px] text-slate-600 space-y-1.5">
            <div className="font-bold text-slate-700 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#095c51]" />
              <span>Alur Verifikasi Bertingkat:</span>
            </div>
            <ol className="list-decimal pl-4 space-y-0.5 text-[10.5px]">
              <li>Pengajuan dikirim dan diverifikasi oleh <strong>Kepala Sekolah</strong>.</li>
              <li>Setelah disetujui Kepala Sekolah, <strong>Bendahara</strong> akan menerbitkan tagihan daftar ulang.</li>
              <li>
                {jalur === 'Onsite'
                  ? 'Datang sesuai slot jadwal kedatangan untuk pembayaran tunai di loket bendahara sekolah.'
                  : 'Selesaikan pembayaran via transfer bank agar siswa langsung aktif di kelompok baru.'}
              </li>
            </ol>
          </div>

          {/* Tombol Aksi */}
          <div className="pt-2 flex items-center justify-end space-x-3">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-5 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-bold transition cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={
                submitting ||
                loading ||
                isTkB ||
                !idKelompokTujuan ||
                !idTahunAjaran ||
                (jalur === 'Onsite' && !idSlot)
              }
              className="px-6 py-2.5 bg-[#095c51] hover:bg-[#074b42] text-white rounded-xl text-xs font-bold shadow-md hover:shadow-lg transition flex items-center space-x-2 cursor-pointer disabled:opacity-50"
            >
              <span>
                {submitting
                  ? 'Mengirim...'
                  : jalur === 'Onsite'
                  ? 'Booking Slot & Kirim Pengajuan Onsite'
                  : 'Kirim Pengajuan Daring ke Kepala Sekolah'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

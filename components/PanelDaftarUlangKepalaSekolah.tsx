'use client';

import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  AlertCircle,
  Clock,
  UserCheck,
  Search,
  RefreshCw,
  ArrowRight,
  ShieldAlert,
  GraduationCap,
} from 'lucide-react';
import Paginasi, { usePaginasi } from '@/components/Paginasi';

export default function PanelDaftarUlangKepalaSekolah() {
  const [pengajuanList, setPengajuanList] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<string>('SEMUA');
  const [cari, setCari] = useState('');
  const [pesan, setPesan] = useState<{ teks: string; tipe: 'sukses' | 'error' } | null>(null);

  // Modal konfirmasi tolak
  const [modalTolak, setModalTolak] = useState<{
    idPengajuan: string;
    namaSiswa: string;
    kelompokTujuan: string;
  } | null>(null);
  const [alasanTolak, setAlasanTolak] = useState('');
  const [prosesAksi, setProsesAksi] = useState(false);

  const muatData = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/daftar-ulang');
      const json = await res.json();
      if (json.success && json.data) {
        setPengajuanList(json.data.pengajuan || []);
      }
    } catch (err) {
      console.error('Gagal memuat daftar ulang:', err);
      setPesan({ teks: 'Gagal memuat data pengajuan daftar ulang.', tipe: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    muatData();
  }, []);

  // Filter list
  const filtered = pengajuanList.filter((item) => {
    const cocokStatus =
      filterStatus === 'SEMUA' ||
      (filterStatus === 'MENUNGGU' && item.status === 'MENUNGGU_VERIFIKASI_KEPALA_SEKOLAH') ||
      (filterStatus === 'DISETUJUI' && item.status === 'DISETUJUI_KEPALA_SEKOLAH') ||
      (filterStatus === 'LUNAS' && item.status === 'LUNAS') ||
      (filterStatus === 'DITOLAK' && item.status === 'DITOLAK');

    const keyword = cari.toLowerCase();
    const cocokCari =
      !keyword ||
      item.anak.nama.toLowerCase().includes(keyword) ||
      item.anak.nik.includes(keyword) ||
      (item.kelompokTujuan?.nama || '').toLowerCase().includes(keyword);

    return cocokStatus && cocokCari;
  });

  const paginasi = usePaginasi(filtered, 10);

  // Aksi persetujuan Kepala Sekolah
  const tanganiPersetujuan = async (idPengajuan: string, keputusan: 'SETUJU' | 'TOLAK', alasan?: string) => {
    setProsesAksi(true);
    try {
      const res = await fetch('/api/daftar-ulang', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          aksi: 'verifikasi_kepala_sekolah',
          idPengajuan,
          keputusan,
          catatanPenolakan: alasan,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        setPesan({ teks: json.error || 'Gagal memproses persetujuan.', tipe: 'error' });
        return;
      }

      setPesan({
        teks: json.message || (keputusan === 'SETUJU' ? 'Pengajuan berhasil disetujui!' : 'Pengajuan ditolak.'),
        tipe: 'sukses',
      });
      setModalTolak(null);
      setAlasanTolak('');
      muatData();
    } catch (err: any) {
      setPesan({ teks: err.message || 'Kesalahan koneksi ke server.', tipe: 'error' });
    } finally {
      setProsesAksi(false);
    }
  };

  const jumlahMenunggu = pengajuanList.filter((p) => p.status === 'MENUNGGU_VERIFIKASI_KEPALA_SEKOLAH').length;
  const jumlahDisetujui = pengajuanList.filter((p) => p.status === 'DISETUJUI_KEPALA_SEKOLAH' || p.status === 'MENUNGGU_PEMBAYARAN').length;
  const jumlahLunas = pengajuanList.filter((p) => p.status === 'LUNAS').length;

  return (
    <div className="space-y-6">
      {/* Alert Notifikasi */}
      {pesan && (
        <div
          className={`px-5 py-3.5 rounded-2xl text-xs font-semibold flex items-center justify-between border ${
            pesan.tipe === 'sukses'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{pesan.teks}</span>
          <button
            onClick={() => setPesan(null)}
            className="font-bold underline text-[11px] cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs">
          <div className="text-[11px] font-bold text-slate-400">TOTAL PENGAJUAN</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{pengajuanList.length}</div>
          <div className="text-[10px] text-slate-400 mt-1">Siswa mengajukan lanjut kelas</div>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-amber-200 bg-amber-50/20 shadow-xs">
          <div className="text-[11px] font-bold text-amber-700 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            <span>PERLU VERIFIKASI KEPSEK</span>
          </div>
          <div className="text-2xl font-extrabold text-amber-900 mt-1">{jumlahMenunggu}</div>
          <div className="text-[10px] text-amber-600 mt-1">Menunggu persetujuan Kepala Sekolah</div>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-blue-200 bg-blue-50/20 shadow-xs">
          <div className="text-[11px] font-bold text-blue-700 flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5" />
            <span>DISETUJUI KEPSEK</span>
          </div>
          <div className="text-2xl font-extrabold text-blue-900 mt-1">{jumlahDisetujui}</div>
          <div className="text-[10px] text-blue-600 mt-1">Lanjut ke penerbitan tagihan Bendahara</div>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-emerald-200 bg-emerald-50/20 shadow-xs">
          <div className="text-[11px] font-bold text-emerald-700 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>LUNAS & AKTIF DI KELOMPOK BARU</span>
          </div>
          <div className="text-2xl font-extrabold text-emerald-900 mt-1">{jumlahLunas}</div>
          <div className="text-[10px] text-emerald-600 mt-1">Sudah terdaftar resmi di kelompok baru</div>
        </div>
      </div>

      {/* Filter & Toolbar */}
      <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          {[
            { id: 'SEMUA', label: 'Semua Status' },
            { id: 'MENUNGGU', label: `Menunggu Verifikasi (${jumlahMenunggu})` },
            { id: 'DISETUJUI', label: 'Disetujui Kepsek' },
            { id: 'LUNAS', label: 'Lunas & Aktif' },
            { id: 'DITOLAK', label: 'Ditolak' },
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => setFilterStatus(item.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                filterStatus === item.id
                  ? 'bg-[#095c51] text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto">
          <div className="relative flex-1 md:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={cari}
              onChange={(e) => setCari(e.target.value)}
              placeholder="Cari nama atau NIK siswa..."
              className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-[#095c51] focus:border-transparent"
            />
          </div>
          <button
            onClick={muatData}
            disabled={loading}
            className="p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer transition shadow-xs disabled:opacity-50"
            title="Segarkan Data"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Tabel Pengajuan */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/50 text-slate-400 font-semibold">
                <th className="p-4 sm:p-5">SISWA & USIA PER 1 JULI</th>
                <th className="p-4 sm:p-5">PERUBAHAN KELOMPOK</th>
                <th className="p-4 sm:p-5">TAHUN AJARAN</th>
                <th className="p-4 sm:p-5">ORANG TUA & JALUR</th>
                <th className="p-4 sm:p-5">STATUS VERIFIKASI</th>
                <th className="p-4 sm:p-5 text-right">AKSI KEPALA SEKOLAH</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {loading ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-400">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-[#095c51]" />
                    <span>Memuat data pengajuan daftar ulang...</span>
                  </td>
                </tr>
              ) : paginasi.data.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-400">
                    Tidak ada pengajuan daftar ulang yang sesuai dengan filter.
                  </td>
                </tr>
              ) : (
                paginasi.data.map((item) => {
                  const usia = item.usiaSaatMulai;
                  const memenuhiSyarat = item.memenuhiSyaratUsia;

                  return (
                    <tr key={item.idPengajuan} className="hover:bg-slate-50/50 transition">
                      {/* Kolom Siswa & Usia */}
                      <td className="p-4 sm:p-5">
                        <div className="font-bold text-slate-900 text-[13px]">{item.anak.nama}</div>
                        <div className="text-[10.5px] text-slate-400 mt-0.5">NIK: {item.anak.nik}</div>
                        <div className="mt-1.5 flex items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              memenuhiSyarat
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-amber-50 text-amber-700 border border-amber-200'
                            }`}
                          >
                            {memenuhiSyarat ? (
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <AlertCircle className="w-3 h-3 text-amber-600" />
                            )}
                            <span>Usia: {usia?.label || '-'}</span>
                          </span>
                        </div>
                      </td>

                      {/* Kolom Kelompok */}
                      <td className="p-4 sm:p-5">
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="px-2.5 py-1 bg-slate-100 text-slate-700 rounded-lg font-semibold text-[11px]">
                            {item.kelompokAsal?.nama || 'Kelompok Lama'}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 rounded-lg font-bold text-[11px]">
                            {item.kelompokTujuan?.nama}
                          </span>
                        </div>
                        {item.catatanOrangTua && (
                          <div className="mt-1.5 text-[10.5px] text-slate-500 italic bg-slate-50 p-1.5 rounded-lg border border-slate-100">
                            &quot;{item.catatanOrangTua}&quot;
                          </div>
                        )}
                      </td>

                      {/* Kolom Tahun Ajaran */}
                      <td className="p-4 sm:p-5">
                        <span className="px-2.5 py-1 bg-teal-50 text-[#095c51] rounded-lg font-bold text-[11px] border border-teal-200">
                          {item.tahunAjaran?.periode}
                        </span>
                      </td>

                      {/* Kolom Orang Tua */}
                      <td className="p-4 sm:p-5">
                        <div className="font-semibold text-slate-800 text-xs">
                          {item.anak.keluarga?.namaAyah || item.anak.keluarga?.namaIbu || 'Wali Siswa'}
                        </div>
                        <div className="text-[10.5px] text-slate-400">{item.anak.keluarga?.noHp || '-'}</div>
                        <span className="inline-block mt-1 px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-[10px] font-semibold">
                          Jalur {item.jalur}
                        </span>
                      </td>

                      {/* Kolom Status */}
                      <td className="p-4 sm:p-5">
                        {item.status === 'MENUNGGU_VERIFIKASI_KEPALA_SEKOLAH' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 font-bold text-[10.5px]">
                            <Clock className="w-3 h-3 text-amber-600" />
                            <span>Menunggu Verifikasi Kepsek</span>
                          </span>
                        )}
                        {item.status === 'DISETUJUI_KEPALA_SEKOLAH' && (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-100 text-blue-800 font-bold text-[10.5px]">
                              <CheckCircle2 className="w-3 h-3 text-blue-600" />
                              <span>Disetujui Kepsek</span>
                            </span>
                            <div className="text-[10px] text-slate-400">Menunggu tagihan Bendahara</div>
                          </div>
                        )}
                        {item.status === 'MENUNGGU_PEMBAYARAN' && (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-800 font-bold text-[10.5px]">
                              <Clock className="w-3 h-3 text-indigo-600" />
                              <span>Tagihan Terbit</span>
                            </span>
                            <div className="text-[10px] text-slate-500">
                              Rp {Number(item.tagihan?.nominal || 0).toLocaleString('id-ID')}
                            </div>
                          </div>
                        )}
                        {item.status === 'LUNAS' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10.5px]">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            <span>Lunas & Siswa Aktif</span>
                          </span>
                        )}
                        {item.status === 'DITOLAK' && (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 font-bold text-[10.5px]">
                              <XCircle className="w-3 h-3 text-rose-600" />
                              <span>Ditolak Kepsek</span>
                            </span>
                            {item.catatanPenolakan && (
                              <div className="text-[10px] text-rose-600 italic">
                                Alasan: {item.catatanPenolakan}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Kolom Aksi */}
                      <td className="p-4 sm:p-5 text-right">
                        {item.status === 'MENUNGGU_VERIFIKASI_KEPALA_SEKOLAH' ? (
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => tanganiPersetujuan(item.idPengajuan, 'SETUJU')}
                              disabled={prosesAksi}
                              className="px-3 py-1.5 bg-[#095c51] hover:bg-[#074b42] text-white rounded-xl font-bold text-xs transition shadow-xs flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Setujui</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setModalTolak({
                                  idPengajuan: item.idPengajuan,
                                  namaSiswa: item.anak.nama,
                                  kelompokTujuan: item.kelompokTujuan?.nama,
                                })
                              }
                              disabled={prosesAksi}
                              className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl font-bold text-xs transition border border-rose-200 cursor-pointer disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Tolak</span>
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">
                            {item.diverifikasiOleh ? `Oleh: ${item.diverifikasiOleh}` : 'Selesai'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer Paginasi */}
        <div className="p-4 border-t border-slate-100 bg-slate-50/30">
          <Paginasi
            halaman={paginasi.halaman}
            totalHalaman={paginasi.totalHalaman}
            total={paginasi.total}
            perHalaman={paginasi.perHalaman}
            mulai={paginasi.mulai}
            onHalaman={paginasi.setHalaman}
            onPerHalaman={paginasi.gantiPerHalaman}
            satuan="pengajuan"
          />
        </div>
      </div>

      {/* Modal Alasan Penolakan */}
      {modalTolak && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden p-6 space-y-4">
            <div className="flex items-center space-x-3 text-rose-600">
              <div className="p-2.5 bg-rose-100 rounded-2xl">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-bold text-base text-slate-900">Tolak Pengajuan Lanjut Kelas</h3>
                <p className="text-xs text-slate-500">
                  {modalTolak.namaSiswa} — {modalTolak.kelompokTujuan}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                Alasan Penolakan <span className="text-rose-500">*</span>
              </label>
              <textarea
                value={alasanTolak}
                onChange={(e) => setAlasanTolak(e.target.value)}
                rows={3}
                placeholder="Tuliskan alasan penolakan yang jelas untuk orang tua..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-rose-500 focus:border-transparent placeholder:text-slate-400"
              />
            </div>

            <div className="flex items-center justify-end space-x-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setModalTolak(null);
                  setAlasanTolak('');
                }}
                disabled={prosesAksi}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-bold transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() =>
                  tanganiPersetujuan(modalTolak.idPengajuan, 'TOLAK', alasanTolak)
                }
                disabled={prosesAksi || !alasanTolak.trim()}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-md transition cursor-pointer disabled:opacity-50"
              >
                {prosesAksi ? 'Memproses...' : 'Konfirmasi Tolak'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


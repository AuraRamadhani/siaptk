'use client';

import React, { useEffect, useState } from 'react';
import {
  Settings,
  Receipt,
  CheckCircle2,
  Clock,
  ArrowRight,
  RefreshCw,
  Search,
  CircleDollarSign,
  Banknote,
  AlertCircle,
  FileDown,
  UserCheck,
  Plus,
  UserPlus,
} from 'lucide-react';
import Paginasi, { usePaginasi } from '@/components/Paginasi';

interface PanelDaftarUlangBendaharaProps {
  onBukaKuitansi?: (kuitansiData: any) => void;
}

export default function PanelDaftarUlangBendahara({ onBukaKuitansi }: PanelDaftarUlangBendaharaProps) {
  const [pengajuanList, setPengajuanList] = useState<any[]>([]);
  const [tarifDefault, setTarifDefault] = useState<number>(650000);
  const [inputTarifBaru, setInputTarifBaru] = useState<string>('650000');
  const [simpanTarifLoading, setSimpanTarifLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<string>('SEMUA');
  const [cari, setCari] = useState('');
  const [pesan, setPesan] = useState<{ teks: string; tipe: 'sukses' | 'error' } | null>(null);

  // Modal Terbitkan Tagihan
  const [modalTerbit, setModalTerbit] = useState<{
    idPengajuan: string;
    namaSiswa: string;
    kelompokTujuan: string;
    periode: string;
    nominal: number;
  } | null>(null);
  const [nominalKustom, setNominalKustom] = useState<string>('');
  const [terbitLoading, setTerbitLoading] = useState(false);

  // Modal Pelunasan Tunai Langsung
  const [modalTunai, setModalTunai] = useState<{
    idPengajuan: string;
    idTagihan: string;
    idAnak: string;
    namaSiswa: string;
    nominal: number;
  } | null>(null);
  const [keteranganTunai, setKeteranganTunai] = useState('Pembayaran tunai daftar ulang di loket bendahara sekolah');
  const [prosesTunai, setProsesTunai] = useState(false);

  // Modal Input Daftar Ulang Onsite Langsung di Loket (Bayar Tunai)
  const [showModalOnsite, setShowModalOnsite] = useState(false);
  const [siswaList, setSiswaList] = useState<any[]>([]);
  const [kelompokList, setKelompokList] = useState<any[]>([]);
  const [tahunAjaranList, setTahunAjaranList] = useState<any[]>([]);
  const [onsiteAnakId, setOnsiteAnakId] = useState('');
  const [onsiteKelompokTujuanId, setOnsiteKelompokTujuanId] = useState('');
  const [onsiteTahunAjaranId, setOnsiteTahunAjaranId] = useState('');
  const [onsiteNominal, setOnsiteNominal] = useState('650000');
  const [onsiteKeterangan, setOnsiteKeterangan] = useState('Pembayaran tunai daftar ulang langsung di loket bendahara sekolah');
  const [onsiteSubmitting, setOnsiteSubmitting] = useState(false);

  const muatData = async () => {
    setLoading(true);
    try {
      const [duRes, tarifRes, siswaRes] = await Promise.all([
        fetch('/api/daftar-ulang').then((r) => r.json()),
        fetch('/api/pengaturan/tarif-daftar-ulang').then((r) => r.json()),
        fetch('/api/bendahara/transaksi-tunai').then((r) => r.json()).catch(() => ({ success: false, data: [] })),
      ]);

      if (duRes.success && duRes.data) {
        setPengajuanList(duRes.data.pengajuan || []);
        if (duRes.data.metadata) {
          const kList = duRes.data.metadata.kelompok || [];
          const tList = duRes.data.metadata.tahunAjaran || [];
          setKelompokList(kList);
          setTahunAjaranList(tList);
          if (tList.length > 0) {
            const aktif = tList.find((t: any) => t.statusAktif) || tList[0];
            setOnsiteTahunAjaranId(aktif.idTahunAjaran);
          }
        }
      }
      if (tarifRes.success && tarifRes.data) {
        const t = Number(tarifRes.data.tarif || 650000);
        setTarifDefault(t);
        setInputTarifBaru(String(t));
      }
      if (siswaRes.success && siswaRes.data) {
        setSiswaList(siswaRes.data || []);
      }
    } catch (err) {
      console.error('Gagal memuat data:', err);
      setPesan({ teks: 'Gagal memuat data dari server.', tipe: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    muatData();
  }, []);

  // Simpan Input Daftar Ulang Onsite Langsung dari Bendahara
  const handleSimpanOnsite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onsiteAnakId || !onsiteKelompokTujuanId || !onsiteTahunAjaranId) {
      setPesan({ teks: 'Harap pilih siswa, kelompok tujuan, dan tahun ajaran.', tipe: 'error' });
      return;
    }

    const nom = Number(onsiteNominal.replace(/\D/g, '')) || 650000;
    setOnsiteSubmitting(true);
    try {
      const res = await fetch('/api/daftar-ulang', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          aksi: 'input_onsite_bendahara',
          idAnak: onsiteAnakId,
          idKelompokTujuan: onsiteKelompokTujuanId,
          idTahunAjaran: onsiteTahunAjaranId,
          nominal: nom,
          keterangan: onsiteKeterangan,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        setPesan({ teks: json.error || 'Gagal menyimpan pendaftaran ulang onsite.', tipe: 'error' });
        return;
      }

      const anakObj = siswaList.find((s) => s.idAnak === onsiteAnakId);
      const kelObj = kelompokList.find((k) => k.idKelompok === onsiteKelompokTujuanId);
      const taObj = tahunAjaranList.find((t) => t.idTahunAjaran === onsiteTahunAjaranId);

      setPesan({ teks: json.message || 'Pendaftaran ulang onsite berhasil dicatat LUNAS!', tipe: 'sukses' });
      setShowModalOnsite(false);

      if (onBukaKuitansi && json.data) {
        onBukaKuitansi({
          noKuitansi: `KWT/DU/${new Date().getFullYear()}/${(json.data.tagihan?.idTagihan || '').slice(-6).toUpperCase()}`,
          tanggal: new Date().toLocaleDateString('id-ID', { dateStyle: 'long' }),
          namaSiswa: anakObj?.nama || 'Siswa',
          kelompok: kelObj?.nama || 'Kelompok Baru',
          namaWali: anakObj?.namaOrangTua || 'Orang Tua',
          jenisPembayaran: 'Daftar Ulang Onsite (Lunas)',
          periode: taObj?.periode || 'Tahun Ajaran Baru',
          nominal: nom,
          metodePembayaran: 'TUNAI (Loket Sekolah)',
          status: 'LUNAS',
          keterangan: onsiteKeterangan,
        });
      }

      muatData();
    } catch (err: any) {
      setPesan({ teks: err.message || 'Kesalahan koneksi.', tipe: 'error' });
    } finally {
      setOnsiteSubmitting(false);
    }
  };

  // Simpan Tarif Standar Baru
  const handleSimpanTarif = async () => {
    const val = Number(inputTarifBaru.replace(/\D/g, ''));
    if (!val || val <= 0) {
      setPesan({ teks: 'Nominal tarif daftar ulang harus lebih besar dari 0.', tipe: 'error' });
      return;
    }

    setSimpanTarifLoading(true);
    try {
      const res = await fetch('/api/pengaturan/tarif-daftar-ulang', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nominal: val }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setPesan({ teks: json.error || 'Gagal menyimpan tarif.', tipe: 'error' });
        return;
      }
      setTarifDefault(val);
      setPesan({ teks: json.message || 'Tarif daftar ulang berhasil diperbarui!', tipe: 'sukses' });
    } catch (err: any) {
      setPesan({ teks: err.message || 'Kesalahan koneksi.', tipe: 'error' });
    } finally {
      setSimpanTarifLoading(false);
    }
  };

  // Terbitkan Tagihan oleh Bendahara
  const handleTerbitkanTagihan = async () => {
    if (!modalTerbit) return;
    const nominal = Number(nominalKustom.replace(/\D/g, '')) || tarifDefault;

    setTerbitLoading(true);
    try {
      const res = await fetch('/api/daftar-ulang', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          aksi: 'terbitkan_tagihan_bendahara',
          idPengajuan: modalTerbit.idPengajuan,
          nominal,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        setPesan({ teks: json.error || 'Gagal menerbitkan tagihan.', tipe: 'error' });
        return;
      }

      setPesan({ teks: json.message || 'Tagihan daftar ulang berhasil diterbitkan!', tipe: 'sukses' });
      setModalTerbit(null);
      muatData();
    } catch (err: any) {
      setPesan({ teks: err.message || 'Kesalahan koneksi.', tipe: 'error' });
    } finally {
      setTerbitLoading(false);
    }
  };

  // Pelunasan Tunai Langsung di Loket
  const handleBayarTunai = async () => {
    if (!modalTunai) return;

    setProsesTunai(true);
    try {
      const res = await fetch('/api/bendahara/transaksi-tunai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idAnak: modalTunai.idAnak,
          kategori: 'DAFTAR_ULANG',
          nominal: modalTunai.nominal,
          idTagihan: modalTunai.idTagihan,
          keterangan: keteranganTunai,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        setPesan({ teks: json.error || 'Gagal mencatat pembayaran tunai.', tipe: 'error' });
        return;
      }

      setPesan({ teks: json.message || 'Pembayaran tunai daftar ulang berhasil dicatat lunas!', tipe: 'sukses' });
      setModalTunai(null);
      muatData();
    } catch (err: any) {
      setPesan({ teks: err.message || 'Kesalahan koneksi.', tipe: 'error' });
    } finally {
      setProsesTunai(false);
    }
  };

  // Filter list
  const filtered = pengajuanList.filter((item) => {
    const cocokStatus =
      filterStatus === 'SEMUA' ||
      (filterStatus === 'SIAP_TERBIT' && item.status === 'DISETUJUI_KEPALA_SEKOLAH') ||
      (filterStatus === 'MENUNGGU_BAYAR' && item.status === 'MENUNGGU_PEMBAYARAN') ||
      (filterStatus === 'LUNAS' && item.status === 'LUNAS') ||
      (filterStatus === 'MENUNGGU_KEPSEK' && item.status === 'MENUNGGU_VERIFIKASI_KEPALA_SEKOLAH');

    const keyword = cari.toLowerCase();
    const cocokCari =
      !keyword ||
      item.anak.nama.toLowerCase().includes(keyword) ||
      item.anak.nik.includes(keyword) ||
      (item.kelompokTujuan?.nama || '').toLowerCase().includes(keyword);

    return cocokStatus && cocokCari;
  });

  const paginasi = usePaginasi(filtered, 10);

  const jumlahSiapTerbit = pengajuanList.filter((p) => p.status === 'DISETUJUI_KEPALA_SEKOLAH').length;
  const jumlahMenungguBayar = pengajuanList.filter((p) => p.status === 'MENUNGGU_PEMBAYARAN').length;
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

      {/* Bagian Pengaturan Tarif Dinamis */}
      <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-1">
          <div className="flex items-center space-x-2 text-xs font-bold text-[#095c51] uppercase tracking-wider">
            <Settings className="w-4 h-4" />
            <span>PENGATURAN TARIF DINAMIS DAFTAR ULANG</span>
          </div>
          <h2 className="text-lg font-bold text-slate-900">Tarif Standar Daftar Ulang Siswa Lama</h2>
          <p className="text-xs text-slate-500 max-w-xl">
            Tarif ini menjadi nominal acuan otomatis saat Bendahara menerbitkan tagihan pendaftaran ulang.
            Bendahara dapat mengubah tarif standar ini sewaktu-waktu atau menyesuaikan per anak saat penerbitan tagihan.
          </p>
        </div>

        <div className="flex items-center space-x-3 w-full md:w-auto shrink-0">
          <div className="relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">Rp</span>
            <input
              type="text"
              value={Number(inputTarifBaru.replace(/\D/g, '') || 0).toLocaleString('id-ID')}
              onChange={(e) => setInputTarifBaru(e.target.value.replace(/\D/g, ''))}
              placeholder="650000"
              className="pl-10 pr-4 py-2.5 rounded-2xl border border-slate-300 text-xs font-extrabold text-slate-800 w-40 focus:ring-2 focus:ring-[#095c51] focus:border-transparent text-right"
            />
          </div>
          <button
            onClick={handleSimpanTarif}
            disabled={simpanTarifLoading}
            className="px-5 py-2.5 bg-[#095c51] hover:bg-[#074b42] text-white rounded-2xl text-xs font-bold transition shadow-xs cursor-pointer disabled:opacity-50 shrink-0"
          >
            {simpanTarifLoading ? 'Menyimpan...' : 'Simpan Tarif'}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-3xl border border-blue-200 bg-blue-50/20 shadow-xs">
          <div className="text-[11px] font-bold text-blue-700 flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5" />
            <span>SIAP DITERBITKAN TAGIHAN</span>
          </div>
          <div className="text-2xl font-extrabold text-blue-900 mt-1">{jumlahSiapTerbit}</div>
          <div className="text-[10px] text-blue-600 mt-1">Sudah di-ACC Kepala Sekolah</div>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-amber-200 bg-amber-50/20 shadow-xs">
          <div className="text-[11px] font-bold text-amber-700 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            <span>MENUNGGU PEMBAYARAN</span>
          </div>
          <div className="text-2xl font-extrabold text-amber-900 mt-1">{jumlahMenungguBayar}</div>
          <div className="text-[10px] text-amber-600 mt-1">Tagihan terbit, menunggu pelunasan</div>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-emerald-200 bg-emerald-50/20 shadow-xs">
          <div className="text-[11px] font-bold text-emerald-700 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>LUNAS & AKTIF</span>
          </div>
          <div className="text-2xl font-extrabold text-emerald-900 mt-1">{jumlahLunas}</div>
          <div className="text-[10px] text-emerald-600 mt-1">Siswa telah resmi masuk kelompok baru</div>
        </div>
      </div>

      {/* Filter & Toolbar */}
      <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          {[
            { id: 'SEMUA', label: 'Semua Status' },
            { id: 'SIAP_TERBIT', label: `Siap Terbitkan Tagihan (${jumlahSiapTerbit})` },
            { id: 'MENUNGGU_BAYAR', label: `Menunggu Pembayaran (${jumlahMenungguBayar})` },
            { id: 'LUNAS', label: 'Lunas' },
            { id: 'MENUNGGU_KEPSEK', label: 'Menunggu Kepsek' },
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
              placeholder="Cari siswa atau kelompok..."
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
          <button
            type="button"
            onClick={() => {
              setOnsiteNominal(String(tarifDefault || 650000));
              setOnsiteAnakId('');
              setOnsiteKelompokTujuanId('');
              setShowModalOnsite(true);
            }}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition shadow-xs flex items-center gap-1.5 cursor-pointer shrink-0"
            title="Input pendaftaran ulang onsite langsung di loket"
          >
            <Plus className="w-4 h-4" />
            <span>Input Daftar Ulang Onsite</span>
          </button>
        </div>
      </div>

      {/* Tabel Pengajuan */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/50 text-slate-400 font-semibold">
                <th className="p-4 sm:p-5">SISWA & ORANG TUA</th>
                <th className="p-4 sm:p-5">LANJUT KELOMPOK</th>
                <th className="p-4 sm:p-5">TAHUN AJARAN</th>
                <th className="p-4 sm:p-5">STATUS VERIFIKASI</th>
                <th className="p-4 sm:p-5">TAGIHAN DAFTAR ULANG</th>
                <th className="p-4 sm:p-5 text-right">AKSI BENDAHARA</th>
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
                  const tagihan = item.tagihan;
                  const nominal = tagihan ? Number(tagihan.nominal) : tarifDefault;

                  return (
                    <tr key={item.idPengajuan} className="hover:bg-slate-50/50 transition">
                      {/* Kolom Siswa & Ortu */}
                      <td className="p-4 sm:p-5">
                        <div className="font-bold text-slate-900 text-[13px]">{item.anak.nama}</div>
                        <div className="text-[10.5px] text-slate-400 mt-0.5">NIK: {item.anak.nik}</div>
                        <div className="text-[11px] text-slate-600 mt-1">
                          Ortu: {item.anak.keluarga?.namaAyah || item.anak.keluarga?.namaIbu || 'Wali'} ({item.anak.keluarga?.noHp || '-'})
                        </div>
                      </td>

                      {/* Kolom Perubahan Kelompok */}
                      <td className="p-4 sm:p-5">
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="px-2.5 py-1 bg-slate-100 text-slate-700 rounded-lg font-semibold text-[11px]">
                            {item.kelompokAsal?.nama || 'Lama'}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 rounded-lg font-bold text-[11px]">
                            {item.kelompokTujuan?.nama}
                          </span>
                        </div>
                        <span className="inline-block mt-1 text-[10px] text-slate-400">
                          Jalur: {item.jalur}
                        </span>
                      </td>

                      {/* Kolom Tahun Ajaran */}
                      <td className="p-4 sm:p-5">
                        <span className="px-2.5 py-1 bg-teal-50 text-[#095c51] rounded-lg font-bold text-[11px] border border-teal-200">
                          {item.tahunAjaran?.periode}
                        </span>
                      </td>

                      {/* Kolom Status Verifikasi */}
                      <td className="p-4 sm:p-5">
                        {item.status === 'MENUNGGU_VERIFIKASI_KEPALA_SEKOLAH' && (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 font-bold text-[10.5px]">
                              <Clock className="w-3 h-3 text-slate-500" />
                              <span>Menunggu Kepsek</span>
                            </span>
                            <div className="text-[10px] text-slate-400">Belum dapat ditagihkan</div>
                          </div>
                        )}
                        {item.status === 'DISETUJUI_KEPALA_SEKOLAH' && (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-100 text-blue-800 font-bold text-[10.5px]">
                              <CheckCircle2 className="w-3 h-3 text-blue-600" />
                              <span>Disetujui Kepsek</span>
                            </span>
                            <div className="text-[10px] text-blue-600 font-semibold">Siap terbitkan tagihan</div>
                          </div>
                        )}
                        {item.status === 'MENUNGGU_PEMBAYARAN' && (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 font-bold text-[10.5px]">
                              <Clock className="w-3 h-3 text-amber-600" />
                              <span>Tagihan Terbit</span>
                            </span>
                            <div className="text-[10px] text-amber-700">Menunggu pembayaran orang tua</div>
                          </div>
                        )}
                        {item.status === 'LUNAS' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10.5px]">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            <span>Lunas & Aktif</span>
                          </span>
                        )}
                        {item.status === 'DITOLAK' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 font-bold text-[10.5px]">
                            <span>Ditolak Kepsek</span>
                          </span>
                        )}
                      </td>

                      {/* Kolom Tagihan */}
                      <td className="p-4 sm:p-5">
                        {tagihan ? (
                          <div>
                            <div className="font-extrabold text-slate-900 text-xs">
                              Rp {Number(tagihan.nominal).toLocaleString('id-ID')}
                            </div>
                            <span
                              className={`inline-block mt-0.5 px-2 py-0.5 rounded text-[10px] font-bold ${
                                tagihan.status === 'LUNAS'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {tagihan.status}
                            </span>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">Belum terbit</span>
                        )}
                      </td>

                      {/* Kolom Aksi Bendahara */}
                      <td className="p-4 sm:p-5 text-right">
                        {item.status === 'DISETUJUI_KEPALA_SEKOLAH' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setModalTerbit({
                                idPengajuan: item.idPengajuan,
                                namaSiswa: item.anak.nama,
                                kelompokTujuan: item.kelompokTujuan?.nama,
                                periode: item.tahunAjaran?.periode,
                                nominal: tarifDefault,
                              });
                              setNominalKustom(String(tarifDefault));
                            }}
                            className="px-3.5 py-2 bg-[#095c51] hover:bg-[#074b42] text-white rounded-xl font-bold text-xs transition shadow-xs flex items-center gap-1.5 cursor-pointer ml-auto"
                          >
                            <Receipt className="w-3.5 h-3.5" />
                            <span>Terbitkan Tagihan</span>
                          </button>
                        ) : item.status === 'MENUNGGU_PEMBAYARAN' && tagihan ? (
                          <button
                            type="button"
                            onClick={() =>
                              setModalTunai({
                                idPengajuan: item.idPengajuan,
                                idTagihan: tagihan.idTagihan,
                                idAnak: item.anak.idAnak,
                                namaSiswa: item.anak.nama,
                                nominal: Number(tagihan.nominal),
                              })
                            }
                            className="px-3 py-1.5 bg-[#fbbf24] hover:bg-[#f59e0b] text-slate-900 rounded-xl font-bold text-xs transition shadow-xs flex items-center gap-1 cursor-pointer ml-auto"
                            title="Catat bayar tunai di loket"
                          >
                            <Banknote className="w-3.5 h-3.5" />
                            <span>Catat Bayar Tunai</span>
                          </button>
                        ) : item.status === 'LUNAS' && tagihan && onBukaKuitansi ? (
                          <button
                            type="button"
                            onClick={() =>
                              onBukaKuitansi({
                                noKuitansi: `KWT/DU/${new Date().getFullYear()}/${tagihan.idTagihan.slice(-6).toUpperCase()}`,
                                tanggal: new Date().toLocaleDateString('id-ID', { dateStyle: 'long' }),
                                namaSiswa: item.anak.nama,
                                kelompok: item.kelompokTujuan?.nama,
                                namaWali: item.anak.keluarga?.namaAyah || item.anak.keluarga?.namaIbu,
                                jenisPembayaran: 'Daftar Ulang Siswa',
                                periode: item.tahunAjaran?.periode,
                                nominal: Number(tagihan.nominal),
                                metodePembayaran: 'LUNAS',
                                status: 'LUNAS',
                                keterangan: `Pelunasan pendaftaran ulang ke ${item.kelompokTujuan?.nama}.`,
                              })
                            }
                            className="px-3 py-1.5 bg-teal-50 hover:bg-teal-100 text-[#095c51] rounded-xl font-bold text-[11px] transition border border-teal-200 flex items-center gap-1 cursor-pointer ml-auto"
                          >
                            <FileDown className="w-3 h-3" />
                            <span>Kuitansi</span>
                          </button>
                        ) : item.status === 'MENUNGGU_VERIFIKASI_KEPALA_SEKOLAH' && item.jalur === 'Onsite' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setOnsiteNominal(String(tarifDefault || 650000));
                              setOnsiteAnakId(item.anak.idAnak);
                              setOnsiteKelompokTujuanId(item.idKelompokTujuan);
                              setOnsiteTahunAjaranId(item.idTahunAjaran);
                              setShowModalOnsite(true);
                            }}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs transition shadow-xs flex items-center gap-1 cursor-pointer ml-auto"
                            title="Siswa mendaftar onsite: bendahara dapat langsung catat pelunasan tunai"
                          >
                            <Banknote className="w-3.5 h-3.5" />
                            <span>Bayar Onsite</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">
                            {item.status === 'MENUNGGU_VERIFIKASI_KEPALA_SEKOLAH'
                              ? 'Menunggu Kepsek'
                              : 'Selesai'}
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

      {/* Modal Terbitkan Tagihan Dinamis */}
      {modalTerbit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden p-6 space-y-4">
            <div className="flex items-center space-x-3 text-[#095c51]">
              <div className="p-2.5 bg-teal-50 rounded-2xl border border-teal-100">
                <Receipt className="w-6 h-6 text-[#095c51]" />
              </div>
              <div>
                <h3 className="font-bold text-base text-slate-900">Terbitkan Tagihan Daftar Ulang</h3>
                <p className="text-xs text-slate-500">
                  {modalTerbit.namaSiswa} ({modalTerbit.kelompokTujuan} - {modalTerbit.periode})
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                Nominal Tagihan (Rp) <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">Rp</span>
                <input
                  type="text"
                  value={Number(nominalKustom.replace(/\D/g, '') || 0).toLocaleString('id-ID')}
                  onChange={(e) => setNominalKustom(e.target.value.replace(/\D/g, ''))}
                  placeholder={String(tarifDefault)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-xs font-extrabold text-slate-900 focus:ring-2 focus:ring-[#095c51] focus:border-transparent text-right"
                />
              </div>
              <p className="text-[11px] text-slate-400">
                Otomatis terisi dari tarif standar (Rp {tarifDefault.toLocaleString('id-ID')}). Bendahara dapat mengubah nominal jika terdapat diskon khusus.
              </p>
            </div>

            <div className="flex items-center justify-end space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setModalTerbit(null)}
                disabled={terbitLoading}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-bold transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleTerbitkanTagihan}
                disabled={terbitLoading || !nominalKustom}
                className="px-5 py-2 bg-[#095c51] hover:bg-[#074b42] text-white rounded-xl text-xs font-bold shadow-md transition cursor-pointer disabled:opacity-50"
              >
                {terbitLoading ? 'Menerbitkan...' : 'Terbitkan Sekarang'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Pelunasan Tunai di Loket */}
      {modalTunai && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden p-6 space-y-4">
            <div className="flex items-center space-x-3 text-amber-600">
              <div className="p-2.5 bg-amber-50 rounded-2xl border border-amber-200">
                <Banknote className="w-6 h-6 text-amber-600" />
              </div>
              <div>
                <h3 className="font-bold text-base text-slate-900">Catat Pembayaran Tunai di Loket</h3>
                <p className="text-xs text-slate-500">
                  {modalTunai.namaSiswa} — Rp {modalTunai.nominal.toLocaleString('id-ID')}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">Keterangan Transaksi</label>
              <textarea
                value={keteranganTunai}
                onChange={(e) => setKeteranganTunai(e.target.value)}
                rows={2}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-[#095c51] focus:border-transparent"
              />
            </div>

            <div className="flex items-center justify-end space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setModalTunai(null)}
                disabled={prosesTunai}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-bold transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleBayarTunai}
                disabled={prosesTunai}
                className="px-5 py-2 bg-[#095c51] hover:bg-[#074b42] text-white rounded-xl text-xs font-bold shadow-md transition cursor-pointer disabled:opacity-50"
              >
                {prosesTunai ? 'Memproses...' : 'Konfirmasi Lunas Tunai'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Input Daftar Ulang Onsite Langsung di Loket */}
      {showModalOnsite && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center space-x-3 text-emerald-700">
              <div className="p-2.5 bg-emerald-50 rounded-2xl border border-emerald-200">
                <UserPlus className="w-6 h-6 text-emerald-700" />
              </div>
              <div>
                <h3 className="font-bold text-base text-slate-900">Input Daftar Ulang Onsite (Loket)</h3>
                <p className="text-xs text-slate-500">
                  Catat daftar ulang dan pembayaran tunai langsung di sekolah (Rp 650.000).
                </p>
              </div>
            </div>

            <form onSubmit={handleSimpanOnsite} className="space-y-3.5">
              {/* Pilih Siswa */}
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">Pilih Siswa *</label>
                <select
                  value={onsiteAnakId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setOnsiteAnakId(id);
                    const anak = siswaList.find((s) => s.idAnak === id);
                    if (anak) {
                      const kelLama = (anak.kelompok || '').toLowerCase();
                      if (kelLama.includes('kb') || kelLama.includes('bermain')) {
                        const targetA = kelompokList.find((k) => k.nama.toLowerCase().includes('a'));
                        if (targetA) setOnsiteKelompokTujuanId(targetA.idKelompok);
                      } else if (kelLama.includes('a')) {
                        const targetB = kelompokList.find((k) => k.nama.toLowerCase().includes('b'));
                        if (targetB) setOnsiteKelompokTujuanId(targetB.idKelompok);
                      }
                    }
                  }}
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-[#095c51] focus:border-transparent bg-white"
                >
                  <option value="">— Pilih siswa yang akan daftar ulang —</option>
                  {siswaList
                    .filter((s) => {
                      const k = (s.kelompok || '').toLowerCase();
                      const isSudahTkB = !k.includes('bermain') && !k.includes('kb') && (k.includes('tk b') || /\bkelompok\s*b\b/i.test(k));
                      return !isSudahTkB;
                    })
                    .map((s) => (
                      <option key={s.idAnak} value={s.idAnak}>
                        {s.nama} ({s.kelompok}) — Wali: {s.namaOrangTua || '-'}
                      </option>
                    ))}
                </select>
                <p className="text-[10px] text-slate-400">
                  * Hanya menampilkan siswa non-TK B (siswa TK B dipersiapkan untuk kelulusan ke SD).
                </p>
              </div>

              {/* Kelompok Asal Info jika siswa dipilih */}
              {onsiteAnakId && (
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs flex items-center justify-between">
                  <span className="text-slate-500">Kelompok Saat Ini:</span>
                  <span className="font-bold text-slate-800">
                    {siswaList.find((s) => s.idAnak === onsiteAnakId)?.kelompok || '-'}
                  </span>
                </div>
              )}

              {/* Kelompok Tujuan & Tahun Ajaran */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">Kelompok Tujuan *</label>
                  <select
                    value={onsiteKelompokTujuanId}
                    onChange={(e) => setOnsiteKelompokTujuanId(e.target.value)}
                    required
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:ring-2 focus:ring-[#095c51]"
                  >
                    <option value="">— Pilih Kelompok —</option>
                    {kelompokList.map((k) => (
                      <option key={k.idKelompok} value={k.idKelompok}>
                        {k.nama} (Usia min. {k.usiaMin} th)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">Tahun Ajaran Baru *</label>
                  <select
                    value={onsiteTahunAjaranId}
                    onChange={(e) => setOnsiteTahunAjaranId(e.target.value)}
                    required
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:ring-2 focus:ring-[#095c51]"
                  >
                    <option value="">— Pilih Tahun Ajaran —</option>
                    {tahunAjaranList.map((t) => (
                      <option key={t.idTahunAjaran} value={t.idTahunAjaran}>
                        {t.periode} {t.statusAktif ? '(Aktif)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Nominal Biaya */}
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">Nominal Pembayaran Tunai (Rp) *</label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">Rp</span>
                  <input
                    type="text"
                    value={Number(onsiteNominal.replace(/\D/g, '') || 0).toLocaleString('id-ID')}
                    onChange={(e) => setOnsiteNominal(e.target.value.replace(/\D/g, ''))}
                    required
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-xs font-extrabold text-slate-900 focus:ring-2 focus:ring-[#095c51] text-right"
                  />
                </div>
                <p className="text-[10px] text-slate-400">
                  Standar biaya daftar ulang onsite: Rp 650.000.
                </p>
              </div>

              {/* Keterangan */}
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">Keterangan Transaksi</label>
                <input
                  type="text"
                  value={onsiteKeterangan}
                  onChange={(e) => setOnsiteKeterangan(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-[#095c51]"
                />
              </div>

              {/* Aksi Tombol */}
              <div className="flex items-center justify-end space-x-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowModalOnsite(false)}
                  disabled={onsiteSubmitting}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-bold transition cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={onsiteSubmitting || !onsiteAnakId || !onsiteKelompokTujuanId || !onsiteTahunAjaranId}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md transition cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  {onsiteSubmitting ? 'Menyimpan...' : 'Simpan & Cetak Kuitansi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}


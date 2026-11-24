/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Prisma, PrismaClient } from '@/app/generated/prisma/client';

type DbClient = PrismaClient | Prisma.TransactionClient;

/**
 * Menghitung usia anak per tanggal acuan (biasanya 1 Juli tahun ajaran baru).
 */
export function hitungUsiaPerAcuan(tglLahir: Date, tanggalAcuan: Date) {
  let tahun = tanggalAcuan.getFullYear() - tglLahir.getFullYear();
  let bulan = tanggalAcuan.getMonth() - tglLahir.getMonth();
  const hari = tanggalAcuan.getDate() - tglLahir.getDate();

  if (hari < 0) {
    bulan--;
  }
  if (bulan < 0) {
    tahun--;
    bulan += 12;
  }

  const diffTime = tanggalAcuan.getTime() - tglLahir.getTime();
  const desimal = diffTime / (1000 * 60 * 60 * 24 * 365.25);

  return {
    tahun,
    bulan,
    desimal: Math.max(0, desimal),
    label: `${tahun} tahun ${bulan} bulan`,
  };
}

/**
 * Mendapatkan tanggal acuan usia untuk suatu tahun ajaran (1 Juli tahun awal periode).
 */
export function dapatkanTanggalAcuan(periode: string, customAcuan?: Date | null): Date {
  if (customAcuan) {
    return new Date(customAcuan);
  }
  // Ambil tahun awal dari format "2027/2028" atau "2027"
  const match = periode.match(/\d{4}/);
  const tahunAwal = match ? parseInt(match[0], 10) : new Date().getFullYear();
  return new Date(tahunAwal, 6, 1); // 1 Juli
}

/**
 * Menyelesaikan proses daftar ulang:
 * Mengubah status pengajuan menjadi LUNAS, mengaktifkan siswa, dan menambahkan ke riwayat kelompok baru.
 */
export async function selesaikanDaftarUlang(
  tx: any,
  idTagihan: string,
  petugas?: string
) {
  const pengajuan = await tx.pengajuanLanjutKelompok.findUnique({
    where: { idTagihan },
    include: {
      anak: true,
      kelompokTujuan: true,
      tahunAjaran: true,
    },
  });

  if (!pengajuan) return null;

  // 1. Update status pengajuan jadi LUNAS
  await tx.pengajuanLanjutKelompok.update({
    where: { idPengajuan: pengajuan.idPengajuan },
    data: {
      status: 'LUNAS',
    },
  });

  // 2. Pastikan siswa tetap berstatus AKTIF
  await tx.anak.update({
    where: { idAnak: pengajuan.idAnak },
    data: { status: 'AKTIF' },
  });

  // 3. Masukkan ke riwayat kelompok baru jika belum ada
  const sudahAdaRiwayat = await tx.riwayatKelompok.findFirst({
    where: {
      idAnak: pengajuan.idAnak,
      idKelompok: pengajuan.idKelompokTujuan,
      idTahunAjaran: pengajuan.idTahunAjaran,
    },
  });

  if (!sudahAdaRiwayat) {
    await tx.riwayatKelompok.create({
      data: {
        idAnak: pengajuan.idAnak,
        idKelompok: pengajuan.idKelompokTujuan,
        idTahunAjaran: pengajuan.idTahunAjaran,
      },
    });
  }

  // 4. Buat notifikasi ke akun keluarga
  try {
    await tx.notifikasi.create({
      data: {
        idKeluarga: pengajuan.anak.idKeluarga,
        tipe: 'DAFTAR_ULANG_DISETUJUI',
        judul: 'Daftar Ulang Berhasil & Aktif',
        pesan: `Alhamdulillah! Pendaftaran ulang untuk ${pengajuan.anak.nama} ke ${pengajuan.kelompokTujuan.nama} (${pengajuan.tahunAjaran.periode}) telah lunas dan siswa resmi aktif di kelompok baru. Rekam jejak terdahulu dan saldo tabungan tetap tersambung utuh.`,
        dataReferensi: JSON.stringify({
          idPengajuan: pengajuan.idPengajuan,
          idAnak: pengajuan.idAnak,
          kelompok: pengajuan.kelompokTujuan.nama,
          periode: pengajuan.tahunAjaran.periode,
          petugas,
        }),
      },
    });
  } catch (err) {
    console.error('Gagal kirim notifikasi daftar ulang selesai:', err);
  }

  return pengajuan;
}


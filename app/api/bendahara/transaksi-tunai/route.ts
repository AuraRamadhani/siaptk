/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sesiSekarang } from '@/lib/sesi';
import { NAMA_BULAN } from '@/lib/tagihan';
import { selesaikanDaftarUlang } from '@/lib/daftar-ulang';

const PETUGAS = new Set(['BENDAHARA', 'KEPALA_SEKOLAH', 'SUPER_ADMIN']);

// GET /api/bendahara/transaksi-tunai -> Mengambil daftar seluruh siswa beserta tagihan belum lunas & saldo tabungan
export async function GET() {
  try {
    const sesi = await sesiSekarang();
    if (!sesi || !PETUGAS.has(sesi.peran)) {
      return NextResponse.json({ success: false, error: 'Peran tidak berwenang.' }, { status: 403 });
    }

    const anakList = await prisma.anak.findMany({
      orderBy: { nama: 'asc' },
      include: {
        keluarga: {
          select: {
            idKeluarga: true,
            namaAyah: true,
            namaIbu: true,
            noHp: true,
          },
        },
        rekeningTabungan: true,
        tagihan: {
          include: { pembayaran: true },
          orderBy: { bulan: 'asc' },
        },
        riwayatKelompok: {
          include: { kelompok: true, tahunAjaran: true },
          orderBy: { tahunAjaran: { periode: 'desc' } },
        },
      },
    });

    const data = anakList.map((a) => {
      const kelompok = a.riwayatKelompok[0]?.kelompok?.nama || 'Belum Ada Kelompok';
      const saldo = a.rekeningTabungan ? Number(a.rekeningTabungan.saldo) : 0;
      const tagihanList = a.tagihan.map((t) => ({
        idTagihan: t.idTagihan,
        jenis: t.jenis,
        bulan: t.bulan,
        labelBulan: t.bulan ? `Bulan ${NAMA_BULAN[t.bulan] || t.bulan}` : null,
        nominal: Number(t.nominal) - Number(t.diskon || 0),
        status: t.status,
      }));

      return {
        idAnak: a.idAnak,
        nama: a.nama,
        nik: a.nik,
        status: a.status,
        kelompok,
        namaOrangTua: a.keluarga?.namaAyah || a.keluarga?.namaIbu || 'Orang Tua',
        noHp: a.keluarga?.noHp || '',
        idTabungan: a.rekeningTabungan?.idTabungan || null,
        saldoTabungan: saldo,
        tagihan: tagihanList,
      };
    });

    return NextResponse.json(
      { success: true, data },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  } catch (error) {
    console.error('API Transaksi Tunai GET Error:', error);
    return NextResponse.json(
      { success: false, error: (error as Error).message || 'Terjadi kesalahan pada server.' },
      { status: 500 }
    );
  }
}

// POST /api/bendahara/transaksi-tunai -> Input pembayaran/setoran tunai langsung di kantor sekolah
export async function POST(request: Request) {
  try {
    const sesi = await sesiSekarang();
    if (!sesi || !PETUGAS.has(sesi.peran)) {
      return NextResponse.json({ success: false, error: 'Hanya bendahara yang berwenang input setoran tunai.' }, { status: 403 });
    }

    const body = await request.json();
    const { idAnak, kategori, nominal, idTagihan, bulanSpp, keterangan } = body;

    if (!idAnak || !kategori || !nominal || Number(nominal) <= 0) {
      return NextResponse.json(
        { success: false, error: 'Data tidak lengkap (idAnak, kategori, dan nominal wajib diisi).' },
        { status: 400 }
      );
    }

    if (!['TABUNGAN', 'SPP', 'PENDAFTARAN', 'DAFTAR_ULANG'].includes(kategori)) {
      return NextResponse.json({ success: false, error: 'Kategori transaksi tidak valid.' }, { status: 400 });
    }

    const anak = await prisma.anak.findUnique({
      where: { idAnak },
      include: {
        keluarga: true,
        rekeningTabungan: true,
        tagihan: true,
        riwayatKelompok: {
          include: { kelompok: true, tahunAjaran: true },
          orderBy: { tahunAjaran: { periode: 'desc' } },
        },
      },
    });

    if (!anak) {
      return NextResponse.json({ success: false, error: 'Data siswa tidak ditemukan.' }, { status: 404 });
    }

    const namaPetugas = sesi.nama || 'Bendahara';
    const nominalNumber = Math.round(Number(nominal));

    const hasil = await prisma.$transaction(async (tx) => {
      // 1. KATEGORI: SETORAN TABUNGAN
      if (kategori === 'TABUNGAN') {
        const rekening = await tx.rekeningTabungan.upsert({
          where: { idAnak: anak.idAnak },
          update: {
            saldo: { increment: nominalNumber },
          },
          create: {
            idAnak: anak.idAnak,
            saldo: nominalNumber,
          },
        });

        const transaksi = await tx.transaksiTabungan.create({
          data: {
            idTabungan: rekening.idTabungan,
            jenis: 'SETOR',
            metode: 'TUNAI',
            nominal: nominalNumber,
            status: 'DIVERIFIKASI',
            keterangan: keterangan?.trim() || 'Setoran tunai langsung di kantor sekolah',
            dicatatOleh: namaPetugas,
          },
        });

        try {
          await tx.notifikasi.create({
            data: {
              idKeluarga: anak.idKeluarga,
              tipe: 'SETORAN_DIVERIFIKASI',
              judul: 'Setoran Tabungan Tunai Berhasil',
              pesan: `Alhamdulillah! Setoran tabungan tunai untuk ${anak.nama} sebesar Rp ${nominalNumber.toLocaleString('id-ID')} telah berhasil diterima dan diverifikasi oleh Bendahara (${namaPetugas}). Saldo tabungan telah bertambah.`,
              dataReferensi: JSON.stringify({ idTransaksi: transaksi.idTransaksi, idAnak: anak.idAnak, nominal: nominalNumber }),
            },
          });
        } catch (e) {
          console.error('Gagal kirim notif tabungan tunai:', e);
        }

        return {
          tipe: 'TABUNGAN',
          idTransaksi: transaksi.idTransaksi,
          nominal: nominalNumber,
          saldoBaru: Number(rekening.saldo),
          pesan: `Setoran tabungan tunai sebesar Rp ${nominalNumber.toLocaleString('id-ID')} untuk ${anak.nama} berhasil dicatat dan disinkronkan.`,
        };
      }

      // 2. KATEGORI: PEMBAYARAN SPP BULANAN
      if (kategori === 'SPP') {
        let tagihanTarget;

        if (idTagihan) {
          tagihanTarget = await tx.tagihan.findUnique({
            where: { idTagihan },
          });
        } else {
          // Cari tagihan SPP bulan berjalan atau bulan yang dipilih
          const targetBulan = bulanSpp ? Number(bulanSpp) : (new Date().getMonth() + 1);
          tagihanTarget = await tx.tagihan.findFirst({
            where: {
              idAnak: anak.idAnak,
              jenis: 'SPP',
              bulan: targetBulan,
            },
          });

          // Jika belum ada, buat tagihannya langsung
          if (!tagihanTarget) {
            tagihanTarget = await tx.tagihan.create({
              data: {
                idAnak: anak.idAnak,
                jenis: 'SPP',
                bulan: targetBulan,
                nominal: nominalNumber,
                diskon: 0,
                status: 'BELUM_BAYAR',
              },
            });
          }
        }

        if (!tagihanTarget) {
          throw new Error('Tagihan SPP tidak ditemukan.');
        }

        // Update status tagihan SPP menjadi LUNAS
        await tx.tagihan.update({
          where: { idTagihan: tagihanTarget.idTagihan },
          data: { status: 'LUNAS', nominal: nominalNumber },
        });

        // Catat bukti pembayaran tunai terverifikasi
        const pembayaran = await tx.pembayaran.create({
          data: {
            idTagihan: tagihanTarget.idTagihan,
            metode: 'TUNAI',
            diverifikasiOleh: namaPetugas,
            catatanVerifikasi: keterangan?.trim() || 'Pembayaran tunai SPP langsung di loket bendahara sekolah',
          },
        });

        const labelBulan = tagihanTarget.bulan ? `Bulan ${NAMA_BULAN[tagihanTarget.bulan] || tagihanTarget.bulan}` : '';

        try {
          await tx.notifikasi.create({
            data: {
              idKeluarga: anak.idKeluarga,
              tipe: 'PEMBAYARAN_DIVERIFIKASI',
              judul: `Pembayaran SPP ${labelBulan} Lunas`,
              pesan: `Alhamdulillah! Pembayaran tunai SPP ${labelBulan} untuk ${anak.nama} sebesar Rp ${nominalNumber.toLocaleString('id-ID')} telah diterima lunas dan diverifikasi oleh Bendahara (${namaPetugas}). Kuitansi digital sudah tersedia di portal Anda.`,
              dataReferensi: JSON.stringify({ idTagihan: tagihanTarget.idTagihan, idPembayaran: pembayaran.idPembayaran, jenis: 'SPP', status: 'LUNAS' }),
            },
          });
        } catch (e) {
          console.error('Gagal kirim notif SPP tunai:', e);
        }

        return {
          tipe: 'SPP',
          idTagihan: tagihanTarget.idTagihan,
          idPembayaran: pembayaran.idPembayaran,
          nominal: nominalNumber,
          pesan: `Pembayaran tunai SPP ${labelBulan} untuk ${anak.nama} sebesar Rp ${nominalNumber.toLocaleString('id-ID')} berhasil dicatat LUNAS. Kuitansi langsung tersinkron ke portal orang tua.`,
        };
      }

      // 3. KATEGORI: PEMBAYARAN BIAYA PENDAFTARAN
      if (kategori === 'PENDAFTARAN') {
        // Berkas persyaratan harus sudah sah, kecuali kepala sekolah mencatat
        // pengecualian. Tanpa ini siswa bisa AKTIF tanpa berkas diperiksa.
        const berkasDaftar = await tx.berkasAnak.findFirst({
          where: { idAnak: anak.idAnak },
          select: { statusVerifikasi: true },
        });
        const berkasSah = berkasDaftar?.statusVerifikasi === 'DIVERIFIKASI';
        const adaPengecualian = Boolean(anak.pengecualianBerkas);
        if (!berkasSah && !adaPengecualian) {
          throw Object.assign(
            new Error('Berkas persyaratan belum diverifikasi. Setujui berkas terlebih dahulu sebelum mencatat pelunasan.'),
            { http: 409 }
          );
        }

        let tagihanTarget = await tx.tagihan.findFirst({
          where: {
            idAnak: anak.idAnak,
            jenis: 'PENDAFTARAN',
          },
        });

        if (!tagihanTarget) {
          tagihanTarget = await tx.tagihan.create({
            data: {
              idAnak: anak.idAnak,
              jenis: 'PENDAFTARAN',
              nominal: nominalNumber,
              diskon: 0,
              status: 'BELUM_BAYAR',
            },
          });
        }

        // Update tagihan pendaftaran menjadi LUNAS
        await tx.tagihan.update({
          where: { idTagihan: tagihanTarget.idTagihan },
          data: { status: 'LUNAS', nominal: nominalNumber },
        });

        // Catat bukti pembayaran tunai
        const pembayaran = await tx.pembayaran.create({
          data: {
            idTagihan: tagihanTarget.idTagihan,
            metode: 'TUNAI',
            diverifikasiOleh: namaPetugas,
            catatanVerifikasi: keterangan?.trim() || 'Pembayaran tunai pendaftaran langsung di kantor sekolah',
          },
        });

        // Aktifkan status siswa
        await tx.anak.update({
          where: { idAnak: anak.idAnak },
          data: { status: 'AKTIF' },
        });

        // Buat rekening tabungan awal jika belum ada
        await tx.rekeningTabungan.upsert({
          where: { idAnak: anak.idAnak },
          update: {},
          create: { idAnak: anak.idAnak, saldo: 0 },
        });

        try {
          await tx.notifikasi.create({
            data: {
              idKeluarga: anak.idKeluarga,
              tipe: 'PEMBAYARAN_DIVERIFIKASI',
              judul: 'Pembayaran Biaya Pendaftaran Lunas',
              pesan: `Alhamdulillah! Pembayaran tunai biaya pendaftaran untuk ${anak.nama} sebesar Rp ${nominalNumber.toLocaleString('id-ID')} telah diverifikasi LUNAS oleh Bendahara (${namaPetugas}). Ananda resmi berstatus siswa aktif.`,
              dataReferensi: JSON.stringify({ idTagihan: tagihanTarget.idTagihan, idPembayaran: pembayaran.idPembayaran, jenis: 'PENDAFTARAN', status: 'LUNAS' }),
            },
          });
        } catch (e) {
          console.error('Gagal kirim notif pendaftaran tunai:', e);
        }

        return {
          tipe: 'PENDAFTARAN',
          idTagihan: tagihanTarget.idTagihan,
          idPembayaran: pembayaran.idPembayaran,
          nominal: nominalNumber,
          pesan: `Pembayaran tunai pendaftaran untuk ${anak.nama} sebesar Rp ${nominalNumber.toLocaleString('id-ID')} berhasil dicatat LUNAS. Status siswa aktif dan kuitansi langsung tersimpan di portal orang tua.`,
        };
      }

      // 4. KATEGORI: PEMBAYARAN BIAYA DAFTAR ULANG
      if (kategori === 'DAFTAR_ULANG') {
        let tagihanTarget: any = null;
        if (idTagihan) {
          tagihanTarget = await tx.tagihan.findUnique({
            where: { idTagihan },
          });
        }
        if (!tagihanTarget) {
          tagihanTarget = await tx.tagihan.findFirst({
            where: {
              idAnak: anak.idAnak,
              jenis: 'DAFTAR_ULANG' as any,
              status: { not: 'LUNAS' },
            },
          });
        }

        if (!tagihanTarget) {
          // Jika belum ada tagihan terbit tapi bendahara menginput pelunasan daftar ulang onsite langsung
          const kelList = await tx.kelompok.findMany({ orderBy: { usiaMin: 'asc' } });
          const taList = await tx.tahunAjaran.findMany({ orderBy: { periode: 'desc' } });

          const currGroup = anak.riwayatKelompok[0]?.kelompok?.nama || '';
          if (currGroup.toLowerCase().includes('tk b') || currGroup.toLowerCase().includes('kelompok b')) {
            throw new Error(`${anak.nama} sudah berada di kelompok tertinggi (TK B) dan tidak dapat daftar ulang lagi.`);
          }

          let kelompokTujuanId = body.idKelompokTujuan;
          if (!kelompokTujuanId) {
            if (currGroup.toLowerCase().includes('kb') || currGroup.toLowerCase().includes('bermain')) {
              kelompokTujuanId = kelList.find((k: any) => k.nama.toLowerCase().includes('tk a'))?.idKelompok;
            } else if (currGroup.toLowerCase().includes('tk a')) {
              kelompokTujuanId = kelList.find((k: any) => k.nama.toLowerCase().includes('tk b'))?.idKelompok;
            }
            if (!kelompokTujuanId && kelList.length > 0) {
              kelompokTujuanId = kelList[0].idKelompok;
            }
          }

          const tahunAjaranId =
            body.idTahunAjaran ||
            taList.find((t: any) => t.statusAktif)?.idTahunAjaran ||
            taList[0]?.idTahunAjaran;

          // Buat tagihan DAFTAR_ULANG langsung berstatus LUNAS
          tagihanTarget = await tx.tagihan.create({
            data: {
              idAnak: anak.idAnak,
              jenis: 'DAFTAR_ULANG' as any,
              nominal: nominalNumber,
              diskon: 0,
              status: 'LUNAS',
            },
          });

          // Buat pengajuan daftar ulang berstatus LUNAS
          if (kelompokTujuanId && tahunAjaranId) {
            await tx.pengajuanLanjutKelompok.create({
              data: {
                idAnak: anak.idAnak,
                idKelompokAsal: anak.riwayatKelompok[0]?.idKelompok || null,
                idKelompokTujuan: kelompokTujuanId,
                idTahunAjaran: tahunAjaranId,
                idTagihan: tagihanTarget.idTagihan,
                jalur: 'Onsite',
                status: 'LUNAS',
                diverifikasiOleh: namaPetugas,
                tglVerifikasi: new Date(),
                catatanOrangTua: 'Pendaftaran ulang onsite langsung di loket bendahara sekolah',
              },
            });

            // Masukkan ke riwayat kelompok baru
            const adaRiwayat = await tx.riwayatKelompok.findFirst({
              where: {
                idAnak: anak.idAnak,
                idKelompok: kelompokTujuanId,
                idTahunAjaran: tahunAjaranId,
              },
            });
            if (!adaRiwayat) {
              await tx.riwayatKelompok.create({
                data: {
                  idAnak: anak.idAnak,
                  idKelompok: kelompokTujuanId,
                  idTahunAjaran: tahunAjaranId,
                },
              });
            }
          }
        } else {
          // Update tagihan daftar ulang yang sudah ada menjadi LUNAS
          await tx.tagihan.update({
            where: { idTagihan: tagihanTarget.idTagihan },
            data: { status: 'LUNAS', nominal: nominalNumber },
          });
        }

        // Catat bukti pembayaran tunai
        const pembayaran = await tx.pembayaran.create({
          data: {
            idTagihan: tagihanTarget.idTagihan,
            metode: 'TUNAI',
            diverifikasiOleh: namaPetugas,
            catatanVerifikasi: keterangan?.trim() || 'Pembayaran tunai daftar ulang langsung di loket bendahara sekolah',
          },
        });

        // Selesaikan daftar ulang & aktifkan kelompok baru
        await selesaikanDaftarUlang(tx, tagihanTarget.idTagihan, namaPetugas);

        return {
          tipe: 'DAFTAR_ULANG',
          idTagihan: tagihanTarget.idTagihan,
          idPembayaran: pembayaran.idPembayaran,
          nominal: nominalNumber,
          pesan: `Pembayaran tunai daftar ulang untuk ${anak.nama} sebesar Rp ${nominalNumber.toLocaleString('id-ID')} berhasil dicatat LUNAS. Siswa resmi aktif di kelompok baru.`,
        };
      }

      throw new Error('Kategori tidak didukung.');
    });

    return NextResponse.json({
      success: true,
      data: hasil,
      message: hasil.pesan,
    });
  } catch (error) {
    const status = (error as { http?: number }).http || 500;
    if (status >= 500) console.error('API Transaksi Tunai POST Error:', error);
    else console.warn('API Transaksi Tunai ditolak:', (error as Error).message);
    return NextResponse.json(
      { success: false, error: (error as Error).message || 'Terjadi kesalahan pada server.' },
      { status }
    );
  }
}


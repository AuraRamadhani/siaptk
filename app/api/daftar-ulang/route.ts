/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sesiSekarang } from '@/lib/sesi';
import { ambilTarifDaftarUlang, buatTagihanDaftarUlang } from '@/lib/tagihan';
import { hitungUsiaPerAcuan, dapatkanTanggalAcuan } from '@/lib/daftar-ulang';

const PETUGAS = new Set(['BENDAHARA', 'KEPALA_SEKOLAH', 'GURU', 'SUPER_ADMIN']);
const HANYA_KEPSEK = new Set(['KEPALA_SEKOLAH', 'SUPER_ADMIN']);
const HANYA_BENDAHARA = new Set(['BENDAHARA', 'SUPER_ADMIN']);

// GET /api/daftar-ulang
export async function GET(request: Request) {
  try {
    const sesi = await sesiSekarang();
    if (!sesi) {
      return NextResponse.json({ success: false, error: 'Silakan login terlebih dahulu.' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const filterStatus = searchParams.get('status');
    const filterTahun = searchParams.get('tahunAjaran');

    // Ambil metadata kelompok & tahun ajaran untuk form/filter
    const [kelompokList, tahunAjaranList, tarifDefault] = await Promise.all([
      prisma.kelompok.findMany({ orderBy: { usiaMin: 'asc' } }),
      prisma.tahunAjaran.findMany({ orderBy: { periode: 'desc' } }),
      ambilTarifDaftarUlang(prisma),
    ]);

    let pengajuanList: any[] = [];

    if (sesi.peran === 'ORANG_TUA') {
      // Orang tua hanya melihat pengajuan anak-anak di keluarganya
      pengajuanList = await prisma.pengajuanLanjutKelompok.findMany({
        where: {
          anak: {
            idKeluarga: sesi.id,
          },
          ...(filterStatus ? { status: filterStatus as any } : {}),
        },
        include: {
          anak: {
            select: {
              idAnak: true,
              nama: true,
              nik: true,
              tglLahir: true,
              jenisKelamin: true,
              status: true,
              rekeningTabungan: { select: { saldo: true } },
            },
          },
          kelompokAsal: true,
          kelompokTujuan: true,
          tahunAjaran: true,
          tagihan: {
            include: {
              pembayaran: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      });
    } else {
      // Staf melihat seluruh pengajuan
      pengajuanList = await prisma.pengajuanLanjutKelompok.findMany({
        where: {
          ...(filterStatus ? { status: filterStatus as any } : {}),
          ...(filterTahun ? { idTahunAjaran: filterTahun } : {}),
        },
        include: {
          anak: {
            select: {
              idAnak: true,
              nama: true,
              nik: true,
              tglLahir: true,
              jenisKelamin: true,
              status: true,
              rekeningTabungan: { select: { saldo: true } },
              keluarga: {
                select: {
                  idKeluarga: true,
                  namaAyah: true,
                  namaIbu: true,
                  noHp: true,
                  email: true,
                },
              },
            },
          },
          kelompokAsal: true,
          kelompokTujuan: true,
          tahunAjaran: true,
          tagihan: {
            include: {
              pembayaran: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      });
    }

    // Hitung info usia per 1 Juli tahun ajaran untuk setiap pengajuan
    const hasil = pengajuanList.map((item) => {
      const acuan = dapatkanTanggalAcuan(item.tahunAjaran.periode, item.tahunAjaran.tanggalAcuan);
      const usia = hitungUsiaPerAcuan(new Date(item.anak.tglLahir), acuan);
      const memenuhiSyaratUsia = usia.tahun >= item.kelompokTujuan.usiaMin;

      return {
        ...item,
        usiaSaatMulai: usia,
        memenuhiSyaratUsia,
      };
    });

    return NextResponse.json({
      success: true,
      data: {
        pengajuan: hasil,
        metadata: {
          kelompok: kelompokList,
          tahunAjaran: tahunAjaranList,
          tarifDefault,
        },
      },
    });
  } catch (err) {
    console.error('Error GET /api/daftar-ulang:', err);
    return NextResponse.json({ success: false, error: 'Kesalahan server.' }, { status: 500 });
  }
}

// POST /api/daftar-ulang (Pengajuan oleh Orang Tua)
export async function POST(request: Request) {
  try {
    const sesi = await sesiSekarang();
    if (!sesi) {
      return NextResponse.json({ success: false, error: 'Silakan login terlebih dahulu.' }, { status: 401 });
    }

    const body = await request.json();
    const { idAnak, idKelompokTujuan, idTahunAjaran, jalur = 'Daring', idSlot, catatanOrangTua } = body;

    if (!idAnak || !idKelompokTujuan || !idTahunAjaran) {
      return NextResponse.json(
        { success: false, error: 'idAnak, idKelompokTujuan, dan idTahunAjaran wajib diisi.' },
        { status: 400 }
      );
    }

    // Ambil data anak
    const anak = await prisma.anak.findUnique({
      where: { idAnak },
      include: {
        keluarga: true,
        riwayatKelompok: {
          include: { kelompok: true, tahunAjaran: true },
          orderBy: { tahunAjaran: { periode: 'desc' } },
        },
      },
    });

    if (!anak) {
      return NextResponse.json({ success: false, error: 'Data anak tidak ditemukan.' }, { status: 404 });
    }

    // Validasi kepemilikan jika role ORANG_TUA
    if (sesi.peran === 'ORANG_TUA' && anak.idKeluarga !== sesi.id) {
      return NextResponse.json({ success: false, error: 'Anda tidak berwenang atas data anak ini.' }, { status: 403 });
    }

    // Kelompok asal adalah kelompok paling terakhir anak
    const idKelompokAsal = anak.riwayatKelompok[0]?.idKelompok || null;
    const namaKelompokAsal = anak.riwayatKelompok[0]?.kelompok?.nama || '';

    // ATURAN: Jika anak sudah masuk TK B, tidak bisa daftar ulang kelompok lagi
    if (
      namaKelompokAsal.toLowerCase().includes('tk b') ||
      namaKelompokAsal.toLowerCase().includes('kelompok b')
    ) {
      return NextResponse.json(
        {
          success: false,
          error: `${anak.nama} saat ini sudah berada di kelompok tertinggi (${namaKelompokAsal}) dan dipersiapkan untuk kelulusan (alumni), sehingga tidak dapat mengajukan daftar ulang lagi.`,
        },
        { status: 400 }
      );
    }

    // Ambil target kelompok & tahun ajaran
    const [kelompokTujuan, tahunAjaranTarget] = await Promise.all([
      prisma.kelompok.findUnique({ where: { idKelompok: idKelompokTujuan } }),
      prisma.tahunAjaran.findUnique({ where: { idTahunAjaran } }),
    ]);

    if (!kelompokTujuan || !tahunAjaranTarget) {
      return NextResponse.json({ success: false, error: 'Kelompok tujuan atau tahun ajaran tidak valid.' }, { status: 400 });
    }

    // Cek apakah sudah pernah terdaftar di kelompok & tahun ajaran yang sama
    const sudahPernah = anak.riwayatKelompok.some(
      (r) => r.idKelompok === idKelompokTujuan && r.idTahunAjaran === idTahunAjaran
    );
    if (sudahPernah) {
      return NextResponse.json(
        { success: false, error: `${anak.nama} sudah terdaftar di ${kelompokTujuan.nama} untuk periode ${tahunAjaranTarget.periode}.` },
        { status: 400 }
      );
    }

    // Cek apakah ada pengajuan aktif yang belum selesai untuk tahun ajaran ini
    const pengajuanAktif = await prisma.pengajuanLanjutKelompok.findFirst({
      where: {
        idAnak,
        idTahunAjaran,
        status: {
          in: ['MENUNGGU_VERIFIKASI_KEPALA_SEKOLAH', 'DISETUJUI_KEPALA_SEKOLAH', 'MENUNGGU_PEMBAYARAN'],
        },
      },
    });

    if (pengajuanAktif) {
      return NextResponse.json(
        {
          success: false,
          error: `Sudah ada pengajuan daftar ulang aktif untuk ${anak.nama} pada periode ${tahunAjaranTarget.periode} (Status: ${pengajuanAktif.status}).`,
        },
        { status: 409 }
      );
    }

    // Validasi usia per 1 Juli tahun ajaran baru
    const acuan = dapatkanTanggalAcuan(tahunAjaranTarget.periode, tahunAjaranTarget.tanggalAcuan);
    const usia = hitungUsiaPerAcuan(new Date(anak.tglLahir), acuan);

    // Buat pengajuan baru dengan status MENUNGGU_VERIFIKASI_KEPALA_SEKOLAH
    const pengajuan = await prisma.pengajuanLanjutKelompok.create({
      data: {
        idAnak,
        idKelompokAsal,
        idKelompokTujuan,
        idTahunAjaran,
        jalur: jalur === 'Onsite' ? 'Onsite' : 'Daring',
        catatanOrangTua: catatanOrangTua?.trim() || null,
        status: 'MENUNGGU_VERIFIKASI_KEPALA_SEKOLAH',
      },
      include: {
        anak: true,
        kelompokTujuan: true,
        tahunAjaran: true,
      },
    });

    // Jika jalur Onsite dan orang tua memilih slot booking kedatangan
    if (jalur === 'Onsite' && idSlot) {
      try {
        const slot = await prisma.slotJadwal.findUnique({ where: { idSlot } });
        if (slot) {
          await prisma.bookingKunjungan.create({
            data: {
              idKeluarga: anak.idKeluarga,
              idSlot,
              jenisBooking: 'UMUM',
              status: 'MENUNGGU',
              catatanOrangTua: `Daftar Ulang Onsite: ${anak.nama} ke ${kelompokTujuan.nama} (${tahunAjaranTarget.periode}). ${catatanOrangTua || ''}`.trim(),
            },
          });
        }
      } catch (err) {
        console.error('Gagal membuat booking kunjungan onsite:', err);
      }
    }

    // Buat notifikasi konfirmasi ke keluarga
    try {
      await prisma.notifikasi.create({
        data: {
          idKeluarga: anak.idKeluarga,
          tipe: 'PENGAJUAN_DAFTAR_ULANG',
          judul: 'Pengajuan Daftar Ulang Dikirim',
          pesan: `Pengajuan lanjut kelas untuk ${anak.nama} ke ${kelompokTujuan.nama} (${tahunAjaranTarget.periode}) telah terkirim dan sedang menunggu verifikasi oleh Kepala Sekolah.`,
          dataReferensi: JSON.stringify({
            idPengajuan: pengajuan.idPengajuan,
            idAnak,
            kelompokTujuan: kelompokTujuan.nama,
            periode: tahunAjaranTarget.periode,
            usiaSaatMulai: usia.label,
          }),
        },
      });
    } catch (err) {
      console.error('Gagal kirim notif pengajuan:', err);
    }

    return NextResponse.json({
      success: true,
      message: `Pengajuan daftar ulang untuk ${anak.nama} ke ${kelompokTujuan.nama} (${tahunAjaranTarget.periode}) berhasil dikirim. Menunggu verifikasi dari Kepala Sekolah.`,
      data: {
        ...pengajuan,
        usiaSaatMulai: usia,
      },
    });
  } catch (err) {
    console.error('Error POST /api/daftar-ulang:', err);
    return NextResponse.json({ success: false, error: 'Kesalahan server.' }, { status: 500 });
  }
}

// PATCH /api/daftar-ulang (Aksi Kepala Sekolah, Bendahara, atau Pembatalan)
export async function PATCH(request: Request) {
  try {
    const sesi = await sesiSekarang();
    if (!sesi) {
      return NextResponse.json({ success: false, error: 'Silakan login terlebih dahulu.' }, { status: 401 });
    }

    const body = await request.json();
    const { aksi, idPengajuan, nominal, catatanPenolakan } = body;

    if (!aksi) {
      return NextResponse.json({ success: false, error: 'aksi wajib diisi.' }, { status: 400 });
    }

    // -----------------------------------------------------------------
    // AKSI BENDAHARA: INPUT DAFTAR ULANG ONSITE LANGSUNG DENGAN SETORAN TUNAI
    // -----------------------------------------------------------------
    if (aksi === 'input_onsite_bendahara') {
      if (!HANYA_BENDAHARA.has(sesi.peran)) {
        return NextResponse.json(
          { success: false, error: 'Hanya Bendahara yang berwenang input pendaftaran ulang onsite.' },
          { status: 403 }
        );
      }

      const { idAnak, idKelompokTujuan, idTahunAjaran, nominal: nomInput = 650000, keterangan } = body;
      if (!idAnak || !idKelompokTujuan || !idTahunAjaran) {
        return NextResponse.json(
          { success: false, error: 'idAnak, idKelompokTujuan, dan idTahunAjaran wajib diisi.' },
          { status: 400 }
        );
      }

      const anak = await prisma.anak.findUnique({
        where: { idAnak },
        include: {
          keluarga: true,
          riwayatKelompok: {
            include: { kelompok: true, tahunAjaran: true },
            orderBy: { tahunAjaran: { periode: 'desc' } },
          },
        },
      });

      if (!anak) {
        return NextResponse.json({ success: false, error: 'Data siswa tidak ditemukan.' }, { status: 404 });
      }

      const kelompokAsal = anak.riwayatKelompok[0]?.kelompok?.nama || '';
      if (kelompokAsal.toLowerCase().includes('tk b') || kelompokAsal.toLowerCase().includes('kelompok b')) {
        return NextResponse.json(
          { success: false, error: `${anak.nama} sudah berada di kelompok tertinggi (TK B) dan tidak dapat daftar ulang lagi.` },
          { status: 400 }
        );
      }

      const nominalNumber = Math.round(Number(nomInput)) || 650000;

      const hasil = await prisma.$transaction(async (tx) => {
        // 1. Buat tagihan DAFTAR_ULANG langsung berstatus LUNAS
        const tagihan = await tx.tagihan.create({
          data: {
            idAnak,
            jenis: 'DAFTAR_ULANG',
            nominal: nominalNumber,
            diskon: 0,
            status: 'LUNAS',
          },
        });

        // 2. Buat pembayaran tunai terverifikasi
        const pembayaran = await tx.pembayaran.create({
          data: {
            idTagihan: tagihan.idTagihan,
            metode: 'TUNAI',
            diverifikasiOleh: sesi.nama,
            catatanVerifikasi: keterangan || 'Pembayaran tunai daftar ulang onsite langsung di loket bendahara sekolah',
          },
        });

        // 3. Catat / Update pengajuan daftar ulang berstatus LUNAS
        const pengajuanAda = body.idPengajuan
          ? await tx.pengajuanLanjutKelompok.findUnique({ where: { idPengajuan: body.idPengajuan } })
          : await tx.pengajuanLanjutKelompok.findFirst({
              where: {
                idAnak,
                idTahunAjaran,
                status: { not: 'LUNAS' },
              },
            });

        let pengajuanBaru: any = null;
        if (pengajuanAda) {
          pengajuanBaru = await tx.pengajuanLanjutKelompok.update({
            where: { idPengajuan: pengajuanAda.idPengajuan },
            data: {
              idKelompokTujuan,
              idTagihan: tagihan.idTagihan,
              jalur: 'Onsite',
              status: 'LUNAS',
              diverifikasiOleh: sesi.nama,
              tglVerifikasi: new Date(),
            },
            include: {
              kelompokTujuan: true,
              tahunAjaran: true,
            },
          });
        } else {
          pengajuanBaru = await tx.pengajuanLanjutKelompok.create({
            data: {
              idAnak,
              idKelompokAsal: anak.riwayatKelompok[0]?.idKelompok || null,
              idKelompokTujuan,
              idTahunAjaran,
              idTagihan: tagihan.idTagihan,
              jalur: 'Onsite',
              status: 'LUNAS',
              diverifikasiOleh: sesi.nama,
              tglVerifikasi: new Date(),
              catatanOrangTua: 'Daftar ulang onsite di sekolah & pembayaran tunai langsung di kasir',
            },
            include: {
              kelompokTujuan: true,
              tahunAjaran: true,
            },
          });
        }

        // 4. Masukkan siswa ke riwayat kelompok baru
        const adaRiwayat = await tx.riwayatKelompok.findFirst({
          where: {
            idAnak,
            idKelompok: idKelompokTujuan,
            idTahunAjaran,
          },
        });
        if (!adaRiwayat) {
          await tx.riwayatKelompok.create({
            data: {
              idAnak,
              idKelompok: idKelompokTujuan,
              idTahunAjaran,
            },
          });
        }

        // 5. Pastikan status anak AKTIF
        await tx.anak.update({
          where: { idAnak },
          data: { status: 'AKTIF' },
        });

        // 6. Buat notifikasi ke keluarga
        await tx.notifikasi.create({
          data: {
            idKeluarga: anak.idKeluarga,
            tipe: 'DAFTAR_ULANG_DISETUJUI',
            judul: 'Daftar Ulang Onsite Berhasil (Lunas)',
            pesan: `Pendaftaran ulang untuk ${anak.nama} ke ${pengajuanBaru.kelompokTujuan.nama} (${pengajuanBaru.tahunAjaran.periode}) sebesar Rp${nominalNumber.toLocaleString('id-ID')} telah dibayar tunai dan diverifikasi langsung oleh Bendahara (${sesi.nama}). Siswa resmi aktif di kelompok baru.`,
            dataReferensi: JSON.stringify({
              idPengajuan: pengajuanBaru.idPengajuan,
              idTagihan: tagihan.idTagihan,
              idPembayaran: pembayaran.idPembayaran,
              nominal: nominalNumber,
            }),
          },
        });

        return { tagihan, pembayaran, pengajuan: pengajuanBaru };
      });

      return NextResponse.json({
        success: true,
        message: `Pendaftaran ulang onsite untuk ${anak.nama} sebesar Rp${nominalNumber.toLocaleString('id-ID')} berhasil dicatat LUNAS. Siswa resmi aktif di kelompok baru.`,
        data: hasil,
      });
    }

    if (!idPengajuan) {
      return NextResponse.json({ success: false, error: 'idPengajuan wajib diisi.' }, { status: 400 });
    }

    const pengajuan = await prisma.pengajuanLanjutKelompok.findUnique({
      where: { idPengajuan },
      include: {
        anak: { include: { keluarga: true } },
        kelompokAsal: true,
        kelompokTujuan: true,
        tahunAjaran: true,
        tagihan: true,
      },
    });

    if (!pengajuan) {
      return NextResponse.json({ success: false, error: 'Pengajuan daftar ulang tidak ditemukan.' }, { status: 404 });
    }

    // -----------------------------------------------------------------
    // 1. AKSI KEPALA SEKOLAH: SETUJUI ATAU TOLAK
    // -----------------------------------------------------------------
    if (aksi === 'verifikasi_kepala_sekolah') {
      if (!HANYA_KEPSEK.has(sesi.peran)) {
        return NextResponse.json(
          { success: false, error: 'Hanya Kepala Sekolah yang berwenang memverifikasi persetujuan lanjut kelompok.' },
          { status: 403 }
        );
      }

      if (pengajuan.status !== 'MENUNGGU_VERIFIKASI_KEPALA_SEKOLAH') {
        return NextResponse.json(
          { success: false, error: `Pengajuan tidak dapat diverifikasi karena status saat ini adalah ${pengajuan.status}.` },
          { status: 400 }
        );
      }

      const { keputusan } = body; // 'SETUJU' atau 'TOLAK'

      if (keputusan === 'SETUJU') {
        const updated = await prisma.pengajuanLanjutKelompok.update({
          where: { idPengajuan },
          data: {
            status: 'DISETUJUI_KEPALA_SEKOLAH',
            diverifikasiOleh: sesi.nama,
            tglVerifikasi: new Date(),
          },
        });

        // Notifikasi ke Orang Tua
        try {
          await prisma.notifikasi.create({
            data: {
              idKeluarga: pengajuan.anak.idKeluarga,
              tipe: 'DAFTAR_ULANG_DISETUJUI',
              judul: 'Pengajuan Daftar Ulang Disetujui Kepala Sekolah',
              pesan: `Alhamdulillah! Pengajuan lanjut kelompok ${pengajuan.anak.nama} ke ${pengajuan.kelompokTujuan.nama} (${pengajuan.tahunAjaran.periode}) telah disetujui oleh Kepala Sekolah. Langkah selanjutnya: menunggu penerbitan tagihan pembayaran daftar ulang oleh Bendahara.`,
              dataReferensi: JSON.stringify({
                idPengajuan,
                idAnak: pengajuan.idAnak,
                status: 'DISETUJUI_KEPALA_SEKOLAH',
              }),
            },
          });
        } catch (e) {
          console.error('Notif error:', e);
        }

        return NextResponse.json({
          success: true,
          message: `Pengajuan ${pengajuan.anak.nama} berhasil disetujui. Siap untuk penerbitan tagihan oleh Bendahara.`,
          data: updated,
        });
      } else if (keputusan === 'TOLAK') {
        if (!catatanPenolakan?.trim()) {
          return NextResponse.json({ success: false, error: 'Alasan penolakan wajib diisi.' }, { status: 400 });
        }

        const updated = await prisma.pengajuanLanjutKelompok.update({
          where: { idPengajuan },
          data: {
            status: 'DITOLAK',
            diverifikasiOleh: sesi.nama,
            catatanPenolakan: catatanPenolakan.trim(),
            tglVerifikasi: new Date(),
          },
        });

        // Notifikasi ke Orang Tua
        try {
          await prisma.notifikasi.create({
            data: {
              idKeluarga: pengajuan.anak.idKeluarga,
              tipe: 'DAFTAR_ULANG_DITOLAK',
              judul: 'Pengajuan Daftar Ulang Ditolak',
              pesan: `Mohon maaf, pengajuan daftar ulang ${pengajuan.anak.nama} ke ${pengajuan.kelompokTujuan.nama} tidak disetujui oleh Kepala Sekolah. Alasan: ${catatanPenolakan.trim()}`,
              dataReferensi: JSON.stringify({
                idPengajuan,
                idAnak: pengajuan.idAnak,
                status: 'DITOLAK',
                alasan: catatanPenolakan.trim(),
              }),
            },
          });
        } catch (e) {
          console.error('Notif error:', e);
        }

        return NextResponse.json({
          success: true,
          message: `Pengajuan ${pengajuan.anak.nama} telah ditolak dengan catatan yang dikirimkan ke orang tua.`,
          data: updated,
        });
      }

      return NextResponse.json({ success: false, error: 'Keputusan tidak valid (harus SETUJU atau TOLAK).' }, { status: 400 });
    }

    // -----------------------------------------------------------------
    // 2. AKSI BENDAHARA: TERBITKAN TAGIHAN DINAMIS
    // -----------------------------------------------------------------
    if (aksi === 'terbitkan_tagihan_bendahara') {
      if (!HANYA_BENDAHARA.has(sesi.peran)) {
        return NextResponse.json(
          { success: false, error: 'Hanya Bendahara yang berwenang menerbitkan tagihan pembayaran daftar ulang.' },
          { status: 403 }
        );
      }

      // Validasi mutlak: Harus sudah diverifikasi Kepala Sekolah terlebih dahulu!
      if (pengajuan.status !== 'DISETUJUI_KEPALA_SEKOLAH') {
        return NextResponse.json(
          {
            success: false,
            error: 'Tagihan tidak dapat diterbitkan sebelum pengajuan disetujui oleh Kepala Sekolah (status saat ini: ' + pengajuan.status + ').',
          },
          { status: 400 }
        );
      }

      const nominalTagihan = nominal !== undefined && Number(nominal) > 0
        ? Math.round(Number(nominal))
        : await ambilTarifDaftarUlang(prisma);

      const hasil = await prisma.$transaction(async (tx) => {
        // Buat tagihan baru jenis DAFTAR_ULANG
        const tagihanBaru = await tx.tagihan.create({
          data: {
            idAnak: pengajuan.idAnak,
            jenis: 'DAFTAR_ULANG',
            nominal: nominalTagihan,
            diskon: 0,
            status: 'BELUM_BAYAR',
          },
        });

        // Hubungkan ke pengajuan dan ubah status jadi MENUNGGU_PEMBAYARAN
        const pengajuanUpdated = await tx.pengajuanLanjutKelompok.update({
          where: { idPengajuan },
          data: {
            idTagihan: tagihanBaru.idTagihan,
            status: 'MENUNGGU_PEMBAYARAN',
          },
        });

        // Buat notifikasi tagihan ke orang tua
        await tx.notifikasi.create({
          data: {
            idKeluarga: pengajuan.anak.idKeluarga,
            tipe: 'TAGIHAN_BARU',
            judul: 'Tagihan Biaya Daftar Ulang Diterbitkan',
            pesan: `Tagihan pendaftaran ulang untuk ${pengajuan.anak.nama} (${pengajuan.kelompokTujuan.nama} - ${pengajuan.tahunAjaran.periode}) sebesar Rp${nominalTagihan.toLocaleString('id-ID')} telah diterbitkan oleh Bendahara. Silakan selesaikan pembayaran via transfer atau langsung di kantor sekolah.`,
            dataReferensi: JSON.stringify({
              idPengajuan,
              idTagihan: tagihanBaru.idTagihan,
              nominal: nominalTagihan,
              jenis: 'DAFTAR_ULANG',
            }),
          },
        });

        return { tagihan: tagihanBaru, pengajuan: pengajuanUpdated };
      });

      return NextResponse.json({
        success: true,
        message: `Tagihan daftar ulang sebesar Rp${nominalTagihan.toLocaleString('id-ID')} berhasil diterbitkan untuk ${pengajuan.anak.nama}.`,
        data: hasil,
      });
    }

    // -----------------------------------------------------------------
    // 3. PEMBATALAN PENGAJUAN (oleh Orang Tua sebelum disetujui / saat ditolak)
    // -----------------------------------------------------------------
    if (aksi === 'batalkan') {
      if (sesi.peran === 'ORANG_TUA' && pengajuan.anak.idKeluarga !== sesi.id) {
        return NextResponse.json({ success: false, error: 'Tidak berwenang.' }, { status: 403 });
      }

      if (['LUNAS'].includes(pengajuan.status)) {
        return NextResponse.json({ success: false, error: 'Pengajuan yang sudah lunas tidak dapat dibatalkan.' }, { status: 400 });
      }

      // Hapus tagihan jika sudah ada dan belum lunas
      if (pengajuan.idTagihan && pengajuan.tagihan && pengajuan.tagihan.status !== 'LUNAS') {
        await prisma.pembayaran.deleteMany({ where: { idTagihan: pengajuan.idTagihan } });
        await prisma.tagihan.delete({ where: { idTagihan: pengajuan.idTagihan } });
      }

      await prisma.pengajuanLanjutKelompok.delete({ where: { idPengajuan } });

      return NextResponse.json({ success: true, message: 'Pengajuan daftar ulang berhasil dibatalkan.' });
    }

    return NextResponse.json({ success: false, error: 'Aksi tidak dikenal.' }, { status: 400 });
  } catch (err) {
    console.error('Error PATCH /api/daftar-ulang:', err);
    return NextResponse.json({ success: false, error: 'Kesalahan server.' }, { status: 500 });
  }
}


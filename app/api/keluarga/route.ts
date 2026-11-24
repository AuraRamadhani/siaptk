import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { writeFile } from 'fs/promises';
import path from 'path';
import { mkdirSync } from 'fs';
import { sesiSekarang } from '@/lib/sesi';
import { batalkanPendaftaranKedaluwarsa, hitungDeadline } from '@/lib/pendaftaran';
import { otomatisKelompokAnak } from '@/lib/kelompok';
import { buatTagihanPendaftaran, pastikanTagihanSppBulanan, ambilTarifSpp } from '@/lib/tagihan';

/** Validasi berkas unggahan: hanya PDF/JPG/PNG, maksimum 5 MB. */
const TIPE_BERKAS = new Set(['application/pdf', 'image/jpeg', 'image/png']);
const MAKS_BERKAS = 5 * 1024 * 1024;

function berkasSah(f: File): string | null {
  if (f.size === 0) return null;
  if (f.size > MAKS_BERKAS) return `Berkas ${f.name} melebihi 5 MB.`;
  if (!TIPE_BERKAS.has(f.type)) return `Tipe berkas ${f.type || 'tidak dikenal'} tidak diizinkan (PDF/JPG/PNG).`;
  return null;
}

/** Nama berkas aman: hanya huruf, angka, titik, garis bawah. */
function namaAman(nama: string): string {
  return nama.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80);
}


// GET: Mengambil data keluarga, anak, riwayat kelompok, dan tagihan
// Tanpa ?email -> keluarga milik sesi sendiri (portal orang tua).
export async function GET(request: Request) {
    try {
        const sesi = await sesiSekarang();
        if (!sesi) {
            return NextResponse.json({ success: false, error: 'Silakan login terlebih dahulu.' }, { status: 401 });
        }

        const { searchParams } = new URL(request.url);
        const email = searchParams.get('email');

        // Pendaftaran yang melewati batas bayar dibatalkan otomatis saat data dibuka.
        // Kegagalan pembatalan tidak boleh menggagalkan pembacaan data keluarga.
        try {
            await batalkanPendaftaranKedaluwarsa(prisma);
        } catch (err) {
            console.error('Gagal membatalkan pendaftaran kedaluwarsa:', err);
        }

        const sertakan = {
            anak: {
                include: {
                    riwayatKelompok: { include: { kelompok: true } },
                    tagihan: { include: { pembayaran: true } },
                    berkasAnak: true,
                    laporanMingguan: {
                        include: { tema: true },
                        orderBy: { tema: { mingguKe: 'desc' as const } },
                    },
                    rekeningTabungan: { include: { transaksi: { orderBy: { createdAt: 'desc' as const } } } },
                },
            },
            berkasKeluarga: true,
        };

        let keluarga;
        if (email) {
            // Staf boleh mencari keluarga mana pun; orang tua hanya dirinya sendiri.
            const staf = sesi.peran === 'BENDAHARA' || sesi.peran === 'KEPALA_SEKOLAH' || sesi.peran === 'GURU';
            keluarga = await prisma.keluarga.findUnique({
                where: { email: email.toLowerCase().trim() },
                omit: { kataSandi: true },
                include: sertakan,
            });
            if (keluarga && !staf && keluarga.idKeluarga !== sesi.id) {
                return NextResponse.json({ success: false, error: 'Peran tidak berwenang.' }, { status: 403 });
            }
        } else {
            keluarga = await prisma.keluarga.findUnique({
                where: { idKeluarga: sesi.id },
                omit: { kataSandi: true },
                include: sertakan,
            });
        }

        if (!keluarga) {
            return NextResponse.json(
                { success: false, error: 'Data keluarga tidak ditemukan.' },
                { status: 404 }
            );
        }

        // Tagihan pendaftaran HANYA diterbitkan jika berkas calon siswa telah disetujui / diverifikasi oleh Kepala Sekolah.
        // Siswa aktif memiliki tagihan SPP bulanan bulan berjalan.
        let perluMuatUlang = false;
        const bulanSekarang = new Date().getMonth() + 1;
        const tarifAktif = await ambilTarifSpp(prisma);

        for (const a of keluarga.anak) {
            // Jika berkas pendaftaran calon siswa sudah disetujui Kepala Sekolah (atau ada pengecualian),
            // pastikan deadline bayar & tagihan biaya pendaftaran otomatis terbit.
            const berkasObj = Array.isArray(a.berkasAnak) ? a.berkasAnak[0] : a.berkasAnak;
            const berkasDisetujui = berkasObj?.statusVerifikasi === 'DIVERIFIKASI' || Boolean(a.pengecualianBerkas);

            if (a.status === 'PENDAFTAR' && berkasDisetujui) {
                if (!a.deadlineBayar) {
                    const dl = hitungDeadline(new Date());
                    await prisma.anak.update({
                        where: { idAnak: a.idAnak },
                        data: { deadlineBayar: dl },
                    });
                    a.deadlineBayar = dl;
                    perluMuatUlang = true;
                }
                if (!a.tagihan.some((t: any) => t.jenis === 'PENDAFTARAN')) {
                    await buatTagihanPendaftaran(prisma, a.idAnak);
                    perluMuatUlang = true;
                }
                if (!a.rekeningTabungan) {
                    await prisma.rekeningTabungan.upsert({
                        where: { idAnak: a.idAnak },
                        update: {},
                        create: { idAnak: a.idAnak, saldo: 0 },
                    });
                    perluMuatUlang = true;
                }
            }

            // Tagihan SPP bulanan HANYA boleh terbit jika pembayaran pendaftaran sudah diverifikasi LUNAS oleh Bendahara
            const tagihanPendaftaran = a.tagihan.find((t) => t.jenis === 'PENDAFTARAN');
            const pendaftaranLunas = tagihanPendaftaran ? tagihanPendaftaran.status === 'LUNAS' : false;

            if (pendaftaranLunas && a.status === 'AKTIF' && !a.tagihan.some((t) => t.jenis === 'SPP' && t.bulan === bulanSekarang)) {
                await pastikanTagihanSppBulanan(prisma, a.idAnak, bulanSekarang);
                perluMuatUlang = true;
            }

            // Jika pembayaran pendaftaran belum diverifikasi lunas, hapus tagihan SPP jika sempat terbuat
            if (!pendaftaranLunas && a.tagihan.some((t) => t.jenis === 'SPP')) {
                await prisma.tagihan.deleteMany({
                    where: { idAnak: a.idAnak, jenis: 'SPP' },
                });
                perluMuatUlang = true;
            }

            // Pastikan nominal tagihan SPP yang belum lunas selalu sinkron dengan tarif yang disetel Bendahara.
            // Daftar a.tagihan berasal dari pembacaan sebelum baris di atas menghapus tagihan SPP,
            // jadi update tunggal bisa gagal karena barisnya sudah tidak ada -> pakai updateMany.
            const perluSinkron = a.tagihan.some(
                (t) => t.jenis === 'SPP' && t.status !== 'LUNAS' && Number(t.nominal) !== tarifAktif
            );
            if (perluSinkron) {
                await prisma.tagihan.updateMany({
                    where: { idAnak: a.idAnak, jenis: 'SPP', status: { not: 'LUNAS' } },
                    data: { nominal: tarifAktif },
                });
                perluMuatUlang = true;
            }
        }
        if (perluMuatUlang) {
            keluarga = await prisma.keluarga.findUnique({
                where: { idKeluarga: keluarga.idKeluarga },
                omit: { kataSandi: true },
                include: sertakan,
            });
        }

        return NextResponse.json({ success: true, data: keluarga });
    } catch (error) {
        console.error("API Keluarga GET Error:", error);
        return NextResponse.json(
            { success: false, error: (error as Error).message || 'Terjadi kesalahan pada server.' },
            { status: 500 }
        );
    }
}

// POST: Menangani penambahan anak baru & unggah berkas anak (Akta, Foto, KIA)
export async function POST(request: Request) {
    try {
        const sesi = await sesiSekarang();
        if (!sesi) {
            return NextResponse.json({ success: false, error: 'Silakan login terlebih dahulu.' }, { status: 401 });
        }

        const formData = await request.formData();
        const action = formData.get('action');

        if (action === 'add_child') {
            const namaAnak = formData.get('namaAnak') as string;
            const nikAnak = formData.get('nikAnak') as string;
            const tglLahirAnak = formData.get('tglLahirAnak') as string;

            const fileAkta = formData.get('fileAkta') as File | null;
            const fileFoto = formData.get('fileFoto') as File | null;
            const fileKia = formData.get('fileKia') as File | null;

            if (!namaAnak || !nikAnak || !tglLahirAnak) {
                return NextResponse.json(
                    { success: false, error: 'Data utama anak tidak lengkap.' },
                    { status: 400 }
                );
            }

            if (!/^\d{16}$/.test(nikAnak)) {
                return NextResponse.json(
                    { success: false, error: 'NIK harus terdiri dari tepat 16 digit angka.' },
                    { status: 400 }
                );
            }

            if (
                !(fileAkta instanceof File) || fileAkta.size === 0 ||
                !(fileFoto instanceof File) || fileFoto.size === 0 ||
                !(fileKia instanceof File) || fileKia.size === 0
            ) {
                return NextResponse.json(
                    { success: false, error: 'Semua berkas anak wajib diunggah: Akta Kelahiran, Pas Foto, dan KIA.' },
                    { status: 400 }
                );
            }

            for (const f of [fileAkta, fileFoto, fileKia]) {
                const salah = berkasSah(f);
                if (salah) return NextResponse.json({ success: false, error: salah }, { status: 400 });
            }

            // Anak selalu ditambahkan ke keluarga pemilik sesi; email di form diabaikan.
            const keluarga = await prisma.keluarga.findUnique({
                where: { idKeluarga: sesi.id },
            });

            if (!keluarga) {
                return NextResponse.json(
                    { success: false, error: 'Sesi keluarga tidak ditemukan.' },
                    { status: 404 }
                );
            }

            // Pastikan folder public/uploads tersedia
            const uploadDir = path.join(process.cwd(), 'public/uploads');
            mkdirSync(uploadDir, { recursive: true });

            const simpan = async (f: File | null, awalan: string) => {
                if (!f || f.size === 0) return null;
                const nama = `${awalan}_${Date.now()}_${namaAman(f.name)}`;
                await writeFile(path.join(uploadDir, nama), Buffer.from(await f.arrayBuffer()));
                return nama;
            };

            const aktaFilename = await simpan(fileAkta, 'akta');
            const fotoFilename = await simpan(fileFoto, 'foto');
            const kiaFilename = await simpan(fileKia, 'kia');

            // Simpan data anak baru ke database MySQL menggunakan Prisma
            const newAnak = await prisma.anak.create({
                data: {
                    idKeluarga: keluarga.idKeluarga,
                    nama: namaAnak,
                    nik: nikAnak,
                    tglLahir: new Date(tglLahirAnak),
                    status: 'PENDAFTAR',
                    jenisKelamin: ((formData.get('jenisKelamin') as string) || 'L').slice(0, 1).toUpperCase() === 'P' ? 'P' : 'L',
                    jalurPendaftaran: (formData.get('jalurPendaftaran') as string) || 'Daring',
                },
            });

            // Satu baris berkas per anak (akta/foto/kia sebagai kolom terpisah).
            await prisma.berkasAnak.create({
                data: {
                    idAnak: newAnak.idAnak,
                    akta: aktaFilename,
                    foto: fotoFilename,
                    kia: kiaFilename,
                },
            });

            // Kelompokkan otomatis berdasarkan usia (KB: 3-4 th, TK A: 4-5 th, TK B: 5-6 th)
            const hasilKelompok = await otomatisKelompokAnak(prisma, newAnak.idAnak, newAnak.tglLahir);

            // Buat tagihan biaya pendaftaran secara otomatis agar langsung tampil di Tagihan & Pembayaran
            await buatTagihanPendaftaran(prisma, newAnak.idAnak);

            return NextResponse.json({
                success: true,
                data: { ...newAnak, kelompokOtomatis: hasilKelompok?.info || null },
                message: 'Anak baru berhasil didaftarkan dan berkas disimpan!'
            });
        }

        if (action === 'upload_berkas_keluarga') {
            const jenis = formData.get('jenis') as string;
            const file = formData.get('file') as File | null;

            if (!['KK', 'KTP_ORTU'].includes(jenis)) {
                return NextResponse.json({ success: false, error: 'Jenis berkas tidak valid.' }, { status: 400 });
            }
            if (!(file instanceof File) || file.size === 0) {
                return NextResponse.json({ success: false, error: 'File wajib dipilih.' }, { status: 400 });
            }
            const salah = berkasSah(file);
            if (salah) {
                return NextResponse.json({ success: false, error: salah }, { status: 400 });
            }

            const uploadDir = path.join(process.cwd(), 'public/uploads');
            mkdirSync(uploadDir, { recursive: true });
            const awalan = jenis === 'KK' ? 'kk' : 'ktp';
            const namaFile = `${awalan}_${Date.now()}_${namaAman(file.name)}`;
            await writeFile(path.join(uploadDir, namaFile), Buffer.from(await file.arrayBuffer()));

            const lama = await prisma.berkasKeluarga.findFirst({
                where: { idKeluarga: sesi.id, jenis: jenis as 'KK' | 'KTP_ORTU' },
            });

            if (lama) {
                await prisma.berkasKeluarga.update({
                    where: { idBerkasKel: lama.idBerkasKel },
                    data: { file: namaFile, statusVerifikasi: 'MENUNGGU' },
                });
            } else {
                await prisma.berkasKeluarga.create({
                    data: { idKeluarga: sesi.id, jenis: jenis as 'KK' | 'KTP_ORTU', file: namaFile },
                });
            }

            await prisma.keluarga.update({
                where: { idKeluarga: sesi.id },
                data: jenis === 'KK' ? { fileKK: namaFile } : { fileKTP: namaFile },
            });

            return NextResponse.json({
                success: true,
                data: { file: namaFile, jenis },
                message: 'Berkas keluarga berhasil diperbarui.',
            });
        }

        return NextResponse.json({ success: false, error: 'Aksi API tidak valid.' }, { status: 400 });
    } catch (error) {
        console.error("API Keluarga POST Error:", error);

        if ((error as { code?: string }).code === 'P2002') {
            return NextResponse.json(
                { success: false, error: 'NIK anak tersebut sudah terdaftar di sistem.' },
                { status: 409 }
            );
        }

        return NextResponse.json(
            { success: false, error: (error as Error).message || 'Terjadi kesalahan pada server database.' },
            { status: 500 }
        );
    }
}

// PATCH /api/keluarga -> perbarui data kontak keluarga (orang tua sendiri / staf)
export async function PATCH(request: Request) {
    try {
        const sesi = await sesiSekarang();
        if (!sesi) {
            return NextResponse.json({ success: false, error: 'Silakan login terlebih dahulu.' }, { status: 401 });
        }

        const { idKeluarga, namaAyah, pekerjaanAyah, namaIbu, pekerjaanIbu, noHp, alamat } = await request.json();
        const target = sesi.peran === 'ORANG_TUA' ? sesi.id : idKeluarga;
        if (!target) {
            return NextResponse.json({ success: false, error: 'idKeluarga wajib diisi.' }, { status: 400 });
        }
        if (sesi.peran === 'ORANG_TUA' && idKeluarga && idKeluarga !== sesi.id) {
            return NextResponse.json({ success: false, error: 'Peran tidak berwenang.' }, { status: 403 });
        }

        const ada = await prisma.keluarga.findUnique({ where: { idKeluarga: target } });
        if (!ada) {
            return NextResponse.json({ success: false, error: 'Keluarga tidak ditemukan.' }, { status: 404 });
        }

        const updated = await prisma.keluarga.update({
            where: { idKeluarga: target },
            data: {
                namaAyah: namaAyah !== undefined ? (namaAyah || null) : undefined,
                pekerjaanAyah: pekerjaanAyah !== undefined ? (pekerjaanAyah || null) : undefined,
                namaIbu: namaIbu !== undefined ? (namaIbu || null) : undefined,
                pekerjaanIbu: pekerjaanIbu !== undefined ? (pekerjaanIbu || null) : undefined,
                noHp: noHp ? String(noHp).trim() : undefined,
                alamat: alamat !== undefined ? (alamat || null) : undefined,
            },
            // Jangan pernah kirim hash kata sandi ke klien.
            select: { idKeluarga: true, namaAyah: true, pekerjaanAyah: true, namaIbu: true, pekerjaanIbu: true, noHp: true, email: true, alamat: true },
        });

        return NextResponse.json({ success: true, data: updated, message: 'Data keluarga diperbarui.' });
    } catch (error) {
        console.error('API Keluarga PATCH Error:', error);
        return NextResponse.json({ success: false, error: 'Kesalahan server.' }, { status: 500 });
    }
}
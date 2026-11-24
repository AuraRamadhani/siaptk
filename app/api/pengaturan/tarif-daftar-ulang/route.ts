import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sesiSekarang } from '@/lib/sesi';
import { ambilTarifDaftarUlang, simpanTarifDaftarUlang } from '@/lib/tagihan';

const PETUGAS = new Set(['BENDAHARA', 'KEPALA_SEKOLAH', 'SUPER_ADMIN']);

// GET: Ambil tarif Daftar Ulang yang sedang aktif
export async function GET() {
  try {
    const sesi = await sesiSekarang();
    if (!sesi) {
      return NextResponse.json({ success: false, error: 'Silakan login terlebih dahulu.' }, { status: 401 });
    }

    const tarif = await ambilTarifDaftarUlang(prisma);
    return NextResponse.json({
      success: true,
      data: {
        tarif,
      },
    });
  } catch (err) {
    console.error('Error get tarif daftar ulang:', err);
    return NextResponse.json({ success: false, error: 'Kesalahan server.' }, { status: 500 });
  }
}

// POST: Ubah tarif default Daftar Ulang oleh Bendahara
export async function POST(request: Request) {
  try {
    const sesi = await sesiSekarang();
    if (!sesi || !PETUGAS.has(sesi.peran)) {
      return NextResponse.json({ success: false, error: 'Hanya bendahara yang berwenang mengatur tarif daftar ulang.' }, { status: 403 });
    }

    const body = await request.json();
    const { nominal } = body;

    const nilai = Number(nominal);
    if (!Number.isFinite(nilai) || nilai < 0) {
      return NextResponse.json({ success: false, error: 'Nominal tarif daftar ulang tidak valid.' }, { status: 400 });
    }

    const tarifBaru = await simpanTarifDaftarUlang(prisma, nilai);
    return NextResponse.json({
      success: true,
      message: `Tarif standar Daftar Ulang berhasil diperbarui menjadi Rp${tarifBaru.toLocaleString('id-ID')}.`,
      data: { tarif: tarifBaru },
    });
  } catch (err) {
    console.error('Error update tarif daftar ulang:', err);
    return NextResponse.json({ success: false, error: 'Kesalahan server.' }, { status: 500 });
  }
}


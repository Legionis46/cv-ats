# TalentPool — CV Havuzu & ATS

Modern İnsan Kaynakları ekipleri için geliştirilmiş **Aday Takip Sistemi (ATS)** ve **CV Havuzu**. Next.js 15 App Router, TypeScript ve Tailwind CSS ile inşa edilmiştir; sıfır konfigürasyonla yerelde çalışır, ortam değişkenleri eklendiğinde **Google Gemini AI**, **Turso (LibSQL)** ve **Vercel Blob** ile bulutta ölçeklenir.

## Özellikler

- **Toplu CV Yükleme & Otomatik Ayrıştırma:** Tek seferde 20'ye kadar `PDF`, `DOCX`, `DOC` veya `TXT` CV yükleme. `GEMINI_API_KEY` tanımlıysa Gemini (`gemini-2.5-flash`) ile yapılandırılmış JSON çıkarımı, aksi halde gelişmiş Türkçe-duyarlı regex ayrıştırıcı + FlateDecode PDF fallback.
- **Manuel Aday Ekleme & Tam Profil Düzenleme:** Dosya olmadan aday ekleme ve yüklenen tüm aday bilgilerini (iletişim, eğitim, deneyim, beceriler, diller, LinkedIn/GitHub bağlantıları, özet) modal içinden düzenleme.
- **3 Görünüm Modu:**
  - **Kart Görünümü (Grid):** Özet bilgiler, beceri etiketleri, puan ve not sayısı.
  - **Tablo Görünümü (List):** Hızlı durum seçici ve toplu seçim destekli kompakt tablo.
  - **Kanban Süreç Panosu:** `Yeni` → `İncelendi` → `Görüşme Planlandı` → `Teklif Yapıldı` → `Reddedildi` sütunları arasında sürükle-bırak durum yönetimi.
- **Türkçe-Duyarlı Arama & Gelişmiş Filtreleme:** İsim, pozisyon, şirket, şehir, üniversite, bölüm, beceriler, deneyim aralığı, minimum yıldız puanı, durum ve tam CV metni içinde Türkçe karakter toleranslı arama (`istanbul` ↔ `İstanbul`).
- **CV Önizleme & İndirme:** Modal içinde doğrudan PDF önizleme (`<iframe>`), çıkarılan metin görünümü ve RFC 5987 uyumlu Türkçe dosya adı indirme.
- **Mülakat Notları & 5 Yıldızlı Değerlendirme:** Aday bazlı not ekleme/düzenleme/silme (`Ctrl+Enter` kısayolu) ve anlık yıldız puanlama.
- **Toplu İşlemler & CSV Dışa Aktarma:** Çoklu aday seçimiyle toplu durum güncelleme/silme ve filtrelenmiş aday listesini Excel uyumlu UTF-8 BOM CSV olarak indirme.
- **Mükerrer Aday Uyarısı:** Aynı e-posta adresine sahip aday yüklendiğinde bilgilendirme uyarısı.

## Teknoloji Yığını

- **Framework:** Next.js 15 (App Router) · React 19 · TypeScript
- **Stil & İkonlar:** Tailwind CSS · Lucide Icons · Sonner
- **CV İşleme:** `pdf-parse` (+ zlib FlateDecode/BT-ET fallback), `mammoth`, `@google/generative-ai`
- **Veritabanı & Depolama:** Hibrit — Turso (`@libsql/client`) veya atomik yerel JSON depolama; dosyalar için Vercel Blob veya yerel disk
- **Test:** Vitest

## Hızlı Başlangıç

```bash
# 1. Bağımlılıkları kurun
npm install

# 2. (Opsiyonel) Ortam değişkenlerini ayarlayın
cp .env.local.example .env.local

# 3. Geliştirme sunucusunu başlatın
npm run dev
```

Uygulama varsayılan olarak `http://localhost:3000` adresinde açılır.

## Ortam Değişkenleri

Tüm değişkenler opsiyoneldir. Hiçbiri tanımlanmazsa uygulama yerel JSON veritabanı, yerel disk dosya depolaması ve yerleşik regex ayrıştırıcı ile çalışır.

| Değişken | Açıklama |
| --- | --- |
| `GEMINI_API_KEY` | Google AI Studio API anahtarı (akıllı CV analizi için) |
| `GEMINI_MODEL` | Kullanılacak Gemini modeli (varsayılan: `gemini-2.5-flash`) |
| `TURSO_DATABASE_URL` | Turso LibSQL veritabanı URL'i (Vercel'de kalıcılık için önerilir) |
| `TURSO_AUTH_TOKEN` | Turso erişim anahtarı |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob erişim anahtarı (CV dosyalarını bulutta saklamak için) |
| `ATS_STORAGE_DIR` | Yerel veri/dosya depolama klasörü (varsayılan: proje kökü) |

## API Uç Noktaları

| Metod | Yol | Açıklama |
| --- | --- | --- |
| `GET` | `/api/health` | Sistem ve depolama/AI çalışma modu durumu |
| `GET` | `/api/candidates` | Filtrelenmiş/sıralanmış aday listesi ve süreç istatistikleri |
| `POST` | `/api/candidates` | Manuel aday oluşturma |
| `PATCH` | `/api/candidates` | Toplu durum güncelleme (`update_status`) veya toplu silme (`delete`) |
| `GET` | `/api/candidates/export` | Filtrelenmiş adayları UTF-8 BOM CSV olarak indir |
| `GET` | `/api/candidates/[id]` | Aday detayı ve notları |
| `PUT` / `PATCH` | `/api/candidates/[id]` | Aday profilini, durumunu veya puanını güncelle |
| `DELETE` | `/api/candidates/[id]` | Adayı, notlarını ve yüklenen CV dosyasını sil |
| `GET` | `/api/candidates/[id]/file` | Orijinal CV dosyasını indir (`?inline=1` ile tarayıcıda önizle) |
| `POST` | `/api/upload` | CV yükle, metin çıkar, analiz et ve aday kaydı oluştur |
| `GET` / `POST` | `/api/notes` | Aday notlarını listele (`?candidate_id=`) veya yeni not ekle |
| `PUT` / `DELETE` | `/api/notes/[id]` | Notu güncelle veya sil |

## Komutlar

```bash
npm run dev       # Geliştirme sunucusu
npm run build     # Üretim derlemesi (TypeScript + ESLint kontrolleri aktif)
npm run start     # Üretim sunucusu
npm run lint      # ESLint kontrolü
npm test          # Birim ve entegrasyon testleri (Vitest)
```

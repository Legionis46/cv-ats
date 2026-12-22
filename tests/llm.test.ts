import { describe, expect, it } from 'vitest';
import { regexParseFallback, sanitizeUniversityName } from '@/lib/llm';

describe('regexParseFallback', () => {
  it('extracts structured fields from a Turkish CV and skips CV header', () => {
    const cvText = `
ÖZGEÇMİŞ
Ayşe Yılmaz
Senior Software Engineer @ Trendyol
İstanbul, Türkiye
ayse.yilmaz@example.com | +90 532 123 45 67
linkedin.com/in/ayse-yilmaz
github.com/ayseyilmaz

Özet
6 yıl deneyim sahibi tam yığın yazılım mühendisi. Yüksek ölçekli mikroservis mimarileri geliştiriyorum.

Eğitim
İstanbul Teknik Üniversitesi (2016 - 2020)
Bilgisayar Mühendisliği

Beceriler
JavaScript, TypeScript, React, Next.js, Node.js, PostgreSQL, Docker, Kubernetes, MongoDB

Diller
Türkçe - Anadil
İngilizce - C1 (İleri)
Almanca - B1
`;

    const parsed = regexParseFallback(cvText);
    expect(parsed.name).toBe('Ayşe Yılmaz');
    expect(parsed.email).toBe('ayse.yilmaz@example.com');
    expect(parsed.phone).toBe('+90 532 123 45 67');
    expect(parsed.location).toBe('İstanbul');
    expect(parsed.university).toBe('İstanbul Teknik Üniversitesi');
    expect(parsed.department).toBe('Bilgisayar Mühendisliği');
    expect(parsed.graduation_year).toBe('2020');
    expect(parsed.experience_years).toBe(6);
    expect(parsed.last_position).toBe('Senior Software Engineer');
    expect(parsed.last_company).toBe('Trendyol');
    expect(parsed.linkedin_url).toBe('https://linkedin.com/in/ayse-yilmaz');
    expect(parsed.portfolio_url).toBe('https://github.com/ayseyilmaz');
    expect(parsed.skills).toContain('JavaScript');
    expect(parsed.skills).toContain('TypeScript');
    expect(parsed.skills).toContain('MongoDB');

    // Critical false-positive regression checks
    expect(parsed.skills).not.toContain('Java');
    expect(parsed.skills).not.toContain('Go');
    expect(parsed.skills).not.toContain('Git');

    const english = parsed.languages.find((l) => l.language === 'İngilizce');
    expect(english?.level).toBe('C1');
    expect(parsed.summary).not.toContain('Eğitim');
  });

  it('never bleeds driver license, military status, or birth year into education/university', () => {
    const kariyerStyleCV = `
Kişisel Bilgiler
Emre Karahan
İletişim
emre.karahan@example.com
+90 541 222 33 44
Ankara
Doğum Tarihi: 1996
Askerlik Durumu: Yapıldı
Medeni Hal: Bekar
Sürücü Belgesi: B Sınıfı
Eğitim Bilgileri
Sürücü Belgesi: B Sınıfı  Marmara Üniversitesi (2017 - 2021)
Endüstri Mühendisliği

İş Deneyimi
Proje Yöneticisi - Aselsan
2021 - 2023
Kıdemli İş Analisti - Havelsan
2023 - 2025

Beceriler
SQL, Excel, Power BI, Jira, Agile
`;

    const parsed = regexParseFallback(kariyerStyleCV);
    expect(parsed.name).toBe('Emre Karahan');
    expect(parsed.university).toBe('Marmara Üniversitesi');
    expect(parsed.university).not.toMatch(/sürücü|ehliyet|askerlik|eğitim/i);
    expect(parsed.department).toBe('Endüstri Mühendisliği');
    expect(parsed.graduation_year).toBe('2021');
    expect(parsed.location).toBe('Ankara');
    expect(parsed.experience_years).toBe(4);
    expect(parsed.summary).not.toMatch(/sürücü|ehliyet|askerlik/i);
  });

  it('sanitizes foreign/unlisted university strings polluted with personal info labels', () => {
    expect(
      sanitizeUniversityName('Sürücü Belgesi: B Sınıfı Eğitim: Technical University of Munich')
    ).toBe('Technical University of Munich');
    expect(sanitizeUniversityName('Ehliyet B - Yıldız Teknik Üniversitesi')).toBe(
      'Yıldız Teknik Üniversitesi'
    );
    expect(sanitizeUniversityName('Sürücü Belgesi: B')).toBe('');
  });

  it('resolves known Turkish university abbreviations and avoids date-range phone false matches', () => {
    const cvText = `
Mehmet Demir
Backend Developer
İletişim
Doğum Tarihi: 1998
Eğitim
ODTÜ - 2018 - 2022
mehmet@example.com
`;
    const parsed = regexParseFallback(cvText);
    expect(parsed.name).toBe('Mehmet Demir');
    expect(parsed.university).toBe('Orta Doğu Teknik Üniversitesi');
    expect(parsed.graduation_year).toBe('2022');
    expect(parsed.phone).toBe('');
    expect(parsed.department).toBe('');
  });
});

'use client';

import React, { useCallback, useState } from 'react';
import { useDropzone } from 'react-dropzone';
import {
  Upload,
  FileText,
  CheckCircle2,
  Loader2,
  AlertCircle,
  AlertTriangle,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Candidate } from '@/types';
import { safeReadJson } from '@/lib/utils';
import { saveLocalCVFile } from '@/lib/client-store';

interface UploadZoneProps {
  onUploadSuccess: (candidates: Candidate[]) => void;
  onClose?: () => void;
}

interface UploadItem {
  id: string;
  fileName: string;
  status: 'queued' | 'uploading' | 'success' | 'warning' | 'error';
  message?: string;
  candidateName?: string;
}

export default function UploadZone({ onUploadSuccess, onClose }: UploadZoneProps) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);

  const updateItem = (id: string, patch: Partial<UploadItem>) => {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const onDrop = useCallback(
    async (acceptedFiles: File[]) => {
      if (acceptedFiles.length === 0) return;

      const batch: Array<{ id: string; file: File }> = acceptedFiles.map((file, idx) => ({
        id: `${Date.now()}-${idx}-${file.name}`,
        file,
      }));

      setItems((prev) => [
        ...batch.map((b) => ({
          id: b.id,
          fileName: b.file.name,
          status: 'queued' as const,
        })),
        ...prev,
      ]);
      setIsProcessing(true);

      const createdCandidates: Candidate[] = [];
      let errorCount = 0;

      for (const entry of batch) {
        updateItem(entry.id, { status: 'uploading', message: 'Analiz ediliyor...' });
        try {
          const formData = new FormData();
          formData.append('file', entry.file);
          const res = await fetch('/api/upload', { method: 'POST', body: formData });
          const data = await safeReadJson<{
            candidate?: Candidate;
            duplicateOf?: { id: number; name: string } | null;
            extractionFailed?: boolean;
            message?: string;
          }>(res);
          if (!res.ok) throw new Error(data.error || 'Yükleme başarısız.');

          if (data.candidate) {
            createdCandidates.push(data.candidate);
            // Store original binary file in IndexedDB for instant download/preview on stateless hosts
            await saveLocalCVFile(data.candidate.id, entry.file);
          }

          if (data.duplicateOf || data.extractionFailed) {
            updateItem(entry.id, {
              status: 'warning',
              candidateName: data.candidate?.name,
              message: data.message,
            });
          } else {
            updateItem(entry.id, {
              status: 'success',
              candidateName: data.candidate?.name,
              message: 'Başarıyla analiz edildi',
            });
          }
        } catch (err) {
          errorCount++;
          updateItem(entry.id, {
            status: 'error',
            message: err instanceof Error ? err.message : 'Beklenmeyen hata.',
          });
        }
      }

      setIsProcessing(false);

      if (createdCandidates.length > 0) {
        onUploadSuccess(createdCandidates);
        toast.success(
          createdCandidates.length === 1
            ? `"${createdCandidates[0].name}" havuza eklendi`
            : `${createdCandidates.length} CV başarıyla havuza eklendi`,
          errorCount > 0 ? { description: `${errorCount} dosya işlenemedi.` } : undefined
        );
      } else if (errorCount > 0) {
        toast.error('CV yükleme başarısız oldu.');
      }
    },
    [onUploadSuccess]
  );

  const { getRootProps, getInputProps, isDragActive, isDragReject } = useDropzone({
    onDrop,
    accept: {
      'application/pdf': ['.pdf'],
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
      'application/msword': ['.doc'],
      'text/plain': ['.txt'],
    },
    maxFiles: 20,
    maxSize: 10 * 1024 * 1024,
    disabled: isProcessing,
    onDropRejected: (rejections) => {
      const err = rejections[0]?.errors[0];
      if (err?.code === 'file-too-large') toast.error('Dosya çok büyük (maksimum 10MB).');
      else if (err?.code === 'too-many-files') toast.error('Tek seferde en fazla 20 dosya yükleyebilirsiniz.');
      else toast.error('Sadece PDF, DOCX, DOC veya TXT dosyaları desteklenir.');
    },
  });

  const borderClass = isDragReject
    ? 'border-red-400 bg-red-50'
    : isDragActive
      ? 'border-blue-500 bg-blue-50 scale-[1.005]'
      : isProcessing
        ? 'border-blue-400 bg-blue-50/60'
        : 'border-slate-300 hover:border-blue-400 hover:bg-blue-50/30';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-800">Toplu CV Yükleme</h2>
          <p className="text-xs text-slate-500">
            Tek seferde 20&apos;ye kadar PDF, DOCX, DOC veya TXT dosyası yükleyebilirsiniz.
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Yükleme panelini kapat"
            className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div
        {...getRootProps()}
        className={`relative border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all duration-200 ${borderClass} ${
          isProcessing ? 'cursor-not-allowed' : ''
        }`}
      >
        <input {...getInputProps()} />
        <div className="flex justify-center mb-3">
          {isProcessing ? (
            <div className="w-14 h-14 bg-blue-100 rounded-2xl flex items-center justify-center">
              <Loader2 className="w-7 h-7 text-blue-600 animate-spin" />
            </div>
          ) : (
            <div
              className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-all ${
                isDragActive ? 'bg-blue-100 scale-105' : 'bg-slate-100'
              }`}
            >
              {isDragActive ? (
                <FileText className="w-7 h-7 text-blue-600" />
              ) : (
                <Upload className="w-7 h-7 text-slate-400" />
              )}
            </div>
          )}
        </div>

        {isProcessing ? (
          <>
            <p className="font-semibold text-blue-700">CV dosyaları işleniyor...</p>
            <p className="text-xs text-blue-500 mt-1">
              Metin çıkarılıyor ve aday profilleri oluşturuluyor
            </p>
          </>
        ) : (
          <>
            <p className="font-semibold text-slate-700">
              {isDragActive ? 'Dosyaları buraya bırakın' : 'CV dosyalarını sürükleyin veya seçin'}
            </p>
            <p className="text-sm text-slate-500 mt-1">
              PDF, DOCX, DOC veya TXT ·{' '}
              <span className="text-blue-600 font-medium">Çoklu dosya destekli</span>
            </p>
            <p className="text-xs text-slate-400 mt-1.5">Dosya başı maksimum 10MB</p>
          </>
        )}
      </div>

      {items.length > 0 && (
        <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Yükleme Geçmişi ({items.length})
            </span>
            {!isProcessing && (
              <button
                type="button"
                onClick={() => setItems([])}
                className="text-xs text-slate-400 hover:text-slate-600"
              >
                Listeyi temizle
              </button>
            )}
          </div>
          {items.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {item.status === 'uploading' && (
                  <Loader2 className="w-4 h-4 text-blue-500 animate-spin flex-shrink-0" />
                )}
                {item.status === 'queued' && (
                  <FileText className="w-4 h-4 text-slate-400 flex-shrink-0" />
                )}
                {item.status === 'success' && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 flex-shrink-0" />
                )}
                {item.status === 'warning' && (
                  <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0" />
                )}
                {item.status === 'error' && (
                  <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="font-medium text-slate-700 truncate">
                    {item.candidateName ? `${item.candidateName} ` : ''}
                    <span className="text-xs font-normal text-slate-400">({item.fileName})</span>
                  </p>
                  {item.message && (
                    <p
                      className={`text-xs truncate ${
                        item.status === 'error'
                          ? 'text-red-600'
                          : item.status === 'warning'
                            ? 'text-amber-600'
                            : 'text-slate-500'
                      }`}
                    >
                      {item.message}
                    </p>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

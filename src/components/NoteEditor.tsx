'use client';

import { useState } from 'react';
import { Note } from '@/types';
import { formatTurkishDateTime, safeReadJson } from '@/lib/utils';
import { PlusCircle, Pencil, Trash2, Check, X, StickyNote } from 'lucide-react';
import { toast } from 'sonner';

interface Props {
  candidateId: number;
  notes: Note[];
  isEphemeral?: boolean;
  onNotesChange: (notes: Note[]) => void;
}

export default function NoteEditor({
  candidateId,
  notes,
  isEphemeral = false,
  onNotesChange,
}: Props) {
  const [newNote, setNewNote] = useState('');
  const [editId, setEditId] = useState<number | null>(null);
  const [editContent, setEditContent] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const addNote = async () => {
    const trimmed = newNote.trim();
    if (!trimmed) return;
    setLoading(true);
    try {
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ candidate_id: candidateId, content: trimmed }),
      });
      const data = await safeReadJson<{ note?: Note }>(res);
      if (res.ok && data.note) {
        onNotesChange([data.note, ...notes]);
        setNewNote('');
        toast.success('Not eklendi');
        return;
      }
      if (isEphemeral && res.status === 404) {
        const nowIso = new Date().toISOString();
        const localNote: Note = {
          id: Date.now() * 1000 + Math.floor(Math.random() * 1000),
          candidate_id: candidateId,
          content: trimmed,
          created_at: nowIso,
          updated_at: nowIso,
        };
        onNotesChange([localNote, ...notes]);
        setNewNote('');
        toast.success('Not eklendi');
        return;
      }
      throw new Error(data.error || 'Not eklenemedi.');
    } catch (e) {
      toast.error('Not eklenemedi', { description: e instanceof Error ? e.message : undefined });
    } finally {
      setLoading(false);
    }
  };

  const saveEdit = async (id: number) => {
    const trimmed = editContent.trim();
    if (!trimmed) return;
    setSavingId(id);
    try {
      const res = await fetch(`/api/notes/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: trimmed }),
      });
      const data = await safeReadJson<{ note?: Note }>(res);
      if (res.ok && data.note) {
        onNotesChange(notes.map((n) => (n.id === id ? data.note! : n)));
        setEditId(null);
        toast.success('Not güncellendi');
        return;
      }
      if (isEphemeral && res.status === 404) {
        const nowIso = new Date().toISOString();
        onNotesChange(
          notes.map((n) => (n.id === id ? { ...n, content: trimmed, updated_at: nowIso } : n))
        );
        setEditId(null);
        toast.success('Not güncellendi');
        return;
      }
      throw new Error(data.error || 'Not güncellenemedi.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Not güncellenemedi');
    } finally {
      setSavingId(null);
    }
  };

  const deleteNote = async (id: number) => {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/notes/${id}`, { method: 'DELETE' });
      const data = await safeReadJson(res);
      if (res.ok || (isEphemeral && res.status === 404)) {
        onNotesChange(notes.filter((n) => n.id !== id));
        setConfirmDeleteId(null);
        toast.success('Not silindi');
        return;
      }
      throw new Error(data.error || 'Not silinemedi.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Not silinemedi');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* New note */}
      <div className="space-y-2">
        <label className="label">Yeni Not</label>
        <textarea
          className="input resize-none"
          rows={3}
          placeholder="Mülakat notu, teknik değerlendirme, maaş beklentisi..."
          value={newNote}
          onChange={(e) => setNewNote(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              addNote();
            }
          }}
        />
        <div className="flex justify-between items-center">
          <span className="text-xs text-slate-400">Ctrl+Enter ile hızlı kaydet</span>
          <button
            type="button"
            onClick={addNote}
            disabled={!newNote.trim() || loading}
            className="btn-primary flex items-center gap-2 text-sm py-1.5"
          >
            <PlusCircle className="w-4 h-4" />
            {loading ? 'Kaydediliyor...' : 'Not Ekle'}
          </button>
        </div>
      </div>

      {/* Notes list */}
      <div className="space-y-3">
        {notes.length === 0 ? (
          <div className="text-center py-8 bg-slate-50 rounded-xl border border-slate-100">
            <StickyNote className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm text-slate-400">Henüz mülakat notu eklenmemiş</p>
          </div>
        ) : (
          notes.map((note) => (
            <div key={note.id} className="bg-amber-50/70 border border-amber-200 rounded-xl p-4">
              {editId === note.id ? (
                <div className="space-y-2">
                  <textarea
                    className="input resize-none bg-white"
                    rows={3}
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setEditId(null);
                      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                        e.preventDefault();
                        saveEdit(note.id);
                      }
                    }}
                    autoFocus
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => saveEdit(note.id)}
                      disabled={savingId === note.id || !editContent.trim()}
                      className="btn-primary flex items-center gap-1.5 text-xs py-1.5 px-3"
                    >
                      <Check className="w-3.5 h-3.5" />
                      {savingId === note.id ? 'Kaydediliyor...' : 'Kaydet'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditId(null)}
                      className="btn-secondary flex items-center gap-1.5 text-xs py-1.5 px-3"
                    >
                      <X className="w-3.5 h-3.5" />
                      İptal
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                    {note.content}
                  </p>
                  <div className="flex items-center justify-between mt-3 gap-2">
                    <span className="text-xs text-amber-700/80">
                      {formatTurkishDateTime(note.created_at)}
                      {note.updated_at !== note.created_at && (
                        <span className="text-amber-500 ml-1">(düzenlendi)</span>
                      )}
                    </span>
                    <div className="flex items-center gap-1">
                      {confirmDeleteId === note.id ? (
                        <div className="flex items-center gap-1.5 bg-white border border-red-200 rounded-lg px-2 py-1">
                          <span className="text-xs text-red-600 font-medium">Silinsin mi?</span>
                          <button
                            type="button"
                            disabled={deletingId === note.id}
                            onClick={() => deleteNote(note.id)}
                            className="text-xs font-semibold text-white bg-red-600 hover:bg-red-700 px-2 py-0.5 rounded"
                          >
                            {deletingId === note.id ? '...' : 'Evet'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-xs text-slate-500 hover:text-slate-700 px-1"
                          >
                            İptal
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            aria-label="Notu düzenle"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              setEditId(note.id);
                              setEditContent(note.content);
                            }}
                            className="p-1.5 rounded-lg hover:bg-amber-100 text-amber-700 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Notu sil"
                            onClick={() => setConfirmDeleteId(note.id)}
                            className="p-1.5 rounded-lg hover:bg-red-100 text-red-500 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

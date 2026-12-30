'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db';
import { syncFromCloud, softDeleteItem } from '@/lib/sync';
import { Plus, FileText, Trash2, ChevronLeft, Tag, X, Check, Pin, PinOff, Archive } from 'lucide-react';
import RichTextEditor from '@/components/RichTextEditor';
import AppLayout from '@/components/layout/AppLayout';
import NoteLabelsModal from '@/components/NoteLabelsModal';
import { v4 as uuidv4 } from 'uuid';

export default function NotesPage() {
  const [mounted, setMounted] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [activeLabel, setActiveLabel] = useState<string>('__all');
  const [labelsModalOpen, setLabelsModalOpen] = useState(false);
  const [tagPickerOpen, setTagPickerOpen] = useState(false);
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const pendingSaveRef = useRef<{ id: string; title: string; content: string } | null>(null);

  const notes = useLiveQuery(
    () => db.items.filter((i) => i.type === 'note' && !i.deleted_at).toArray()
  ) || [];
  const labels = useLiveQuery(() => db.noteLabels.toArray()) || [];

  useEffect(() => {
    setMounted(true);
    syncFromCloud();
  }, []);

  const selectedNote = useMemo(
    () => notes.find((n) => n.id === selectedId),
    [notes, selectedId]
  );

  useEffect(() => {
    if (selectedNote) {
      setTitle(selectedNote.title || '');
      setContent(selectedNote.content || '');
    }
  }, [selectedNote]);

  useEffect(() => {
    return () => {
      // flush pending save ke note sebelumnya sebelum switch
      flushPendingSave();
    };
  }, [selectedId]);

  const [showArchived, setShowArchived] = useState(false);

  const filteredNotes = useMemo(() => {
    let result = notes.filter((n) => {
      const archived = !!n.metadata?.archived;
      if (!showArchived && archived) return false;
      if (showArchived && !archived) return false;
      if (activeLabel !== '__all') {
        const tags: string[] = Array.isArray(n.metadata?.tags) ? n.metadata.tags : [];
        return tags.includes(activeLabel);
      }
      return true;
    });
    result.sort((a, b) => {
      const pa = a.metadata?.pinned ? 1 : 0;
      const pb = b.metadata?.pinned ? 1 : 0;
      if (pa !== pb) return pb - pa;
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    });
    return result;
  }, [notes, activeLabel, showArchived]);

  const pinnedNotes = useMemo(() => filteredNotes.filter((n) => !!n.metadata?.pinned), [filteredNotes]);
  const unpinnedNotes = useMemo(() => filteredNotes.filter((n) => !n.metadata?.pinned), [filteredNotes]);

  const renderNoteItem = (note: (typeof notes)[number]) => {
    const tags: string[] = Array.isArray(note.metadata?.tags) ? note.metadata.tags : [];
    const isPinned = !!note.metadata?.pinned;
    return (
      <div
        key={note.id}
        onClick={() => setSelectedId(note.id)}
        className={`p-3 rounded-xl cursor-pointer flex items-start gap-3 group transition-colors ${
          selectedId === note.id
            ? 'bg-[#18181C] border border-[#27272A]'
            : 'hover:bg-[#18181C] border border-transparent'
        }`}
      >
        {isPinned ? (
          <Pin className="w-4 h-4 mt-1 shrink-0 text-amber-400" />
        ) : (
          <FileText
            className={`w-4 h-4 mt-1 shrink-0 transition-colors ${
              selectedId === note.id ? 'text-blue-400' : 'text-zinc-500'
            }`}
          />
        )}
        <div className="flex-1 min-w-0">
          <h3 className={`text-sm font-semibold truncate transition-colors ${selectedId === note.id ? 'text-white' : 'text-zinc-300'}`}>
            {note.title || 'Tanpa Judul'}
          </h3>
          <p className="text-[10px] text-zinc-500 font-mono mt-1">
            {new Date(note.updated_at).toLocaleDateString()}
          </p>
          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1.5">
              {tags.slice(0, 3).map((t) => {
                const lbl = labels.find((x) => x.name === t);
                return (
                  <span
                    key={t}
                    className="text-[9px] px-1.5 py-0.5 rounded border font-semibold"
                    style={{
                      color: lbl?.color || '#a1a1aa',
                      borderColor: (lbl?.color || '#3f3f46') + '80',
                      backgroundColor: (lbl?.color || '#3f3f46') + '20',
                    }}
                  >
                    {t}
                  </span>
                );
              })}
              {tags.length > 3 && <span className="text-[9px] text-zinc-500">+{tags.length - 3}</span>}
            </div>
          )}
        </div>
        <button
          onClick={(e) => handleDeleteNote(note.id, e)}
          className="opacity-0 group-hover:opacity-100 text-zinc-500 hover:text-rose-500 transition-all"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  };

  const triggerAutoSave = (newTitle: string, newContent: string) => {
    if (!selectedId) return;
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    pendingSaveRef.current = { id: selectedId, title: newTitle, content: newContent };
    saveTimeoutRef.current = setTimeout(async () => {
      const ps = pendingSaveRef.current;
      if (!ps) return;
      pendingSaveRef.current = null;
      await db.items.update(ps.id, {
        title: ps.title,
        content: ps.content,
        updated_at: new Date().toISOString(),
        sync_status: 'pending',
      });
      syncFromCloud();
    }, 800);
  };

  const flushPendingSave = async () => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }
    const ps = pendingSaveRef.current;
    pendingSaveRef.current = null;
    if (ps) {
      await db.items.update(ps.id, {
        title: ps.title,
        content: ps.content,
        updated_at: new Date().toISOString(),
        sync_status: 'pending',
      });
      syncFromCloud();
    }
  };

  const handleCreateNote = async () => {
    const newNote = {
      id: uuidv4(),
      title: 'Catatan Baru',
      content: '',
      type: 'note' as const,
      category: '__note',
      status: 'Not Started',
      priority: 'Medium',
      is_all_day: false,
      metadata: { tags: activeLabel === '__all' ? [] : [activeLabel] },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      deleted_at: null,
      sync_status: 'pending' as const,
    };
    await db.items.add(newNote);
    setSelectedId(newNote.id);
    syncFromCloud();
  };

  const handleDeleteNote = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm('Hapus catatan ini?')) return;
    await softDeleteItem(id);
    if (selectedId === id) setSelectedId(null);
  };

  const updateTags = async (tags: string[]) => {
    if (!selectedId || !selectedNote) return;
    const nextMeta = { ...(selectedNote.metadata || {}), tags };
    await db.items.update(selectedId, {
      metadata: nextMeta,
      updated_at: new Date().toISOString(),
      sync_status: 'pending',
    });
    syncFromCloud();
  };

  const updateNoteMeta = async (patch: Record<string, any>) => {
    if (!selectedId || !selectedNote) return;
    await db.items.update(selectedId, {
      metadata: { ...(selectedNote.metadata || {}), ...patch },
      updated_at: new Date().toISOString(),
      sync_status: 'pending',
    });
    syncFromCloud();
  };

  const toggleTag = (labelName: string) => {
    const current: string[] = Array.isArray(selectedNote?.metadata?.tags)
      ? selectedNote!.metadata.tags
      : [];
    const next = current.includes(labelName)
      ? current.filter((t) => t !== labelName)
      : [...current, labelName];
    updateTags(next);
  };

  const noteTags: string[] = Array.isArray(selectedNote?.metadata?.tags)
    ? selectedNote!.metadata.tags
    : [];

  if (!mounted) return null;

  return (
    <AppLayout>
      <div className="flex h-[calc(100dvh-110px)] md:h-[calc(100vh-120px)] bg-[#121215] border border-[#27272A] rounded-2xl overflow-hidden shadow-lg">
        {/* Sidebar */}
        <div
          className={`w-full md:w-[300px] border-r border-[#27272A] flex-col bg-[#121215] shrink-0 ${
            selectedId ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="p-4 md:p-5 border-b border-[#27272A] flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-white">Notes</h2>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setShowArchived((s) => !s)}
                className={`p-2 rounded-lg text-xs transition-colors ${showArchived ? 'bg-zinc-700 text-zinc-200' : 'text-zinc-400 hover:text-white hover:bg-[#18181C]'}`}
                title={showArchived ? 'Show active' : 'Show archived'}
              >
                <FileText className="w-4 h-4" />
              </button>
              <button
                onClick={() => setLabelsModalOpen(true)}
                className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-[#18181C] transition-colors"
                title="Kelola label"
              >
                <Tag className="w-4 h-4" />
              </button>
              <button
                onClick={handleCreateNote}
                className="bg-blue-600 hover:bg-blue-500 p-2 rounded-lg text-white transition-colors shadow-[0_0_10px_rgba(59,130,246,0.3)]"
                title="Catatan baru"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Label filter */}
          <div className="px-3 py-2 border-b border-[#27272A]">
            <div className="text-[9px] font-mono text-zinc-500 uppercase tracking-wider mb-1.5">
              Filter by label
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar">
              <button
                onClick={() => setActiveLabel('__all')}
                className={`shrink-0 px-2 py-0.5 rounded-md text-[10px] font-mono uppercase tracking-wider transition-colors ${
                  activeLabel === '__all'
                    ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                    : 'bg-[#18181C] text-zinc-400 border border-[#27272A] hover:text-zinc-200'
                }`}
              >
                All
              </button>
              {labels.map((l) => (
                <button
                  key={l.id}
                  onClick={() => setActiveLabel(l.name)}
                  className="shrink-0 px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors border"
                  style={{
                    backgroundColor: activeLabel === l.name ? `${l.color}30` : 'transparent',
                    borderColor: activeLabel === l.name ? l.color : '#27272A',
                    color: activeLabel === l.name ? l.color : '#a1a1aa',
                  }}
                >
                  {l.name}
                </button>
              ))}
              <button
                onClick={() => setLabelsModalOpen(true)}
                className="shrink-0 p-1 rounded text-zinc-500 hover:text-white"
                title="Kelola label"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 custom-scrollbar">
            {filteredNotes.length === 0 ? (
              <p className="text-xs text-zinc-500 text-center mt-6">Belum ada catatan.</p>
            ) : (
              <>
                {pinnedNotes.length > 0 && (
                  <>
                    <div className="px-2 py-1.5 text-[9px] font-mono text-amber-400 uppercase tracking-wider flex items-center gap-1">
                      <Pin className="w-3 h-3" /> Pinned
                    </div>
                    <div className="space-y-1 mb-2">
                      {pinnedNotes.map(renderNoteItem)}
                    </div>
                    {unpinnedNotes.length > 0 && (
                      <div className="px-2 py-1.5 text-[9px] font-mono text-zinc-500 uppercase tracking-wider">
                        All Notes
                      </div>
                    )}
                  </>
                )}
                <div className="space-y-1">
                  {unpinnedNotes.map(renderNoteItem)}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Editor */}
        <div
          className={`flex-1 flex-col bg-[#09090B] min-w-0 ${
            selectedId ? 'flex' : 'hidden md:flex'
          }`}
        >
          {selectedId ? (
            <>
              <header className="border-b border-[#27272A] bg-[#09090B] shrink-0">
                {/* Row 1: back + title */}
                <div className="flex items-center gap-2 px-3 md:px-6 py-2">
                  <button
                    onClick={() => setSelectedId(null)}
                    className="md:hidden p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-[#18181C] shrink-0"
                    title="Kembali ke daftar"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => { setTitle(e.target.value); triggerAutoSave(e.target.value, content); }}
                    placeholder="Judul catatan..."
                    className="bg-transparent text-base md:text-xl font-bold text-white focus:outline-none flex-1 min-w-0 placeholder-zinc-600"
                  />
                </div>

                {/* Row 2: actions */}
                <div className="flex items-center gap-1 px-3 md:px-6 pb-2 flex-wrap">
                  <button
                    onClick={() => updateNoteMeta({ pinned: !selectedNote?.metadata?.pinned })}
                    className={`p-1.5 rounded-lg transition-colors ${selectedNote?.metadata?.pinned ? 'bg-amber-500/20 text-amber-400' : 'text-zinc-400 hover:text-white hover:bg-[#18181C]'}`}
                    title={selectedNote?.metadata?.pinned ? 'Unpin' : 'Pin'}
                  >
                    {selectedNote?.metadata?.pinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
                  </button>
                  <button
                    onClick={() => updateNoteMeta({ archived: !selectedNote?.metadata?.archived })}
                    className={`p-1.5 rounded-lg transition-colors ${selectedNote?.metadata?.archived ? 'bg-zinc-700 text-zinc-300' : 'text-zinc-400 hover:text-white hover:bg-[#18181C]'}`}
                    title={selectedNote?.metadata?.archived ? 'Unarchive' : 'Archive'}
                  >
                    <FileText className="w-4 h-4" />
                  </button>
                  <label className="relative p-1.5 rounded-lg cursor-pointer text-zinc-400 hover:text-white hover:bg-[#18181C]">
                    <span className="w-4 h-4 rounded block" style={{ backgroundColor: selectedNote?.metadata?.color || '#3b82f6' }} />
                    <input type="color" value={selectedNote?.metadata?.color || '#3b82f6'}
                      onChange={(e) => updateNoteMeta({ color: e.target.value })}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
                  </label>
                  <input
                    type="datetime-local"
                    value={(() => {
                      const raw = selectedNote?.metadata?.reminder;
                      if (!raw) return '';
                      const d = new Date(raw);
                      if (isNaN(d.getTime())) return '';
                      const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
                      return local.toISOString().slice(0, 16);
                    })()}
                    onChange={async (e) => {
                      if (!selectedId || !selectedNote) return;
                      const val = e.target.value;
                      const iso = val ? new Date(val).toISOString() : null;
                      await db.items.update(selectedId, {
                        reminder_at: iso,
                        reminder_sent_at: null,
                        reminder_ack_at: null,
                        metadata: { ...(selectedNote.metadata || {}), reminder: iso },
                        updated_at: new Date().toISOString(),
                        sync_status: 'pending',
                      });
                      syncFromCloud();
                    }}
                    className="bg-[#18181C] border border-[#27272A] rounded-lg px-2 py-1 text-[10px] text-zinc-300 [color-scheme:dark] focus:outline-none focus:border-blue-500 w-[168px] md:w-[190px] shrink-0"
                    title="Reminder"
                  />

                  <div className="relative shrink-0">
                    <button
                      onClick={() => setTagPickerOpen((o) => !o)}
                      className={`p-1.5 rounded-lg transition-colors flex items-center gap-1 ${tagPickerOpen ? 'bg-blue-500/20 text-blue-300' : 'text-zinc-400 hover:text-white hover:bg-[#18181C]'}`}
                      title="Label catatan"
                    >
                      <Tag className="w-4 h-4" />
                      {noteTags.length > 0 && <span className="text-[10px] font-mono">{noteTags.length}</span>}
                    </button>
                    {tagPickerOpen && (
                      <>
                        <div className="fixed inset-0 z-40" onClick={() => setTagPickerOpen(false)} />
                        <div className="absolute left-0 top-full mt-1.5 z-50 w-56 bg-[#18181C] border border-[#2E323F] rounded-xl shadow-2xl overflow-hidden">
                          <div className="px-3 py-2 border-b border-[#2A2E3A] flex items-center justify-between">
                            <span className="text-[10px] font-bold text-zinc-400 tracking-wider font-mono">LABELS</span>
                            <button onClick={() => { setTagPickerOpen(false); setLabelsModalOpen(true); }} className="text-[10px] text-blue-400 hover:text-blue-300">Kelola</button>
                          </div>
                          <div className="max-h-60 overflow-y-auto p-1.5 custom-scrollbar">
                            {labels.length === 0 ? (
                              <p className="text-xs text-zinc-500 px-2 py-3 text-center">Belum ada label.</p>
                            ) : labels.map((l) => {
                              const active = noteTags.includes(l.name);
                              return (
                                <button key={l.id} onClick={() => toggleTag(l.name)}
                                  className="w-full text-left px-2 py-1.5 rounded-md text-xs hover:bg-[#222633] flex items-center justify-between gap-2">
                                  <span className="px-2 py-0.5 rounded border text-[10px] font-semibold"
                                    style={{ color: l.color, borderColor: l.color + '80', backgroundColor: l.color + '20' }}>
                                    {l.name}
                                  </span>
                                  {active && <Check className="w-3.5 h-3.5 text-blue-400 shrink-0" />}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Row 3: selected tags */}
                {noteTags.length > 0 && (
                  <div className="flex items-center gap-1.5 px-3 md:px-6 pb-2 flex-wrap">
                    {noteTags.map((t) => {
                      const lbl = labels.find((x) => x.name === t);
                      return (
                        <span key={t} className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded border font-semibold"
                          style={{ color: lbl?.color || '#a1a1aa', borderColor: (lbl?.color || '#3f3f46') + '80', backgroundColor: (lbl?.color || '#3f3f46') + '20' }}>
                          {t}
                          <button onClick={() => toggleTag(t)} className="hover:text-white opacity-70 hover:opacity-100" title="Lepas label">
                            <X className="w-2.5 h-2.5" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}

                {/* Row 4: meta timestamps */}
                <div className="flex items-center gap-2 px-3 md:px-6 pb-2 text-[10px] text-zinc-500 font-mono flex-wrap">
                  <span>
                    Created {selectedNote?.created_at
                      ? new Date(selectedNote.created_at).toLocaleString('en-US', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
                      : '—'}
                  </span>
                  <span className="text-zinc-700">•</span>
                  <span>
                    Edited {selectedNote?.updated_at
                      ? new Date(selectedNote.updated_at).toLocaleString('en-US', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
                      : '—'}
                  </span>
                </div>
              </header>

              <div
                className="flex-1 overflow-y-auto px-8 py-4 custom-scrollbar"
                style={{
                  backgroundColor: selectedNote?.metadata?.color
                    ? selectedNote.metadata.color + '10'
                    : undefined,
                }}
              >
                <RichTextEditor
                  key={selectedId}
                  content={content}
                  onChange={(newContent) => {
                    setContent(newContent);
                    triggerAutoSave(title, newContent);
                  }}
                />
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-zinc-600">
              <FileText className="w-16 h-16 mb-4 opacity-20" />
              <p>Pilih catatan di kiri atau buat catatan baru.</p>
            </div>
          )}
        </div>
      </div>

      <NoteLabelsModal open={labelsModalOpen} onClose={() => setLabelsModalOpen(false)} />
    </AppLayout>
  );
}
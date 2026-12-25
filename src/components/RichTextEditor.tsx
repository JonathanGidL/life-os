'use client';

import { useEffect, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TextStyle, Color } from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import Image from '@tiptap/extension-image';
import { TaskList, TaskItem } from '@tiptap/extension-list';
import Link from '@tiptap/extension-link';
import {
  Bold, Italic, Strikethrough, Underline as UnderlineIcon, List, ListOrdered,
  Heading1, Heading2, Heading3, Undo, Redo, Image as ImageIcon, CheckSquare,
  Highlighter, Palette, Link as LinkIcon,
} from 'lucide-react';

const TEXT_COLORS = [
  '#f4f4f5', '#f87171', '#fb923c', '#fbbf24', '#4ade80',
  '#60a5fa', '#c084fc', '#f472b6', '#94a3b8', '#ef4444',
  '#22c55e', '#3b82f6', '#a855f7', '#eab308', '#14b8a6',
];

// warna highlight lebih gelap/saturated → teks putih tetap kebaca
const HIGHLIGHT_COLORS = [
  '#dc2626', '#ea580c', '#ca8a04', '#16a34a',
  '#0891b2', '#2563eb', '#7c3aed', '#db2777',
];

export default function RichTextEditor({ content, onChange }: { content: string; onChange: (html: string) => void }) {
  const [palette, setPalette] = useState<'text' | 'highlight' | null>(null);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: false } as any),
      Link.configure({ openOnClick: false, autolink: true, linkOnPaste: true }),
      TextStyle,
      Color,
      Highlight.configure({ multicolor: true }),
      Image,
      TaskList,
      TaskItem.configure({ nested: true }),
    ],
    content,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: 'prose prose-invert max-w-none focus:outline-none min-h-[400px] text-gray-300 leading-relaxed',
      },
    },
    onUpdate: ({ editor }) => onChange(editor.getHTML()),
  });

  useEffect(() => {
    if (!editor) return;
    const cur = editor.getHTML();
    if (content !== cur) {
      editor.commands.setContent(content || '', { emitUpdate: false } as any);
    }
  }, [content, editor]);

  const addImage = () => {
    if (!editor) return;
    const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.6);z-index:9999;display:flex;align-items:center;justify-content:center;padding:1rem;';
    modal.innerHTML = `
      <div style="background:#121215;border:1px solid #27272A;border-radius:1rem;padding:1.25rem;max-width:400px;width:100%;">
        <h3 style="color:#fff;margin-bottom:0.75rem;font-weight:600;">Tambah Gambar</h3>
        <input id="imgUrl" type="text" placeholder="https://..." style="width:100%;background:#18181C;border:1px solid #27272A;border-radius:0.75rem;padding:0.5rem;color:#fff;margin-bottom:0.75rem;font-size:0.875rem;">
        <div style="text-align:center;color:#71717a;font-size:0.75rem;margin:0.5rem 0;">— atau —</div>
        <input id="imgFile" type="file" accept="image/*" style="width:100%;color:#a1a1aa;font-size:0.75rem;margin-bottom:0.75rem;">
        <div style="display:flex;gap:0.5rem;">
          <button id="imgCancel" style="flex:1;background:#18181C;border:1px solid #27272A;color:#a1a1aa;padding:0.5rem;border-radius:0.75rem;">Batal</button>
          <button id="imgOk" style="flex:1;background:#2563eb;border:none;color:#fff;padding:0.5rem;border-radius:0.75rem;font-weight:600;">Insert</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    const cleanup = () => modal.remove();
    modal.querySelector('#imgCancel')?.addEventListener('click', cleanup);
    modal.querySelector('#imgOk')?.addEventListener('click', async () => {
      const url = (modal.querySelector('#imgUrl') as HTMLInputElement).value.trim();
      const fileInput = modal.querySelector('#imgFile') as HTMLInputElement;
      if (url) {
        editor.chain().focus().setImage({ src: url }).run();
      } else if (fileInput.files?.[0]) {
        const file = fileInput.files[0];
        const reader = new FileReader();
        reader.onload = () => {
          editor.chain().focus().setImage({ src: reader.result as string }).run();
        };
        reader.readAsDataURL(file);
      }
      cleanup();
    });
  };

  const setLink = () => {
    if (!editor) return;
    const prev = editor.getAttributes('link').href as string | undefined;
    const sel = editor.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to);
    const initialText = sel || prev || '';

    const url = prompt('URL:', prev || 'https://');
    if (url === null) return;
    if (url === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }
    // Kalau tidak ada text yang dipilih → tambahkan teks yang jadi link
    if (!sel) {
      editor.chain().focus().insertContent(`<a href="${url}">${url}</a>`).run();
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
    }
  };

  useEffect(() => {
    if (!editor) return;
    const handler = (e: KeyboardEvent) => {
      if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
      const key = e.key.toLowerCase();
      const map: Record<string, () => void> = {
        b: () => editor.chain().focus().toggleBold().run(),
        i: () => editor.chain().focus().toggleItalic().run(),
        u: () => editor.chain().focus().toggleUnderline().run(),
        s: () => editor.chain().focus().toggleStrike().run(),
        '1': () => editor.chain().focus().toggleHeading({ level: 1 }).run(),
        '2': () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
        '3': () => editor.chain().focus().toggleHeading({ level: 3 }).run(),
        l: () => editor.chain().focus().toggleBulletList().run(),
        o: () => editor.chain().focus().toggleOrderedList().run(),
        t: () => editor.chain().focus().toggleTaskList().run(),
        c: () => setPalette((p) => (p === 'text' ? null : 'text')),
        h: () => setPalette((p) => (p === 'highlight' ? null : 'highlight')),
        p: addImage,
        z: () => editor.chain().focus().undo().run(),
        y: () => editor.chain().focus().redo().run(),
        k: setLink,
      };
      const fn = map[key];
      if (fn) { e.preventDefault(); fn(); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [editor]);

  if (!editor) return null;

  const btnCls = (active: boolean) =>
    `p-1.5 md:p-2 rounded-lg transition-colors hover:bg-[#181C26] shrink-0 ${active ? 'bg-[#181C26] text-blue-400' : 'text-gray-400'}`;

  return (
    <div className="flex flex-col h-full">
      <div className="sticky top-0 bg-[#0B0D12] z-10 flex items-center gap-0.5 p-1.5 md:p-2 border-b border-[#222634] mb-3 md:mb-4 flex-wrap relative">
        <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleBold().run()} className={btnCls(editor.isActive('bold'))} title="Bold (Alt+Shift+B)"><Bold className="w-4 h-4" /></button>
        <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleItalic().run()} className={btnCls(editor.isActive('italic'))} title="Italic (Alt+Shift+I)"><Italic className="w-4 h-4" /></button>
        <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleUnderline().run()} className={btnCls(editor.isActive('underline'))} title="Underline (Alt+Shift+U)"><UnderlineIcon className="w-4 h-4" /></button>
        <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleStrike().run()} className={btnCls(editor.isActive('strike'))} title="Strikethrough (Alt+Shift+S)"><Strikethrough className="w-4 h-4" /></button>
        <div className="w-px h-5 bg-[#222634] mx-0.5"></div>
        <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} className={btnCls(editor.isActive('heading', { level: 1 }))} title="Heading 1 (Alt+Shift+1)"><Heading1 className="w-4 h-4" /></button>
        <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} className={btnCls(editor.isActive('heading', { level: 2 }))} title="Heading 2 (Alt+Shift+2)"><Heading2 className="w-4 h-4" /></button>
        <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} className={btnCls(editor.isActive('heading', { level: 3 }))} title="Heading 3 (Alt+Shift+3)"><Heading3 className="w-4 h-4" /></button>
        <div className="w-px h-5 bg-[#222634] mx-0.5"></div>
        <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleBulletList().run()} className={btnCls(editor.isActive('bulletList'))} title="Bullet List (Alt+Shift+L)"><List className="w-4 h-4" /></button>
        <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleOrderedList().run()} className={btnCls(editor.isActive('orderedList'))} title="Numbered List (Alt+Shift+O)"><ListOrdered className="w-4 h-4" /></button>
        <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleTaskList().run()} className={btnCls(editor.isActive('taskList'))} title="Checklist (Alt+Shift+T)"><CheckSquare className="w-4 h-4" /></button>
        <div className="w-px h-5 bg-[#222634] mx-0.5"></div>

        <div className="relative">
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => setPalette((p) => (p === 'text' ? null : 'text'))} className={btnCls(palette === 'text')} title="Text Color (Alt+Shift+C)"><Palette className="w-4 h-4" /></button>
          {palette === 'text' && (
            <div className="absolute top-full left-0 mt-1 z-50 bg-[#18181C] border border-[#2E323F] rounded-xl p-2 grid grid-cols-5 gap-1 w-40 shadow-2xl">
              <button type="button" onMouseDown={(e) => e.preventDefault()}
                onClick={() => { editor.chain().focus().unsetColor().run(); setPalette(null); }}
                className="col-span-5 text-[10px] text-zinc-300 hover:text-white px-2 py-1 rounded bg-[#121215] border border-[#27272A]">
                Default
              </button>
              {TEXT_COLORS.map((c) => (
                <button key={c} type="button" onMouseDown={(e) => e.preventDefault()}
                  onClick={() => { editor.chain().focus().setColor(c).run(); setPalette(null); }}
                  className="w-6 h-6 rounded-md border border-white/10" style={{ backgroundColor: c }} />
              ))}
            </div>
          )}
        </div>

        <div className="relative">
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => setPalette((p) => (p === 'highlight' ? null : 'highlight'))} className={btnCls(editor.isActive('highlight'))} title="Highlight (Alt+Shift+H)"><Highlighter className="w-4 h-4" /></button>
          {palette === 'highlight' && (
            <div className="absolute top-full left-0 mt-1 z-50 bg-[#18181C] border border-[#2E323F] rounded-xl p-2 grid grid-cols-4 gap-1 w-40 shadow-2xl">
              <button type="button" onMouseDown={(e) => e.preventDefault()}
                onClick={() => { editor.chain().focus().unsetHighlight().run(); setPalette(null); }}
                className="col-span-4 text-[10px] text-zinc-300 hover:text-white px-2 py-1 rounded bg-[#121215] border border-[#27272A]">
                No Highlight
              </button>
              {HIGHLIGHT_COLORS.map((c) => (
                <button key={c} type="button" onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    // 🔥 FIX: pakai setHighlight (bukan toggle) supaya bisa GANTI warna walau sudah dihighlight
                    editor.chain().focus().unsetHighlight().setHighlight({ color: c }).run();
                    setPalette(null);
                  }}
                  className="w-7 h-7 rounded-md border border-white/10" style={{ backgroundColor: c }} />
              ))}
            </div>
          )}
        </div>

        <button onMouseDown={(e) => e.preventDefault()} onClick={addImage} className={btnCls(false)} title="Insert Image (Alt+Shift+P)"><ImageIcon className="w-4 h-4" /></button>
        <button onMouseDown={(e) => e.preventDefault()} onClick={setLink} className={btnCls(editor.isActive('link'))} title="Insert Link (Alt+Shift+K)"><LinkIcon className="w-4 h-4" /></button>
        <div className="w-px h-5 bg-[#222634] mx-0.5"></div>
        <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().undo().run()} className={btnCls(false)} title="Undo (Alt+Shift+Z)"><Undo className="w-4 h-4" /></button>
        <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().redo().run()} className={btnCls(false)} title="Redo (Alt+Shift+Y)"><Redo className="w-4 h-4" /></button>
      </div>

      <div className="flex-1 cursor-text" onClick={() => editor.chain().focus().run()}>
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
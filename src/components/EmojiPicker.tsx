import { useEffect, useRef, useState } from 'react';
import { Smile } from 'lucide-react';

interface EmojiPickerProps {
  onSelect: (emoji: string) => void;
}

const EMOJIS = [
  '😀', '😊', '😄', '😁', '😉', '😍', '🥰', '😎',
  '🤔', '😮', '🙌', '👏', '👍', '👎', '🤝', '🙏',
  '❤️', '🔥', '✨', '🎉', '🎊', '☕', '🍵', '🎨',
  '📷', '📚', '🌿', '☀️', '🌧️', '🏡', '🚀', '💬',
];

export function EmojiPicker({ onSelect }: EmojiPickerProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Insert emoji"
        title="Insert emoji"
        className="h-10 w-10 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-600 flex items-center justify-center transition-colors shrink-0"
      >
        <Smile className="w-4 h-4" />
      </button>

      {open && (
        <div className="absolute bottom-12 left-0 w-64 p-2.5 bg-white border border-neutral-200 rounded-xl shadow-lg grid grid-cols-8 gap-1 z-40">
          {EMOJIS.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => {
                onSelect(em);
                setOpen(false);
              }}
              className="w-7 h-7 rounded-md hover:bg-neutral-100 flex items-center justify-center text-base transition-colors"
            >
              {em}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

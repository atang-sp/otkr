"use client";

import { Eye, EyeOff } from "lucide-react";
import { useReaderPreferences } from './user-preferences';
import { useState } from 'react';
import { useInterfaceText } from '@/hooks/use-interface-text';

export function NsfwToggle() {
  const ui = useInterfaceText();
  const { settings, update } = useReaderPreferences();
  const showNsfw = settings?.show_sensitive ?? false;
  const [saving, setSaving] = useState(false);

  const toggleNsfw = async () => {
    setSaving(true);
    try { await update({ show_sensitive: !showNsfw }); }
    catch { alert(ui('Parity.saveFailed')); }
    finally { setSaving(false); }
  };

  return (
    <button
      onClick={toggleNsfw}
      disabled={saving}
      className="flex items-center justify-center p-2 rounded-full hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
      title={ui(showNsfw ? 'Mobile.p11' : 'Mobile.p7')}
    >
      {showNsfw ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
    </button>
  );
}

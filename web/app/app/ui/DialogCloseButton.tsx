"use client";

import { IconX } from "@tabler/icons-react";

export default function DialogCloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button type="button" className="icon-button" aria-label="Закрыть"
      title="Закрыть" data-initial-focus onClick={onClose}>
      <IconX size={22} aria-hidden="true" />
    </button>
  );
}
